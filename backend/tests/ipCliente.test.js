// El límite por IP identifica a la persona y no al proxy (src/middlewares/ipCliente.js).
// Servidor Express propio: no usa la base de datos ni el backend de pruebas.
// The per-IP rate limit keys on the visitor, not on the proxy.
const express = require('express');
const rateLimit = require('express-rate-limit');
const { ipCliente } = require('../src/middlewares/ipCliente');
const { suite } = require('./lib');

module.exports = async function run() {
  const { results, check } = suite('IpCliente', 'wtipcliente');
  const previo = process.env.RENDER;

  const app = express();
  app.set('trust proxy', 1);
  app.use(ipCliente);
  app.use(rateLimit({ windowMs: 60000, limit: 100, standardHeaders: 'draft-7', legacyHeaders: false }));
  app.get('/', (req, res) => res.send(req.ip));
  const servidor = app.listen(0, '127.0.0.1');
  await new Promise(ok => servidor.once('listening', ok));

  /** Como en Render: la persona, y detrás un proxy que cambia en cada petición. */
  async function pedir(persona, proxy, cabecera = persona) {
    const res = await fetch(`http://127.0.0.1:${servidor.address().port}/`, {
      headers: {
        'X-Forwarded-For': `${persona}, ${proxy}`,
        ...(cabecera ? { 'CF-Connecting-IP': cabecera } : {})
      }
    });
    return { ip: await res.text(), quedan: Number(/remaining=(\d+)/.exec(res.headers.get('ratelimit'))[1]) };
  }

  try {
    process.env.RENDER = 'true';
    const a = await pedir('198.51.100.1', '10.0.0.1');
    const b = await pedir('198.51.100.1', '10.0.0.2');
    check('una persona tiene un solo contador aunque cambie el proxy', a.quedan === 99 && b.quedan === 98, `${a.quedan}, ${b.quedan}`);

    const c = await pedir('198.51.100.2', '10.0.0.2');
    check('otra persona tras el mismo proxy tiene su propio contador', c.quedan === 99, String(c.quedan));

    const d = await pedir('198.51.100.3', '10.0.0.3', 'no-es-una-ip');
    check('una cabecera que no es IP se ignora', d.ip === '10.0.0.3', d.ip);

    const e = await pedir('198.51.100.3', '10.0.0.4', null);
    check('sin cabecera queda el req.ip de Express', e.ip === '10.0.0.4', e.ip);

    delete process.env.RENDER;
    const f = await pedir('198.51.100.3', '10.0.0.5', '203.0.113.9');
    check('fuera de Render la cabecera no se cree', f.ip === '10.0.0.5', f.ip);
  } finally {
    if (previo === undefined) delete process.env.RENDER; else process.env.RENDER = previo;
    servidor.close();
  }

  return results;
};
