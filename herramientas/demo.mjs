// Abre la app en esta computadora con datos inventados: node herramientas/demo.mjs
// Con --vacia arranca sin conectar, como la primera vez.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { CLAVE, MercadoPago, crearApp, terminar } from '../pruebas/google-simulado.mjs';

const PAGINA = new URL('../src/Index.html', import.meta.url);
const HORA = 36e5;

/** Un año de movimientos inventados, siempre los mismos para una misma fecha. */
export function movimientosDeEjemplo(ahora) {
  let semilla = 7;
  const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
  const entre = (a, b) => Math.round((a + azar() * (b - a)) * 100) / 100;
  const lista = [];
  let id = 131000000000;
  const pago = (ms, monto, nombre, operacion = 'regular_payment') =>
    lista.push({ ms, id: ++id, tipo: 'payment', monto, pagador: monto > 0 ? nombre : undefined, pago: { description: monto > 0 ? 'Varios' : nombre, operation_type: operacion } });
  const comercios = [
    ['Supermercado Coto', 9000, 62000, 6], ['Carnicería Don Julio', 8000, 26000, 3], ['PedidosYa', 9000, 24000, 6],
    ['Uber', 3500, 11000, 7], ['Carga SUBE', 5000, 10000, 3], ['Farmacity', 6000, 32000, 2], ['Kiosco 25 de Mayo', 1500, 7000, 7],
    ['Mercado Libre', 15000, 95000, 2], ['Café Martínez', 4000, 12000, 4],
  ];
  const local = new Date(ahora - 3 * HORA);
  for (let n = 11; n >= 0; n--) {
    const mes = Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - n, 1) + 3 * HORA;
    const dia = (d, h = entre(9, 22)) => mes + (d - 1) * 24 * HORA + Math.floor(h * 3600) * 1000;
    const suba = 1 + (11 - n) * 0.02;
    pago(dia(3, 10), entre(980000, 1020000) * suba, 'Estudio Rivera SRL', 'money_transfer');
    if (azar() > 0.4) pago(dia(17), entre(60000, 180000), 'Martina López', 'money_transfer');
    comercios.forEach(([nombre, a, b, veces]) => {
      for (let i = 0; i < veces; i++) pago(dia(Math.ceil(entre(0.01, 28))), -entre(a, b) * suba, nombre);
    });
    pago(dia(5), -11999, 'Spotify', 'recurring_payment');
    pago(dia(8), -entre(28000, 52000), 'Edenor');
    pago(dia(10), -entre(22000, 30000), 'Personal Flow');
    lista.push({ ms: dia(6), id: ++id, tipo: 'payout', monto: -(n === 4 ? 520000 : 240000), destino: '0000003100099887766554' });
    if (n % 3 === 0) {
      pago(dia(9, 11), -300000, 'Varios', 'money_transfer');
      pago(dia(19, 11), 120000, 'Tomás Vega', 'money_transfer');
      pago(dia(12, 22), -96000, 'Parrilla El Ombú');
      pago(dia(12, 22.1), 32000, 'Julia Sosa', 'money_transfer');
      pago(dia(12, 23), 32000, 'Tomás Vega', 'money_transfer');
      pago(dia(20, 9), -400000, '', 'partition_transfer');
      if (n) pago(dia(26, 9), 400000, '', 'partition_transfer');
    }
    for (let d = 2; d < 28; d += 5) lista.push({ ms: dia(d, 3), id: ++id, tipo: 'asset_management_gain', monto: entre(300, 1900) });
  }
  return lista.filter(m => m.ms <= ahora).map(m => ({ ...m, monto: Math.round(m.monto * 100) / 100 }));
}

export function levantar({ puerto = 0, vacia = false, ahora = Date.now(), movimientos } = {}) {
  const mp = new MercadoPago({ movimientos: movimientos || movimientosDeEjemplo(ahora), saldoInicial: 150000, demora: vacia ? 2 : 1 });
  const app = crearApp(mp, { ahora });
  if (!vacia) { app.llamar('apiGuardarClave', CLAVE); terminar(app); }
  const puente = `<script>
    (function () {
      var hace = ${ahora} - Date.now(), real = Date.now; Date.now = function () { return real() + hace; };
      function cadena(bien, mal) {
        return new Proxy({}, { get: function (_, f) {
          if (f === 'withSuccessHandler') return function (g) { return cadena(g, mal); };
          if (f === 'withFailureHandler') return function (g) { return cadena(bien, g); };
          return function (a) { fetch('/llamar', { method: 'POST', body: JSON.stringify([f, a]) }).then(function (r) { if (!r.ok) throw r; return r.text(); }).then(bien, mal); };
        } });
      }
      window.google = { script: { run: cadena() } };
    })();
  </script>`;
  const servidor = createServer(async (pedido, r) => {
    if (pedido.url === '/llamar') {
      let texto = '';
      for await (const t of pedido) texto += t;
      const [funcion, argumento] = JSON.parse(texto);
      if (!/^api[A-Z]\w*$/.test(funcion)) { r.writeHead(400).end(); return; }
      r.end(app.mundo[funcion](argumento));
      return;
    }
    if (pedido.url !== '/') { r.writeHead(404).end(); return; }
    // Las etiquetas "meta" las agrega doGet en la versión real.
    const meta = '<meta name="viewport" content="width=device-width, initial-scale=1">';
    r.setHeader('content-type', 'text/html; charset=utf-8');
    r.end(readFileSync(PAGINA, 'utf8').replace('<head>', () => '<head>' + meta + puente));
  });
  return new Promise(listo => servidor.listen(puerto, '127.0.0.1', () => listo({ servidor, app, mp, url: `http://127.0.0.1:${servidor.address().port}/` })));
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const { url } = await levantar({ puerto: 8080, vacia: process.argv.includes('--vacia') });
  console.log('Abrí ' + url + (process.argv.includes('--vacia') ? '\nClave de prueba: ' + CLAVE : ''));
}
