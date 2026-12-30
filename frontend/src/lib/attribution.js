// HU-CTA-002 — atribución de altas sin migración, y validación de `next`
// (T5: redirección abierta) compartida con HU-CTA-003.
//
// El CTA agrega `?ref=post` y a veces `&next=<ruta>` a la URL de /login. Ese
// estado tiene que sobrevivir tres flujos de autenticación muy distintos:
//   - Mastodon: navegación completa fuera del sitio y de vuelta (el `state`
//     firmado del OAuth vive en authRoutes.js y no se toca aquí).
//   - Enlace mágico por correo: el clic puede pasar en otra pestaña o
//     dispositivo.
//   - Llave de acceso: todo ocurre en la misma carga de /login.
// Guardarlo en localStorage del lado del cliente cubre los tres casos con una
// sola implementación, sin tocar el `state` de Mastodon ni el token del
// enlace mágico — ambos ya en producción y fuera de este ciclo.
import api from '../services/api';
import { esRutaInterna } from './rutaInterna';
import { invitadorDeNext } from './invitador';

const REF_WHITELIST = ['post', 'perfil', 'directo', 'reactivacion'];
const REF_KEY = 'weedtown_pending_ref';
const NEXT_KEY = 'weedtown_pending_next';
// 11A: quién compartió el enlace. Se guarda aparte de NEXT_KEY porque
// `tomarNextPendiente()` CONSUME su valor al leerlo, y para entonces
// `registrarAltaSiCorresponde()` todavía no ha corrido.
const INVITA_KEY = 'weedtown_pending_invita';

function refValido(ref) {
  return REF_WHITELIST.includes(ref) ? ref : null;
}

// Se llama al aterrizar en /login. Un `ref` no reconocido se descarta en
// silencio (criterio de aceptación 1): no se guarda nada.
export function capturarAtribucion(searchParams) {
  const ref = refValido(searchParams.get('ref'));
  const next = esRutaInterna(searchParams.get('next'));
  if (ref) {
    try { localStorage.setItem(REF_KEY, ref); } catch { /* modo privado sin storage */ }
  }
  if (next) {
    try { localStorage.setItem(NEXT_KEY, next); } catch { /* modo privado sin storage */ }
  }
  // Solo con ref=perfil: un `next` a un perfil que llegó por otro camino no es
  // una invitación, y contarlo como tal inflaría el contador sin que nadie
  // invitara a nadie.
  const invita = ref === 'perfil' ? invitadorDeNext(next) : null;
  if (invita) {
    try { localStorage.setItem(INVITA_KEY, invita); } catch { /* modo privado sin storage */ }
  }
}

// El saludo a quien acaba de llegar vive en su propia clave y no en INVITA_KEY.
// Motivo de secuencia: `registrarAltaSiCorresponde()` corre ANTES de navegar al
// perfil y consume INVITA_KEY, así que para cuando la pantalla monta ya no
// existe. Esta se escribe justo en ese momento y la consume la pantalla.
const BIENVENIDA_KEY = 'weedtown_bienvenida_de';

/** Consume el saludo pendiente. Devuelve el handle de quien invitó, o null. */
export function tomarBienvenida() {
  try {
    const v = localStorage.getItem(BIENVENIDA_KEY);
    localStorage.removeItem(BIENVENIDA_KEY);
    return v;
  } catch { return null; }
}

// Se llama una sola vez, justo después de un login/alta exitoso, para saber
// a dónde volver. Consume el valor (no se reutiliza en el siguiente login).
export function tomarNextPendiente() {
  let next = null;
  try {
    next = localStorage.getItem(NEXT_KEY);
    localStorage.removeItem(NEXT_KEY);
  } catch { /* modo privado sin storage */ }
  return esRutaInterna(next);
}

// Se llama tras un login/alta exitoso, ya con el token guardado (para que el
// interceptor de axios mande la sesión). Solo manda algo al backend si de
// verdad hubo una atribución pendiente Y el backend indicó que esta sesión
// viene de una cuenta recién creada (`esNueva`) — un login normal no
// registra nada, aunque venga con `?ref=`.
export async function registrarAltaSiCorresponde(esNueva) {
  let ref = null;
  let invitadoPor = null;
  try {
    ref = localStorage.getItem(REF_KEY);
    localStorage.removeItem(REF_KEY);
    invitadoPor = localStorage.getItem(INVITA_KEY);
    // Se borra SIEMPRE, aunque no haya alta: si no, quedaría colgando y se
    // aplicaría al siguiente registro que hiciera esta persona en este equipo.
    localStorage.removeItem(INVITA_KEY);
  } catch { /* modo privado sin storage */ }
  if (!esNueva || !ref) return;
  try {
    await api.post('/auth/attribution', invitadoPor ? { ref, invitadoPor } : { ref });
    if (invitadoPor) {
      try { localStorage.setItem(BIENVENIDA_KEY, invitadoPor); } catch { /* sin storage */ }
    }
  } catch {
    // Puramente observacional: un fallo aquí no debe interrumpir el alta.
  }
}
