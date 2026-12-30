// Autenticación federada con Mastodon (OAuth 2.0, multi-instancia)
const express = require('express');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const router = express.Router();

const prisma = require('../lib/prisma');
const { TERMINOS_VIGENTES, limiteDeTerminos, terminosExigidos, diasParaLimite } = require('../lib/terminos');
const avatar = require('../lib/avatar');
const { generarUnico: generarHandleUnico, esValido: esHandleValido, normalizar: normalizarHandle } = require('../lib/handle');
const { requireAuth } = require('../middlewares/requireAuth');
const { log } = require('../lib/logger');
const { RESULTADOS, registrar } = require('../lib/atribucion');

const SCOPES = 'read:accounts';

// Normaliza el dominio de instancia: acepta "mastodon.social", "https://mastodon.social/", "@user@mastodon.social"
function normalizeInstance(raw) {
  if (!raw || typeof raw !== 'string') return null;
  let value = raw.trim().toLowerCase();
  value = value.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (value.includes('@')) value = value.split('@').pop();
  // Dominio válido: letras/números/guiones y al menos un punto
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(value)) return null;
  return value;
}

function redirectUri() {
  return `${process.env.BACKEND_URL || 'http://localhost:4000'}/api/auth/mastodon/callback`;
}

function frontendUrl(path) {
  return `${process.env.FRONTEND_URL || 'http://localhost:3000'}${path}`;
}

// Obtiene (o registra dinámicamente) las credenciales OAuth de esta app en la instancia
async function getOrRegisterApp(instance) {
  const existing = await prisma.mastodonApp.findUnique({ where: { instance } });
  if (existing) return existing;

  const res = await fetch(`https://${instance}/api/v1/apps`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_name: 'WeedTown',
      redirect_uris: redirectUri(),
      scopes: SCOPES,
      website: process.env.FRONTEND_URL || 'http://localhost:3000'
    })
  });
  if (!res.ok) throw new Error(`Registro de app falló en ${instance}: ${res.status}`);
  const app = await res.json();
  if (!app.client_id || !app.client_secret) throw new Error(`Respuesta inválida de ${instance} al registrar app`);

  return prisma.mastodonApp.create({
    data: { instance, clientId: app.client_id, clientSecret: app.client_secret }
  });
}

// GET /api/auth/mastodon/start?instance=mastodon.social
router.get('/mastodon/start', async (req, res) => {
  const instance = normalizeInstance(req.query.instance);
  if (!instance) return res.status(400).json({ error: 'Instancia de Mastodon inválida' });
  try {
    const app = await getOrRegisterApp(instance);
    // state firmado y de corta vida: evita CSRF y lleva la instancia sin estado en servidor
    const state = jwt.sign({ instance, purpose: 'mastodon-oauth' }, process.env.JWT_SECRET, { expiresIn: '10m' });
    const params = new URLSearchParams({
      client_id: app.clientId,
      redirect_uri: redirectUri(),
      response_type: 'code',
      scope: SCOPES,
      state
    });
    res.redirect(`https://${instance}/oauth/authorize?${params}`);
  } catch (e) {
    console.error('Error iniciando OAuth Mastodon:', e);
    res.redirect(frontendUrl('/login?error=instance'));
  }
});

// GET /api/auth/mastodon/callback?code=...&state=...
router.get('/mastodon/callback', async (req, res) => {
  const { code, state } = req.query;
  if (!code || !state) return res.redirect(frontendUrl('/login?error=denied'));

  let instance;
  try {
    const payload = jwt.verify(state, process.env.JWT_SECRET);
    if (payload.purpose !== 'mastodon-oauth') throw new Error('state inválido');
    instance = payload.instance;
  } catch {
    return res.redirect(frontendUrl('/login?error=state'));
  }

  try {
    const app = await prisma.mastodonApp.findUnique({ where: { instance } });
    if (!app) throw new Error(`App no registrada para ${instance}`);

    // Canjear el código por un access token
    const tokenRes = await fetch(`https://${instance}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        code,
        client_id: app.clientId,
        client_secret: app.clientSecret,
        redirect_uri: redirectUri(),
        scope: SCOPES
      })
    });
    if (!tokenRes.ok) throw new Error(`Canje de token falló: ${tokenRes.status}`);
    const { access_token } = await tokenRes.json();

    // Obtener el perfil de la cuenta autenticada
    const profileRes = await fetch(`https://${instance}/api/v1/accounts/verify_credentials`, {
      headers: { Authorization: `Bearer ${access_token}` }
    });
    if (!profileRes.ok) throw new Error(`verify_credentials falló: ${profileRes.status}`);
    const account = await profileRes.json();

    // El avatar por defecto es uno GENERADO, no la foto de la instancia: esa
    // foto suele ser la cara de la persona y aparece junto a su zona en "Cerca".
    // Usarla sigue siendo posible, pero como decisión explícita desde el perfil.
    //
    // La semilla se deriva de la identidad federada, así que es estable: la
    // misma cuenta estrena siempre el mismo avatar sin tener que elegir nada.
    const semilla = avatar.semillaDesde(`${instance}:${account.id}`);

    // La identidad ya no vive en User: se busca la fila de Identity de este
    // proveedor. Así, cuando existan llaves de acceso o correo, entrar por
    // cualquiera de ellos lleva a la misma cuenta sin tocar nada de esto.
    const externalId = `${instance}:${account.id}`;
    const identidad = await prisma.identity.findUnique({
      where: { provider_externalId: { provider: 'MASTODON', externalId } },
      include: { user: { select: { id: true } } }
    });

    let user;
    if (identidad) {
      user = identidad.user;
      await prisma.$transaction([
        prisma.identity.update({
          where: { id: identidad.id },
          data: { originHandle: account.acct, lastLoginAt: new Date() }
        }),
        prisma.user.update({
          where: { id: user.id },
          data: {
            displayName: account.display_name || null,
            name: account.display_name || account.username,
            // Ni `handle` ni `avatar` se tocan al volver a entrar: son
            // elecciones de la persona, no datos de origen. Solo se refresca la
            // foto de la instancia, que sí lo es.
            mastodonAvatar: account.avatar || null
          }
        })
      ]);
    } else {
      // Alta: el handle sale del acct de origen, pero ya es de WeedTown y la
      // persona puede cambiarlo desde su perfil.
      const handle = await generarHandleUnico(account.username || account.acct);
      user = await prisma.user.create({
        data: {
          handle,
          displayName: account.display_name || null,
          name: account.display_name || account.username,
          avatar: avatar.urlDeAvatar(semilla),
          mastodonAvatar: account.avatar || null,
          identities: {
            create: {
              provider: 'MASTODON',
              externalId,
              instance,
              originHandle: account.acct,
              lastLoginAt: new Date()
            }
          }
        },
        select: { id: true }
      });
    }

    const token = jwt.sign({ userId: user.id }, process.env.JWT_SECRET, { expiresIn: '7d' });
    log('auth_exito', { proveedor: 'MASTODON', modo: identidad ? 'login' : 'alta', userId: user.id, requestId: req.id });
    // Token en el fragmento (#): no llega al servidor del frontend ni queda en
    // logs de acceso. `isNew` sí puede ir en la query: no es secreto, y es la
    // señal que el frontend usa para decidir si registra la atribución de
    // alta (HU-CTA-002) — no se guarda nada en el `state` firmado para esto.
    const isNewQuery = identidad ? '' : '?isNew=1';
    res.redirect(frontendUrl(`/auth/callback${isNewQuery}#token=${token}`));
  } catch (e) {
    console.error('Error en callback OAuth Mastodon:', e);
    res.redirect(frontendUrl('/login?error=oauth'));
  }
});

// DELETE /api/auth/identities/:id — quitar un método de acceso propio.
//
// Genérica a propósito: sirve igual para Mastodon, llave de acceso o correo,
// porque a todos los describe la misma fila de Identity. Un proveedor nuevo
// no necesita su propio endpoint de borrado.
router.delete('/identities/:id', requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  if (!id) return res.status(400).json({ error: 'ID requerido' });
  try {
    const identidad = await prisma.identity.findUnique({ where: { id } });
    if (!identidad || identidad.userId !== req.user.id) {
      return res.status(404).json({ error: 'Método de acceso no encontrado' });
    }
    const total = await prisma.identity.count({ where: { userId: req.user.id } });
    if (total <= 1) {
      return res.status(400).json({
        error: 'No puedes quitar tu único método de acceso: te quedarías sin forma de entrar'
      });
    }
    // Si era una llave de acceso, su fila en Passkey se borra en cascada.
    await prisma.identity.delete({ where: { id } });
    res.json({ message: 'Método de acceso eliminado' });
  } catch (e) {
    console.error('Error al eliminar identidad:', e);
    res.status(500).json({ error: 'Error al eliminar el método de acceso' });
  }
});

// GET /api/auth/me — usuario de la sesión actual
router.get('/me', requireAuth, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: {
        id: true, handle: true, displayName: true, email: true,
        name: true, avatar: true, phone: true, fullName: true, bio: true, age: true,
        birthdate: true, gender: true, createdAt: true, updatedAt: true,
        // El rol viaja en la sesión para que el frontend sepa si pintar /admin.
        // No es la autorización: esa se verifica en el servidor en cada petición.
        role: true, suspendedUntil: true, suspendedReason: true,
        // Para que el perfil pueda ofrecer "usar mi foto de Mastodon"
        mastodonAvatar: true,
        // Ciclo 19.5: qué versión de los Términos aceptó (null = ninguna registrada)
        terminosVersion: true, terminosAceptadosEn: true
      }
    });
    if (!user) return res.status(404).json({ error: 'Usuario no encontrado' });
    // La suspensión caduca sola: no se expone si ya venció
    const vigente = user.suspendedUntil && new Date(user.suspendedUntil) > new Date();
    res.json({
      ...user,
      // La versión que el SERVIDOR considera vigente: el navegador compara contra
      // esto y no contra su propia copia, que puede ir un despliegue atrasada.
      terminosVigentes: TERMINOS_VIGENTES,
      // Ciclo 20: desde cuándo se exige y si YA se le exige a esta cuenta. El servidor
      // decide; el navegador solo pinta (no hay dos copias de la regla que desfasar).
      terminosLimite: limiteDeTerminos(),
      terminosExigidos: terminosExigidos(user.terminosVersion),
      // Ciclo 21: cuántos días quedan (la franja de cuenta regresiva). null si ya aceptó.
      terminosDiasRestantes: user.terminosVersion === TERMINOS_VIGENTES ? null : diasParaLimite(),
      suspendedUntil: vigente ? user.suspendedUntil : null,
      suspendedReason: vigente ? user.suspendedReason : null
    });
  } catch (e) {
    console.error('Error en /auth/me:', e);
    res.status(500).json({ error: 'Error al obtener la sesión' });
  }
});

// HU-CTA-002 — atribución de altas, sin migración: nada se guarda en la
// base, solo se escribe una línea en logger.js. Puramente observacional
// (criterio 5): nunca decide autorización, así que un valor no reconocido o
// una llamada fuera de ventana simplemente no deja rastro, sin error.
const REF_WHITELIST = ['post', 'perfil', 'directo', 'reactivacion'];
// Ventana desde la creación de la cuenta dentro de la que se acepta la
// atribución. El frontend solo llama a este endpoint cuando el propio
// backend acaba de marcar la sesión como alta nueva (?isNew=1 o el `isNew`
// del passkey) — esta ventana es una segunda defensa contra un POST suelto
// sobre una cuenta vieja, no el mecanismo principal.
const ATRIBUCION_VENTANA_MS = 10 * 60 * 1000;

// POST /api/auth/attribution { ref } — requiere sesión (la cuenta que se
// acaba de crear) porque la atribución es "esta alta vino de tal CTA", y
// solo tiene sentido para la cuenta que la propia sesión ya identifica.
//
// HU-ATR-001: el evento cuenta y nada más. `userId` y `pid` cruzados en la
// misma línea reconstruirían "esta persona se registró desde el post de
// aquella" — un grafo de reclutamiento que la red no expone en ninguna otra
// superficie, y choca con la regla del panóptico (mide qué pasa en la red,
// no qué hace cada persona). `pid` se quitó del todo, no solo del log: no
// tenía otro uso que terminar aquí.
// Limitador propio del endpoint. HU-ATR-001 lo puso porque, sin `userId` en el
// log, no hay forma de deduplicar al contar y una cuenta nueva podría inflar
// la métrica hasta agotar el apiLimiter general.
//
// **Llaveado por cuenta, no por IP, desde el 11A.** Dos razones, y la primera
// es un bug que el ciclo destapó:
//
//   1. Ahora el endpoint no solo escribe una métrica: **incrementa el contador
//      de invitaciones**. Por IP, cinco personas dándose de alta desde el wifi
//      de una fiesta agotaban el cupo y las demás invitaciones se perdían en
//      silencio — castigando justo el caso de uso que el ciclo quiere.
//   2. La preocupación siempre fue "una cuenta inflando", así que la cuenta es
//      la llave correcta. Por IP era una aproximación.
//
// Va DESPUÉS de `requireAuth` para que `req.user` exista. Lo que se pierde es
// limitar peticiones sin sesión, y no se pierde nada: sin sesión el endpoint
// responde 401 antes de tocar la base, y el apiLimiter general (300/15min)
// sigue cubriendo esa puerta.
const attributionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `attr:${req.user.id}`,
  message: { error: 'Demasiadas peticiones. Intenta de nuevo en unos minutos.' },
  // `async` y con `await`: si el conteo se disparara sin esperar, la respuesta
  // saldría antes que la escritura y la prueba leería el contador todavía sin
  // actualizar. Cuesta un viaje a la base en una respuesta que ya es de error.
  handler: async (req, res, next, options) => {
    log('rate_limit_excedido', { limitador: 'attribution', ruta: req.originalUrl, requestId: req.id });
    // 13A: también es un escalón del recorrido, y el único que no pasa por el
    // manejador de abajo. Sin contarlo aquí, un tope de limitador se vería en
    // el tablero como "no hubo intentos", que es la lectura contraria.
    await registrar(RESULTADOS.LIMITADA, req.id);
    res.status(options.statusCode).json(options.message);
  }
});

// 11A: `invitadoPor` es el handle de quien compartió el enlace. Llega en la
// petición porque no hay otra forma —el servidor no puede adivinarlo— pero
// muere aquí: incrementa un contador y NO SE REGISTRA EN NINGUNA PARTE.
//
// La línea del log sigue siendo `{ref, requestId}`, exactamente igual que
// antes. Es deliberado hasta la obsesión: si aquí se escribiera el handle de
// quien invitó, el alta de la cuenta nueva deja su propia línea con marca de
// tiempo cercana, y **el grafo se reconstruye por correlación aunque la base
// no lo guarde**. El contador ciego no sirve de nada si el log lo delata.
// 13A: cada salida de este manejador registra su escalón en el conteo diario
// (src/lib/atribucion.js). La RESPUESTA NO CAMBIA — sigue siendo 204 siempre,
// pase lo que pase. Distinguir los casos hacia afuera convertiría el endpoint
// en el oráculo de existencia de handles que el 10A cerró; el diagnóstico vive
// en un agregado que solo ve un ADMIN, y sin identidades.
router.post('/attribution', requireAuth, attributionLimiter, async (req, res) => {
  const ref = REF_WHITELIST.includes(req.body?.ref) ? req.body.ref : null;
  if (!ref) {
    await registrar(RESULTADOS.REF_NO_VALIDO, req.id);
    return res.status(204).end();
  }
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user.id }, select: { createdAt: true, handle: true } });
    const enVentana = user && Date.now() - new Date(user.createdAt).getTime() < ATRIBUCION_VENTANA_MS;
    if (!enVentana) {
      await registrar(RESULTADOS.FUERA_DE_VENTANA, req.id);
      return res.status(204).end();
    }

    log('alta_atribuida', { ref, requestId: req.id });

    const invitadoPor = typeof req.body?.invitadoPor === 'string' ? normalizarHandle(req.body.invitadoPor) : null;
    if (ref === 'reactivacion') {
      // Campaña única a la base de la app anterior. Escalón propio para medirla.
      await registrar(RESULTADOS.REACTIVACION, req.id);
    } else if (ref !== 'perfil' || !invitadoPor) {
      // Llegó por un CTA sin invitador (un posteo público, un enlace directo).
      // Es una atribución de canal válida; no incrementa el contador de nadie.
      await registrar(RESULTADOS.SIN_INVITADOR, req.id);
    } else if (!esHandleValido(invitadoPor)) {
      await registrar(RESULTADOS.HANDLE_MAL_FORMADO, req.id);
    } else if (user.handle && invitadoPor === user.handle) {
      // Se detecta ANTES del updateMany, que también lo excluiría: sin esta
      // rama caería en `enlace_sin_destino` y el tablero diría "el enlace
      // apunta a nadie" cuando en realidad alguien probó su propia liga —
      // que es justo lo que hace el PO al validar, y lo que hará cualquiera
      // que estrene la suya.
      await registrar(RESULTADOS.AUTO_INVITACION, req.id);
    } else {
      // `updateMany` y no `update`: un handle que no existe simplemente
      // actualiza cero filas. Con `update` habría que capturar el error de
      // "no encontrado", y distinguir ese caso es empezar a construir el
      // oráculo de existencia de handles que 10A cerró.
      //
      // Nadie se puede auto-invitar: sería el fraude más barato posible. La
      // condición se conserva aquí aunque la rama de arriba ya lo filtre —
      // es la defensa real, no una optimización.
      const { count } = await prisma.user.updateMany({
        where: { handle: invitadoPor, id: { not: req.user.id }, deletedAt: null },
        data: { invitaciones: { increment: 1 } }
      });
      // `count` se ignoraba. Es el único lugar del sistema que sabe si el
      // enlace resolvió a alguien, y ahí es donde vivía el punto ciego que
      // este ciclo vino a cerrar.
      await registrar(count > 0 ? RESULTADOS.ATRIBUIDA : RESULTADOS.ENLACE_SIN_DESTINO, req.id);
    }
  } catch (e) {
    console.error('Error registrando atribución de alta:', e);
  }
  res.status(204).end();
});

module.exports = router;
