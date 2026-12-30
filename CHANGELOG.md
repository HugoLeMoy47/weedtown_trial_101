# Changelog

Formato inspirado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/),
adaptado a **una entrada por ciclo de trabajo** (no por commit ni por versión
semántica) — así es como se planea y se audita este proyecto. El razonamiento
de cada ciclo — trampas, opciones descartadas, hallazgos transferibles — vive
en `.planeacion/` (privado, sin versionar); esto es el registro del cambio:
qué se tocó y por qué, en dos o tres líneas.

Una tanda de CI falla si hay commits que tocan `backend/src/` o
`frontend/src/` desde el último cambio de este archivo (ver
`backend/tests/changelogAlDia.test.js`), salvo que el commit lleve
`[skip changelog]` en el mensaje.

## Límites por IP — identificar a la persona y no al proxy (2026-12-30)

### Corregido
- **Backend**: en Render, `req.ip` era un proxy intermedio, así que los límites por IP se repartían en varios contadores compartidos entre personas. `src/middlewares/ipCliente.js` toma `CF-Connecting-IP` solo cuando `RENDER=true`. Prueba en `backend/tests/ipCliente.test.js`.

## Avisos diarios — reintento ante 429/503 (2026-12-29)

### Corregido
- **CI** (`avisos-diarios.yml`): los dos pasos que llaman al backend reintentan hasta 3 veces ante 429, 502, 503, 504 o fallo de red, con `Retry-After` si viene y, si no, 60 s y 120 s. La lógica vive en `.github/scripts/llamar-interno.sh`, con prueba en `backend/tests/avisosReintento.test.js`. Los fallos del 18-dic (503) y 27-dic (429) los respondió el borde de Render/Cloudflare, no los límites de la aplicación; por eso no se tocó el backend ni se agregó otro secreto.

## Reactivación — Origen «reactivacion» en el alta (2026-12-30)

### Añadido
- **`ref=reactivacion`** (`authRoutes.js`, `atribucion.js`, `lib/attribution.js`): las altas que llegan por la campaña única a la base de la app anterior se cuentan en su propio escalón, visible en el panel de Indicadores. Sin migración y sin identidades. `/login?ref=reactivacion` abre en «Crear cuenta».

## Dependencias — Avisos altos de ws, engine.io y wrangler (2026-12-11)

### Cambiado
- **Backend** (solo `package-lock.json`): `engine.io` 6.6.11 → 6.6.13, `socket.io-adapter` 2.5.8 → 2.5.9 y `ws` 8.21.1 → 8.23.2. Cierra tres avisos altos de DoS remoto sin autenticación en Socket.IO (GHSA-v775-f652-7rv6, GHSA-c8pq-854x-25q2, GHSA-37g9-w4hg-h9qr), que tumbaron la auditoría semanal del 2026-12-08. `socket.io` sigue en 4.8.4.
- **Frontend**: override `ws` ^8.23.0 (`engine.io-client` 6.6.8 aún fija ~8.21; en el navegador se usa el WebSocket nativo), `wrangler` 4.165.0 → 4.173.1 (su `miniflare` traía el mismo `ws`) y `cross-spawn` 7.0.6 → 7.1.2 vía eslint (avisos solo de Windows). El frontend queda con 0 avisos. No se usó `npm audit fix --force`: proponía bajar `socket.io-client` a 4.2.0.
- Pendiente, sin romper el gate: dos avisos moderados de `minimatch` vía `nodemon` (solo desarrollo).

## Ciclo 24 — El login presenta a WeedTown (2026-11-26)

### Añadido
- **Presentación en `/login`** (`frontend/src/components/PresentacionWeedTown.jsx`): qué es WeedTown, cuatro diferenciales (sin contraseñas y con seudónimo, fotos sin metadatos, consentimiento por finalidad, bloqueo y moderación), seis funciones (feed, foros, chat, Cerca, amistades, avatar), tarjeta del Estudio de etiquetado con enlace a `/etiquetas` (se puede probar sin cuenta) y los subforos sembrados. Solo menciona lo que ya funciona; sin cifras ni peticiones al backend.

### Cambiado
- **`Login.jsx`**: en escritorio, presentación a la izquierda y acceso a la derecha (fijo al desplazarse); en móvil, acceso primero con enlace «¿Qué es WeedTown?» a la presentación. El botón «Crear mi cuenta» del final regresa al formulario en la pestaña «Crear cuenta». Los métodos de acceso y sus textos no cambian.

## Publicación — Marcador de versión en `/version.json` (2026-11-15)

### Añadido
- **`/version.json` en el build del frontend** (`frontend/vite.config.mjs` y comprobación en `.github/workflows/ci.yml`): emite un archivo estático con `version` (ciclo actual), `commit` (7 caracteres) y `built` (fecha ISO de compilación) para comprobar desde fuera si lo publicado en Cloudflare corresponde a `main`.

## B42 — Depurar las imágenes ya guardadas (2026-11-12)

### Añadido
- **`backend/scripts/depurar-imagenes-guardadas.js`** (`npm run depurar-imagenes`): recorre el bucket de Supabase Storage y quita los metadatos de las imágenes guardadas antes del ciclo 23B, con la misma `depurarMetadatos`. Por omisión **solo mira**; `--aplicar` exige `--respaldo` fuera de OneDrive y guarda cada original antes de reemplazarlo. No toca las fotos con orientación EXIF distinta de 1 (se verían giradas) ni las que no puede recorrer; las reporta. Decisión del PO del 2026-11-12. Lógica pura en `scripts/lib/depurar-guardadas.js` con su prueba (`tests/depurarGuardadas.test.js`, sin base ni red).

## Dependencias — react-router a la versión 7 (2026-11-12)

### Cambiado
- **`react-router-dom` pasa de 6.30 a 7.18.5** en el frontend (decisión del PO). Corrige los dos avisos moderados de `npm audit` que quedaban (GHSA-wrjc-x8rr-h8h6 y GHSA-337j-9hxr-rhxg); el frontend queda con 0 avisos. Las importaciones siguen desde `react-router-dom`, que en la v7 reexporta `react-router`.
- Sin cambios de código: la app usa `BrowserRouter` con rutas planas, todos los enlaces son absolutos y la única ruta comodín redirige a `/feed`, así que los cambios de comportamiento de la v7 (rutas relativas dentro de comodines, transiciones) no la tocan. La v7 pide Node 20 o más; el repo usa 22.

## Ciclo 23B — El servidor vuelve a quitar los metadatos de las imágenes (2026-11-11)

### Corregido
- **Una subida directa a la API guardaba la foto con sus metadatos** (B37). Solo el navegador los quitaba; quien llamara a `POST /api/media/upload` por fuera conservaba coordenadas, modelo del equipo y fecha. Nuevo `src/lib/metadatosImagen.js`: recorre el contenedor y copia solo lo necesario para pintar la imagen (lista de permitidos), sin recodificar y sin dependencia nueva. JPEG: fuera EXIF, XMP, IPTC, comentarios, miniaturas y lo que venga tras el fin de la imagen; se conservan JFIF, el perfil ICC y el segmento de Adobe. PNG: fuera `eXIf`, `tEXt`, `iTXt`, `zTXt`, `tIME` y cualquier bloque desconocido. WebP: fuera `EXIF` y `XMP `, con sus banderas apagadas en `VP8X` y el tamaño del contenedor corregido. Aplica a **toda** subida.
- **Falla cerrado:** un archivo que no se puede recorrer de principio a fin (truncado, longitudes imposibles, sin datos de imagen) o cuyo contenido no corresponde al tipo declarado se rechaza con 400 y no se guarda.

### A saber
- La orientación vive en el EXIF: una foto subida directo a la API puede quedar girada. El navegador ya la aplica antes de subir, así que el uso normal no cambia.
- Las imágenes ya guardadas no se reprocesan.

## B8 — Correo «¿cómo estás?» a quien lleva 21 días sin entrar, apagado (2026-11-11)

### Añadido
- **El saludo de la comunidad** (`src/lib/mensajeComunitario.js`): a quien activó «Mensajes de la comunidad» y lleva **21 días o más sin actividad** (criterio del PO, sobre `User.ultimaActividadDia`). **Uno solo por ausencia:** `User.avisoAusenciaDia` (migración aditiva `20261111120000_aviso_ausencia`) guarda el último día de actividad de la ausencia por la que ya se escribió; solo una ausencia nueva genera otro. La constancia se guarda solo si el correo salió. Pasa por `enviarCorreo`: consentimiento vigente, un correo al día, tope global, pie con baja en un clic. No lleva nada de nadie más ni dice cuántos días lleva la persona sin entrar. El campo nuevo entra a «mis datos» y se borra con la cuenta.
- `POST /api/interno/mensajes-comunitarios` (mismo secreto y mismas reglas que `/avisos-diarios`) y un segundo paso en `avisos-diarios.yml` que la llama a diario.

### Cambiado
- El texto de `mensajes_comunitarios` dice «tres semanas o más» y que se guarda por cuál ausencia ya se escribió; **sube a la versión `2026-11-11`**. Nadie la tenía activa (nunca estuvo disponible).

### No se hizo, a propósito
- **No se envió ningún correo y la finalidad sigue «próximamente».** El texto del correo es un borrador que espera la revisión del PO; prenderla es voltear `disponible` en una línea.

## Ciclo 23A — Personas activas en el panel (2026-11-11)

### Añadido
- **«Personas activas» es la primera tarjeta de «Actividad por superficie»** en `/admin` → Indicadores (B36). El backend la entrega desde el ciclo 19 (`actividad.personasActivasPorDia`) y el panel no la pintaba. Cuenta cualquier visita con sesión; el total suma personas por día; los días anteriores al ciclo 19 salen en 0. Es la línea base para medir el ciclo 23. Solo frontend; `MiniSerie` acepta un texto de ayuda opcional.

## Seguridad — Dependencias vulnerables (2026-11-09)

### Corregido
- **Backend:** `body-parser` 1.20.9 (vía `express` 4.22.3) y `multer` 2.5.0; quitan dos avisos altos de denegación de servicio (GHSA-27r3-jxmh-p828, GHSA-q7qp-rjg7-q26m). `npm audit --omit=dev` queda en 0.
- **Frontend:** `follow-redirects`, `undici` (vía `wrangler`) y `zod` a versiones corregidas dentro de los rangos ya declarados; `npm audit` queda sin altas.
- Solo cambian los `package-lock.json`; ningún `package.json` ni código. Queda abierto `react-router` (moderada, GHSA-wrjc-x8rr-h8h6 y GHSA-337j-9hxr-rhxg): la corrección exige pasar de la v6 a la v7 y se decide aparte.

## B30 — Agregar un correo es visible (2026-10-20)

- En el Centro de privacidad, quien no tiene correo ve un enlace opcional a su perfil para agregar uno. En Accesos, el campo «Correo de respaldo» explica para qué sirve, que es opcional, que no se publica y que se confirma con un enlace. El mecanismo ya existía; solo faltaba hacerlo descubrible. Sin migración. No se agregó pista en la compuerta de Términos (decisión: no mezclar un aviso opcional con una pantalla de aceptación).

## Ajuste 2026-10-20 — Límite de la compuerta al 23 de noviembre

- El aviso por correo se reprogramó al 23 y 24 de octubre; el **límite pasa de `2026-11-20` a `2026-11-23`** (30 días tras el último envío) para que quien se entere por correo tenga sus 30 días completos. No cambia el texto de los Términos ni su versión; el correo toma la fecha de `limiteDeTerminos()`.

## Ciclo 22.1 — La dirección de contacto real, aviso de Términos desde el backend y cuenta oficial (2026-10-20)

### Corregido
- **Nadie podía activar una finalidad de correo, y el aviso de Términos no habría llegado a nadie.** Los ciclos 20 a 22 daban por hecho que el correo de contacto vive en `User.email`, pero **ninguna de las 113 cuentas lo tiene** (el perfil no tiene forma de ponerlo): las 87 que entran por correo guardan su dirección solo como identidad de acceso. Las pruebas sembraban `User.email` a mano y todo pasaba en verde; se descubrió contando cuentas reales antes de mandar el aviso. Nuevo `src/lib/contacto.js`: la dirección de contacto es `User.email` si existe y, si no, la de su acceso por correo. Lo usan el consentimiento, `enviarCorreo`, las campañas, el aviso de actividad y el aviso de Términos. Quien activa una finalidad ve **a qué dirección** se le escribiría (enmascarada); las cuentas sin dirección (llave de acceso o Mastodon) ven por qué no pueden. **`avisos_correo` estuvo «disponible» sin que nadie pudiera activarla.**

### Añadido
- **El aviso de Términos lo manda el backend** (`POST /api/interno/aviso-terminos`), no una computadora: ahí viven la clave de Resend y la base viva, y un archivo de registro local no sobrevive en Render. Deja constancia en la base (`User.avisoTerminosVersion`, migración `20261023120000_aviso_terminos`; se exporta y se borra con la cuenta). Tres modos: **simulación** (por defecto), **prueba** (`{solo: correo}`: un correo `[PRUEBA]` a una dirección, sin constancia) y **envío real** (`{enviar: true}`), que exige que el PO lo **arme** con `AVISO_TERMINOS_ACTIVO` igual a la versión vigente (si no, 409; un cambio de texto lo desarma solo). Workflow `aviso-terminos.yml`, programado para el 21 y el 22 de octubre y **sin efecto mientras no esté armado**.
- **`scripts/crear-cuenta-oficial.js`**: crea `@weedtown` (handle reservado) una sola vez. Prueba por defecto; crear exige `--crear --confirmo=weedtown`.

### Cambiado
- `scripts/enviar-aviso-terminos.js` deja de enviar: ahora es una **simulación de solo lectura**.

## Activación de los avisos por correo (2026-10-20)

### Cambiado
- **`avisos_correo` pasa a «disponible».** El PO configuró `CRON_SECRET` (Render y repositorio) y `BACKEND_URL`; se comprobó de punta a punta: la ruta interna responde 200 con el secreto, y el workflow `avisos-diarios.yml` la llama y termina en verde. Desde ahora, quien tenga correo en su perfil puede activarlos en «Mis decisiones de privacidad». El primer resumen sale a las 09:00 (México) del día siguiente, solo para quien los haya activado, con un correo al día como máximo y solo números (nunca quién ni qué dijeron).

## Ciclo 22 — Baja en un clic y envío de correo con consentimiento (2026-10-20)

### Añadido
- **Baja en un clic** (B25): enlaces firmados (`src/lib/bajaCorreo.js`, HMAC con clave propia derivada de `BAJA_SECRET` o `JWT_SECRET`, con separación de dominio: un token de baja no es una sesión ni al revés). No caducan. `POST /api/baja?token=` apaga **solo esa finalidad** (idempotente; igual exista o no la cuenta) y `GET /api/baja/info` dice cuál es sin cambiar nada. **Es un POST**: un antivirus que visite el enlace no da de baja a nadie. Acepta el POST de un clic del propio cliente de correo (RFC 8058). Página pública `/baja`, fuera de la compuerta de Términos.
- **Un solo camino para el correo que no es de servicio** (B26, `src/lib/correos.js`): exige consentimiento activo de la versión vigente, cuenta viva con correo y sin suspensión, **un correo al día por persona** y un **tope diario global** (80; `CORREOS_MAX_DIA`). Los topes se **reclaman antes de enviar** (dos envíos simultáneos a la misma persona: pasa uno) y se **devuelven si el envío falla**. Agrega solo el pie (quién lo envía, enlace firmado de baja) y las cabeceras `List-Unsubscribe`. Guarda `User.ultimoCorreoDia` (una fecha que se sobrescribe) y `ConteoCorreo` (un número por día, sin identidades); migración `20261022120000_correos`; entra al respaldo, a «mis datos» y se borra con la cuenta.
- **Campañas comerciales** por script (`scripts/enviar-comercial.js`, `src/lib/campanas.js`): el texto es un archivo del PO. **Prueba por defecto**; enviar exige `--enviar`, `--confirmo=N` y `MAIL_DRIVER=resend`. Rechaza una campaña de ejemplo y una que traiga su propio enlace de baja. Solo a quien tiene el consentimiento comercial activo y vigente. No repite (registro con hashes).
- **Avisos de actividad** (`src/lib/avisosActividad.js`): un correo al día **solo con números** (reacciones, respuestas y mensajes sin leer de las últimas 24 h), nunca quién ni qué dijeron. `POST /api/interno/avisos-diarios` (para el cron): **no existe sin `CRON_SECRET`** y compara el secreto en tiempo constante. Workflow `avisos-diarios.yml`, que no falla mientras falten los secretos.

### Cambiado
- Los textos de `avisos_correo` y `comunicaciones_comerciales` ahora dicen lo que de verdad se hace (cuántas, nunca quién; un correo al día; se guarda la fecha del último correo) y **suben a la versión `2026-10-21`**. Es el mecanismo del ciclo 20 funcionando: quien hubiera activado la comercial con el texto viejo queda «desactualizada» y vuelve a confirmar; ninguna otra finalidad se ve afectada.
- `mailer.enviarAviso` acepta cabeceras.

### No se hizo, a propósito
- **No se envió ningún correo**, ni comercial ni de aviso. `avisos_correo` **sigue «próximamente»**: nadie puede activarla hasta que el PO configure los secretos del cron y la variable en Render. Voltear `disponible` es un cambio de una línea.
- La ruta real de Resend con cabeceras no se ejercitó contra la API.

## Ciclo 21 — Términos con la compuerta declarada, franja con cuenta regresiva y aviso por correo (2026-10-21)

### Añadido
- **Dos secciones nuevas en `Terms.jsx`**, con el texto aprobado por el PO: «Aceptación y acceso» (la base se acepta para operar la red; **30 días de anticipación**; pasado el plazo no se usa la red pero **la cuenta no se borra**: se puede descargar, eliminar o volver) y «Decisiones opcionales» (todo lo demás está apagado por defecto, se decide en «Mis decisiones de privacidad» y **no aceptarlo nunca limita el acceso**). Ahora los Términos dicen lo que la pantalla ya hacía.
- **Franja con cuenta regresiva** arriba de la app mientras hay plazo: «Quedan N días para aceptar los Términos actualizados (hasta el …)». Se puede cerrar por la sesión, **salvo en los últimos 7 días**. Los días los calcula el servidor (`terminosDiasRestantes` en `/auth/me`); el navegador no recalcula fechas.
- **Aviso único por correo** (`scripts/enviar-aviso-terminos.js` y `src/lib/avisoTerminos.js`): correo de **servicio**, no comercial, con el texto aprobado. **Por defecto es una prueba** (dice a quién le escribiría y cómo se vería; no manda nada ni toca ningún registro). Para enviar hacen falta tres cosas a la vez: `--enviar`, `--confirmo=<N>` (el total de pendientes que la prueba mostró) y `MAIL_DRIVER=resend` (con el driver `log` se niega, porque daría por enviado lo que solo se imprimió). No manda dos veces a la misma dirección (el registro guarda el **hash**, no la dirección), tiene tope por corrida (80; el tier gratuito de Resend admite ~100 al día) y un fallo no se marca como enviado. `mailer.js` suma `enviarAviso` y `RESEND_REPLY_TO` opcional.

### Cambiado
- **Versión de los Términos: `2026-10-21`** (en backend y frontend; vuelve a pedir aceptación a todas las cuentas, dentro del plazo). La versión es la fecha **desde la que rige** el texto.
- **Límite de la compuerta: `2026-11-20`** (publicación + 30 días; era 2026-11-19), decisión del PO.

### No se hizo, a propósito
- **No se envió ningún correo.** El envío lo ordena el PO, aparte, con credenciales de producción.
- La ruta de Resend de `enviarAviso` **no se ejercitó contra la API real** (no hay credenciales aquí); su cuerpo es el del envío del enlace mágico, que sí funciona en producción.

## Ciclo 20 — Consentimientos por finalidad, Centro de privacidad y compuerta de la capa base (2026-10-20)

### Añadido
- **Consentimientos por finalidad:** tabla `Consentimiento` (usuaria, finalidad, versión del texto, estado, fecha; migración `20261021120000_consentimientos`) y catálogo en `src/lib/consentimientos.js`, que es la **única fuente de los textos** (el navegador los pide a la API). Seis finalidades, todas **apagadas por defecto**: `medicion_personal`, `reconocimientos`, `avisos_correo`, `mensajes_comunitarios`, `resumen_cerca` y `comunicaciones_comerciales`. Cada una lleva su propia versión: un cambio de texto solo vuelve a preguntar por esa. Solo se puede activar lo que **existe** (`disponible`; hoy solo la comercial) y lo que usa el correo exige tener correo en el perfil. Revocar no borra la fila: queda con su fecha. `tieneConsentimiento()` es la pregunta que tendrá que hacer cualquier función antes de usar un dato. `GET /api/consentimientos` y `PUT /api/consentimientos/:finalidad`, en Swagger. Se exporta con «mis datos», se borra con la cuenta y entra al respaldo.
- **Centro de privacidad** (`/privacidad`, «Mis decisiones de privacidad», enlazado desde el pie): la capa base —qué se exige y cuándo la aceptaste—, las decisiones opcionales con su *para qué / cómo se trata / qué no hacemos*, y descargar o eliminar los datos.
- **Compuerta de la capa base:** quien no acepte la versión vigente de los Términos pierde el acceso **a partir del 2026-11-19** (30 días de gracia desde este aviso). **La cuenta nunca se borra**: la pantalla ofrece aceptar, decidir las opciones, descargar los datos o eliminar la cuenta. Se aplica **en el servidor** (`requireAuth` responde 403 `TERMINOS_PENDIENTES` salvo a las seis rutas que la pantalla necesita; la lista es cerrada) y el navegador solo la pinta. `/auth/me` trae `terminosLimite` y `terminosExigidos`, así que el navegador no recalcula fechas. Antes del límite, quien no aceptó ve un aviso con «Más tarde» y «Acepto» del mismo peso. Solo se exige la base: ninguna finalidad condiciona el acceso.
- **Sin bomba de tiempo:** `TERMINOS_LIMITE` (formato `AAAA-MM-DD`; un valor inválido se ignora) sobreescribe el límite, y los runners de pruebas (`tests/run.js`, `e2e/run.js`) lo alejan a 2099. Sin esto, el 19 de noviembre cada cuenta de prueba (que nace sin versión) habría quedado bloqueada.

### Cambiado
- `AvisoTerminos` (19.5) pasa a `PuertaTerminos`, que envuelve las rutas: la compuerta **reemplaza** las pantallas, así que ninguna petición sale antes de resolverse. `/terms` siempre es accesible.
- El medidor de actividad (19A) **no cuenta** a quien ya está bloqueado por la compuerta: el medidor es parte de lo que se acepta.
- `requireAuth` es ahora una fábrica (`crearRequireAuth`) para poder probar la compuerta con un reloj y un límite inyectados; `requireAuth` sigue siendo la instancia de siempre.

### No se hizo, a propósito
- **No se envía ningún correo** y no se mide nada nuevo: este ciclo solo guarda y pregunta. Las finalidades «próximamente» no se pueden activar.
- **No se cambió el texto de los Términos** (la versión sigue siendo `2026-10-20`): la regla de la compuerta se dice en el aviso y en la pantalla. Conviene declararla en `Terms.jsx` en el próximo cambio de texto.

## Ciclo 19.5 — Términos: cláusula de medición y registro de aceptación (2026-10-20)

### Añadido
- **Cláusula «Medición de uso, sin historial»** publicada en `Terms.jsx` (sección 2), con el texto aprobado por el PO. Declara lo que el 19A ya guardaba: solo la fecha del último día de uso, que se sobrescribe; se borra al eliminar la cuenta y sale en la exportación. Los Términos muestran su versión vigente.
- **Registro de la aceptación:** `User.terminosVersion` y `User.terminosAceptadosEn` (migración `20261020220000_terminos_aceptacion`). La versión es la fecha de publicación del texto (`2026-10-20`) y vive en `backend/src/lib/terminos.js` y `frontend/src/lib/terminos.js`; una prueba falla si divergen. `POST /api/profile/me/terminos` solo acepta la versión **vigente**, es idempotente (cuenta la primera aceptación) y está documentado en Swagger. `GET /api/auth/me` devuelve `terminosVersion`, `terminosAceptadosEn` y `terminosVigentes`. El dato se exporta con «mis datos» y se borra al eliminar la cuenta.
- **Desde el login:** marcar la casilla de 18+ y Términos deja la marca de la versión leída; al haber sesión, se registra en silencio. Las **113 cuentas existentes** quedan sin versión (no podían aceptar un texto que no existía) y ven **un aviso una vez por sesión**, con «Más tarde» y «Acepto» de igual peso. No bloquea nada.

- **Frase «Registro de aceptación»** en `Terms.jsx`, aprobada por el PO: declara que se guarda qué versión se aceptó y cuándo, que se borra con la cuenta y que sale en la exportación. Va en la **misma versión** `2026-10-20`, porque se publica junto con el registro y nadie había aceptado aún.
- **Pruebas rápidas en local:** `npm run test:local` corre la misma suite contra un Postgres 16 en Docker (~2 min contra ~25 min del Supabase remoto), sin tocar `.env.test`. `TEST_ENV_FILE` le dice a `tests/run.js` y `tests/reset.js` qué archivo de entorno usar. Ver el README.

### Decisiones del PO que guían los ciclos siguientes (no se construyen aquí)
- **Consentimiento por finalidad:** capa base anónima obligatoria y cinco capas opcionales, apagadas por defecto y revocables (medición personal, reconocimientos, avisos por correo, mensajes comunitarios, resumen «cerca»), más `comunicaciones_comerciales` como finalidad propia. A las cuentas presentes les llega todo desactivado.
- **Compuerta de la capa base:** quien no la acepte pierde el acceso tras **30 días de gracia**; la cuenta nunca se borra. Ver `BACKLOG.md` (B19, B21, B24).

## Ciclo 19 — Medición agregada de actividad, versión visible y CI/CD barato (2026-10-20)

### Añadido
- **Personas activas por día** (19A): `User.ultimaActividadDia` (solo una fecha, **se sobrescribe**: no hay historial) y `ConteoActividad` (un número por día, sin identidades), migración `20261020180000_actividad_agregada`. Cualquier petición autenticada cuenta, no solo escribir; una persona suma 1 por día aunque haga mil peticiones o se reinicie el servidor (la garantía vive en el `UPDATE`, no en el mapa en memoria). El día es el de México. Nunca lanza ni retrasa la petición. Aparece en el Panóptico como `actividad.personasActivasPorDia`, solo `ADMIN`. La fecha se exporta con «mis datos» y se borra al eliminar la cuenta. La tabla entra al respaldo (grupo `metricas`).
- **Versión visible** (19B): el pie muestra `ciclo N · commit · fecha de compilación`; al tocarlo, pide `GET /health` y suma el commit y el arranque del backend. `/health` ahora devuelve `commit` e `iniciadoEn`.
- **CI/CD** (19C): auditoría semanal de dependencias (`auditoria-semanal.yml`) y Dependabot agrupado por semana, con la serie 6.x de `react-router-dom` fija.

### Cambiado
- `README.md`: sección «Qué está automatizado y qué vive en los paneles», con lo que el repositorio **no** puede arreglar solo (Cloudflare y Render publican sin esperar al CI).

### Pendiente de decisión del PO
- Cláusula de los Términos para la fecha de actividad: borrador en `.planeacion/borrador_terminos_ciclo19.md`. **No se ha publicado ningún cambio a los Términos.**

## Ciclo 18 — Ficha Open Graph de hilos del foro (2026-10-20)

### Añadido
- Los hilos (`/forum/:slug/post/:id`) tienen ficha al pegarse en WhatsApp, Telegram, X o Facebook. **No lleva nada del hilo:** el foro exige sesión, así que la tarjeta dice «Conversación en <subforo>» con el texto institucional del subforo. El Worker le pide la ficha al **subforo**, de modo que el id del hilo nunca viaja al backend y la tarjeta es idéntica exista o no ese hilo (no sirve para verificar ids). Lleva `noindex`. Sin cambios de backend, API ni migraciones.
- El id del hilo se acota a 9 dígitos en la regex del Worker, para que no se pueda llenar la caché del borde con claves inventadas.
- Subforo y posteo no cambian.

### Cambiado
- La documentación decía que los hilos «no tienen ficha, y es una decisión». Se conserva la decisión de fondo (su título y contenido no salen) y se corrige lo que dice: ahora hay ficha, vacía de hilo.

## Ciclo 17 — Cierre de la enumerabilidad: búsqueda de personas y perfil por id (2026-10-20)

### Corregido
- **P2 (B-1):** `GET /api/chat/users` enumeraba toda la plataforma (handle, nombre y avatar), incluía borradas y suspendidas, y entregaba `confirmacionesLectura` y `mostrarEnLinea` de desconocidos. Ahora la búsqueda parcial o por nombre se acota a tu red y a quien activó `perfilPublico`; el **handle exacto** sigue encontrando a cualquiera (es la credencial, y así sigue funcionando agregar a alguien por su handle); solo devuelve identidad.
- **P2 (B-3):** `GET /api/profile/:id` entregaba la identidad de cualquiera recorriendo ids secuenciales. Por id ahora solo resuelve si la persona ya es visible por otra vía: tu red, `perfilPublico`, o un posteo público suyo (para que el CTA de invitación bajo un posteo siga llegando). Fuera de eso responde igual que «no existe». Por handle no cambia nada.
- **P3 (B-2):** `POST /api/chat/conversations` ya no abre chat con cuentas borradas ni suspendidas.

### Cambiado
- El cálculo de la red (amigos y amigos de amigos) sale de `mention-suggestions` a `backend/src/lib/red.js`, compartido por las tres superficies.
- Placeholder de la búsqueda en Amigos: «Busca en tu red, o escribe un handle exacto…».

## Ciclo 16 — Enumerabilidad y auditoría del bloque entre ciclos (2026-10-20)

### Corregido
- **P2 (A-1):** `chat:query_presence` era un oráculo de presencia: cualquier sesión consultaba a cualquier id, incluidos bloqueados, suspendidos y borrados. Ahora exige chat compartido, sin bloqueo, cuenta viva y reciprocidad, y toda negativa responde igual que «desconectado». Tope de 30 consultas por minuto por conexión.
- **P2 (A-2):** dos cambios de handle simultáneos saltaban el cooldown de 180 días. El `UPDATE` ahora se condiciona al estado leído; el perdedor recibe 409. Un choque de unicidad también da 409 en vez de 500.
- **P2 (A-3), decisión del PO:** el handle abandonado se reserva 90 días (`HandleReservado`, migración `20261020120000_handle_reservado`), para que enlaces de invitación y menciones viejas no pasen a una persona distinta. No hay redirección. La tabla entra al respaldo (grupo `cuentas`).

### Añadido
- La invariante **enumerabilidad ≠ direccionabilidad** escrita donde se decide (`profileRoutes.js`) y fijada por pruebas en pares: `perfilPorHandle.test.js` (direccionable) y `menciones.test.js` (no enumerable). El segundo grado de sugerencias queda anotado como deliberado.
- Auditoría de lectura 16B de las rutas que devuelven identidad ajena. Hallazgos **sin corregir** (por regla del barrido): `GET /api/chat/users` enumera la plataforma (B-1), `POST /api/chat/conversations` no excluye borradas/suspendidas y sondea ids (B-2), `GET /api/profile/:id` por id secuencial salta la invariante (B-3).
- `presenciaConsulta.test.js`.

## Entre los ciclos 14 y 15 — chat, handle, mes patrio y etiquetas PE420 (2026-09-11 → 2026-10-16)

Entró a `main` en paralelo a la rama del ciclo 15, sin plan ni prompt, y se
registra aquí a posteriori al cerrar el ciclo 15 (política P-03). Lo que sigue
sale de los mensajes de commit, no de una auditoría: **no se ha auditado.**

### Añadido
- Chat: reciprocidad estricta y privacidad de presencia en tiempo real (migración `chat_reciprocidad_y_presencia`).
- Cambio de handle con cooldown de 180 días (máximo 2 al año; el primer cambio de una cuenta nueva es libre), `GET /api/profile/check-handle` y validación en vivo en el perfil (migración `handle_cooldown_politica`).
- Temática visual del mes patrio con toggle manual.
- Estudio de etiquetado artesanal PE420 en `etkt420.weedtown.social` y `/etiquetas`, y ficha Open Graph de 1200×630 desde el Worker (`run_worker_first`).

### Corregido
- Gate de `npm audit` en rojo por avisos nuevos (axios, undici, sharp, `proxy-addr` crítica en backend, entre otros): `npm audit fix` en ambos lockfiles. El backend audita solo producción (`--omit=dev`) porque `braces`, vía `nodemon`, no tiene versión corregida.

## Ciclo 15 — Reparación del ciclo 14 y guardia de proceso (2026-09-03)

### Corregido
- **P0:** una mención en un posteo `FRIENDS` filtraba el contenido completo a quien no era amigo del autor, tanto por la campana como por WebSocket.
- **P1:** Cerca publicaba en el feed al compartir zona por defecto (opt-out disfrazado de opt-in) y arrastraba la intención a un posteo público permanente.
- **P1:** `mention-suggestions` aceptaba `q` de un carácter y buscaba en toda la plataforma sin respetar el perfil público, fuera de la red de quien busca.
- **P2 × 3 + P3 × 2:** reasignación de suscripción push por endpoint ajeno; SSRF por host de push sin lista blanca; menciones sin tope por texto; regex de mención discrepante entre frontend y backend; `TOKEN_REGEX.lastIndex` compartido entre renders; `notificationclick` del Service Worker secuestrando la pestaña activa.
- **15F, auditoría del propio ciclo 15:** el recorte de contenido ajeno era una *denylist* por tipo (`type !== 'MENTION'`) que habría dejado pasar cualquier tipo nuevo con destinatario tercero — se invirtió a *allowlist* (`TIPOS_CON_EXTRACTO`). De paso se cerró el mismo patrón en `forumPost.title`, que la primera pasada del ciclo dejó sin recortar. Y una prueba propia del ciclo afirmaba sobre el total de notificaciones en vez del delta, así que nunca podía pasar como estaba escrita — corregida.
- El proyecto Supabase dedicado a pruebas se eliminó; `weedtown_test` pasa a vivir en el mismo proyecto que producción, distinguido solo por `?schema=` (política P-01). Al correr la suite completa por primera vez desde que el proyecto anterior se cayó, aparecieron tres bugs pre-existentes que nadie había podido ver: el guardia de producción de `consolidar-foros.js` comparaba solo el ref de proyecto (ahora también mira el schema); `atribucionConteo.test.js` tenía una consulta a `information_schema.columns` sin `table_schema = current_schema()` (duplicaba columnas); y la prueba de bloqueo mutuo en `menciones.test.js` llamaba a una ruta que nunca existió desde el ciclo 14, así que nunca bloqueó a nadie de verdad.

### Añadido
- Este archivo, y la prueba de CI que exige mantenerlo al día (`backend/tests/changelogAlDia.test.js`).

## Ciclo 14 — Web Push, menciones y presencia en Cerca (2026-08-25 → 2026-09-03)

### Añadido
- Web Push (VAPID) con Service Worker, suscripción/desuscripción y despachador asíncrono no bloqueante.
- Menciones `@handle` con autocompletado y notificaciones en feed y foros.
- Botón de chat directo desde el perfil público, embebido de YouTube, navegación directa desde la campana de notificaciones y publicación opcional de presencia en Cerca.

Entregado sin plan ni prompt — el primer ciclo desde que existe el método sin
ninguno de los dos. Origen de la auditoría (`2026-09-03_auditoria_ciclo14.html`)
que produjo el ciclo 15.

## Ciclo 13 — Ola 5: activación (2026-08-10)

### Añadido
- Conteo de atribución persistente (`ConteoAtribucion`) para auditar altas referidas.
- Diálogo de bienvenida para incorporar perfiles vacíos en cuarentena.
- Consolidación de subforos dispersos en cuatro temáticos activos (Cultivo, Extracciones, Cultura y Dudas).
- Saludo mutuo en Cerca (responder un toque desde la campana) y fechas relativas unificadas con actualización en vivo.

### Corregido
- Ningún respaldo era restaurable: faltaba registrar en `scripts/respaldo.js` el modelo `ConteoAtribucion` recién creado en este mismo ciclo.

## Ciclo 12 — Ola 4: consolidación y confiabilidad (2026-08-10)

### Añadido
- E2E de Playwright conectado a CI contra un Postgres efímero del runner.
- `documentacionApi.test.js`: guardia que compara rutas montadas contra `swagger.json` y truena en CI si se desfasan.
- Gate de `npm audit --audit-level=high` en frontend y backend.
- Respaldo estructurado de tablas en orden topológico de FK, con restauración probada.

### Corregido
- Cuatro fallas intermitentes de CI: una aserción de cuarentena que dependía del reloj, `reset.js` exigiendo `.env.test` en el runner de E2E, el handle duplicado en el perfil, y un comentario dentro de un bloque plegado de YAML que tumbaba ambos jobs.

## Ciclo 11 — Ola 3: crecimiento y juego (2026-08-09)

### Añadido
- Invitaciones con contador ciego (`/@handle?ref=perfil`), sin relación persistida en base entre invitador e invitado.
- Ficha Open Graph de perfil para redes sociales, generada en el Worker de Cloudflare.

### Corregido
- El aviso de "te invitó" nunca aparecía, y quedaba un `0` suelto colgado en el perfil.
