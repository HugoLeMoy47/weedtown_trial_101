// El reintento del cron de avisos (.github/scripts/llamar-interno.sh), contra un servidor
// local de mentira. No usa la base de datos ni el backend.
// Retry behaviour of the daily-notices cron script, against a local fake server.
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const { suite } = require('./lib');

const SCRIPT = path.join(__dirname, '..', '..', '.github', 'scripts', 'llamar-interno.sh');

/** Corre el script contra un servidor que contesta `respuestas` en orden (la última se repite). */
async function correr(respuestas) {
  let llamadas = 0;
  const servidor = http.createServer((req, res) => {
    const r = respuestas[Math.min(llamadas++, respuestas.length - 1)];
    res.writeHead(r.codigo, { Connection: 'close', ...r.cabeceras });
    res.end('{}');
  });
  await new Promise(ok => servidor.listen(0, '127.0.0.1', ok));
  let salida = '';
  const estado = await new Promise((ok, mal) => {
    const hijo = spawn('bash', [SCRIPT, '/api/interno/prueba'], {
      env: {
        PATH: process.env.PATH,
        CRON_SECRET: 'secreto-falso',
        BACKEND_URL: `http://127.0.0.1:${servidor.address().port}`,
        ESPERA_BASE: '0',
        NO_PROXY: '127.0.0.1'
      }
    });
    hijo.stdout.on('data', d => { salida += d; });
    hijo.stderr.on('data', d => { salida += d; });
    hijo.on('error', mal);
    hijo.on('close', ok);
  });
  servidor.close();
  return { estado, llamadas, salida };
}

module.exports = async function run() {
  const { results, check } = suite('AvisosReintento', 'wtreintento');
  if (process.platform === 'win32') {
    console.log('  (el script es de bash para el runner de Linux: se omite en Windows)');
    return results;
  }

  let r = await correr([{ codigo: 429 }, { codigo: 503 }, { codigo: 200 }]);
  check('429 y 503 se reintentan hasta el 200', r.estado === 0 && r.llamadas === 3, r.salida);

  r = await correr([{ codigo: 429 }]);
  check('tras 3 intentos con 429 falla', r.estado === 1 && r.llamadas === 3, r.salida);

  r = await correr([{ codigo: 429, cabeceras: { 'Retry-After': '1' } }, { codigo: 200 }]);
  check('respeta Retry-After en segundos', r.estado === 0 && r.salida.includes('Reintento en 1s'), r.salida);

  r = await correr([{ codigo: 429, cabeceras: { 'Retry-After': '3600' } }]);
  check('un Retry-After demasiado largo no se reintenta antes de tiempo', r.estado === 1 && r.llamadas === 1, r.salida);

  r = await correr([{ codigo: 401 }]);
  check('un 401 no se reintenta', r.estado === 1 && r.llamadas === 1, r.salida);

  check('el secreto no aparece en la salida', !r.salida.includes('secreto-falso'), r.salida);

  return results;
};
