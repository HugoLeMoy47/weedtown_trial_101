// La dirección real de quien hace la petición, para los límites por IP.
// The real client address, used by the per-IP rate limits.
//
// EL PROBLEMA. En Render hay varios proxies delante del proceso. Con `trust proxy: 1`,
// `req.ip` era un proxy intermedio que cambia de petición en petición: cada persona caía
// en varios contadores y personas distintas los compartían (medido el 2026-12-30).
//
// LA SOLUCIÓN. Render recibe todo el tráfico público a través de Cloudflare, que pone la
// dirección del visitante en `CF-Connecting-IP` (y sobrescribe la que mande el cliente).
// Solo se cree cuando corremos en Render (`RENDER=true`): en otro sitio cualquiera podría
// escribir esa cabecera y estrenar contador en cada petición. Si falta o no es una IP,
// queda el `req.ip` de Express.
//
// SI CAMBIA EL ALOJAMIENTO, hay que revisar esto.
const { isIP } = require('net');

function ipCliente(req, res, next) {
  const cabecera = req.headers['cf-connecting-ip'];
  if (process.env.RENDER === 'true' && typeof cabecera === 'string' && isIP(cabecera)) {
    // Sobre `req.ip` para que valga en TODOS los limitadores, también los de cada ruta,
    // y express-rate-limit siga agrupando las IPv6 por subred.
    Object.defineProperty(req, 'ip', { value: cabecera, configurable: true, enumerable: true });
  }
  next();
}

module.exports = { ipCliente };
