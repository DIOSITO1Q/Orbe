// Prueba la aplicación de Android en una computadora: el servidor interno, el motor, la
// página y las actualizaciones. Necesita javac, openssl, Playwright y el org.json de Maven:
//
//   JSON_JAR=<json.jar> NODE_PATH=$(npm root -g) node --test pruebas/android/*.test.mjs
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { paginas } from '../../herramientas/armar-android.mjs';
import { movimientosDeEjemplo } from '../../herramientas/demo.mjs';
import { CLAVE, MercadoPago } from '../google-simulado.mjs';

const { chromium } = createRequire(join(process.env.NODE_PATH || '/', 'x'))('playwright');
const AQUI = fileURLToPath(new URL('.', import.meta.url)), JAVA = join(AQUI, '../../android/java/ar/orbe/app');
const obra = mkdtempSync(join(tmpdir(), 'orbe-prueba-')), clases = join(obra, 'clases'), incluidos = join(obra, 'incluidos'), github = join(obra, 'github');
const camino = [clases, process.env.JSON_JAR].join(':');
const mp = new MercadoPago({ movimientos: movimientosDeEjemplo(Date.now()), saldoInicial: 150000 });
mp.documento = '30111222';
const procesos = [];
let navegador, afuera, sinRed = false;

function ficha(carpeta, version, otros = {}) {
  const p = { ...paginas(), ...otros };
  p['index.html'] = p['index.html'].replace(/version: '\d+'/, `version: '${version}'`);
  mkdirSync(join(carpeta, 'celular'), { recursive: true });
  const archivos = {};
  for (const n of ['index.html', 'motor.js']) {
    writeFileSync(join(carpeta, carpeta === github ? 'celular/' + n : n), p[n]);
    archivos[n] = createHash('sha256').update(p[n]).digest('hex');
  }
  writeFileSync(join(carpeta, 'celular.json'), JSON.stringify({ version, aplicacion: otros.aplicacion || 1, archivos }));
  execFileSync('openssl', ['dgst', '-sha256', '-sign', join(obra, otros.llave || 'llave.pem'), '-out', join(carpeta, 'celular.firma'), join(carpeta, 'celular.json')]);
}

async function encender(datos) {
  mkdirSync(datos, { recursive: true });
  const proceso = spawn('java', ['-cp', camino, 'ar.orbe.app.Escritorio', datos, incluidos, `http://127.0.0.1:${afuera.address().port}`], { stdio: ['pipe', 'pipe', 'inherit'] });
  procesos.push(proceso);
  const dichos = [];
  const url = await new Promise(bien => proceso.stdout.on('data', d => { dichos.push(...String(d).trim().split('\n')); bien(dichos[0]); }));
  return { url, dichos, apagar: () => new Promise(bien => { proceso.on('exit', bien); proceso.stdin.write('\n'); }) };
}
async function abrir(url) {
  const pagina = await navegador.newPage({ viewport: { width: 412, height: 900 }, locale: 'es-AR' });
  pagina.fallas = [];
  pagina.on('pageerror', e => pagina.fallas.push(String(e)));
  pagina.on('console', m => m.type() === 'error' && pagina.fallas.push(m.text()));
  await pagina.goto(url);
  await pagina.locator('main section').first().waitFor();
  return pagina;
}
const pedir = (url, cabeceras = {}, metodo = 'GET', cuerpo) => new Promise((bien, mal) => {
  const r = request(url, { method: metodo, headers: cabeceras }, x => { let t = ''; x.on('data', d => { t += d; }).on('end', () => bien({ codigo: x.statusCode, texto: t })); });
  r.on('error', mal);
  r.end(cuerpo);
});

before(async () => {
  mkdirSync(clases); mkdirSync(incluidos); mkdirSync(github);
  for (const n of ['llave.pem', 'otra.pem']) execFileSync('openssl', ['genpkey', '-algorithm', 'RSA', '-pkeyopt', 'rsa_keygen_bits:2048', '-out', join(obra, n)], { stdio: 'ignore' });
  execFileSync('openssl', ['pkey', '-in', join(obra, 'llave.pem'), '-pubout', '-outform', 'DER', '-out', join(incluidos, 'llave.der')]);
  const fuentes = readdirSync(JAVA).filter(f => !/^(Actividad|AlmacenTelefono)\./.test(f)).map(f => join(JAVA, f));
  execFileSync('javac', ['-encoding', 'UTF-8', '-cp', process.env.JSON_JAR, '-d', clases, join(AQUI, 'Escritorio.java'), ...fuentes], { stdio: ['ignore', 'ignore', 'pipe'] });
  ficha(incluidos, 50);
  afuera = createServer(async (p, r) => {
    let cuerpo = '';
    for await (const t of p) cuerpo += t;
    if (sinRed) { r.destroy(); return; }
    const [, casa, resto] = p.url.match(/^\/([^/]+)(\/.*)$/);
    if (casa === 'github.prueba') {
      const archivo = join(github, resto.replace('/listo/', ''));
      r.writeHead(existsSync(archivo) ? 200 : 404).end(existsSync(archivo) ? readFileSync(archivo) : '');
      return;
    }
    const x = mp.atender('https://' + casa + resto, { method: p.method, headers: { Authorization: p.headers.authorization }, payload: cuerpo || undefined });
    r.writeHead(x.getResponseCode()).end(x.getContentText());
  });
  await new Promise(bien => afuera.listen(0, '127.0.0.1', bien));
  navegador = await chromium.launch();
});
after(async () => { procesos.forEach(x => x.kill()); await navegador?.close(); afuera?.close(); rmSync(obra, { recursive: true, force: true }); });

test('se conecta, trae los movimientos y los conserva al volver a abrir', { timeout: 120000 }, async () => {
  const datos = join(obra, 'uno');
  let app = await encender(datos), p = await abrir(app.url);
  await p.getByRole('button', { name: 'Conectar', exact: true }).click();
  await p.locator('input[name=clave]').fill(CLAVE);
  await p.getByRole('button', { name: 'Guardar y conectar' }).click();
  await p.locator('.orbita').waitFor();
  await p.waitForFunction(() => /Al día|Hace/.test(document.getElementById('estado').textContent), null, { timeout: 90000 });
  const resumen = await p.locator('main').innerText();
  assert.match(resumen, /\$/);
  assert.equal(readFileSync(join(datos, 'clave'), 'utf8'), CLAVE);
  assert.equal(readFileSync(join(datos, 'datos'), 'utf8').includes('APP_USR'), false, 'la clave no va con los datos');
  assert.deepEqual(p.fallas.filter(f => !/status of (404|500)/.test(f)), []);
  await p.close(); await app.apagar();

  sinRed = true;
  app = await encender(datos); p = await abrir(app.url);
  await p.locator('.orbita').waitFor();
  assert.equal((await p.locator('.orbita').innerText()).replace(/\s+/g, ' ').length > 3, true, 'sin internet muestra lo guardado');
  sinRed = false;
  await p.locator('nav [data-ir=ajustes]').click();
  const ajustes = await p.locator('main').innerText();
  assert.match(ajustes, /guardados en este teléfono/);
  assert.doesNotMatch(ajustes, /planilla|navegador|BBVA/);
  await p.getByRole('button', { name: 'Guardar una copia' }).click();
  await p.waitForTimeout(300);
  assert.ok(app.dichos.includes('copia'));
  assert.equal(await p.evaluate(() => [orbeAtras(), orbeAtras()].join()), 'true,false');
  await p.close(); await app.apagar();
});

test('una copia trae lo corregido sin repetir ni borrar', { timeout: 60000 }, async () => {
  const datos = join(obra, 'dos'), copia = JSON.parse(readFileSync(join(obra, 'uno/datos'), 'utf8'));
  const filas = copia.hojas.Movimientos, c = n => filas[0].indexOf(n);
  const gasto = filas.find(f => f[c('monto')] < -5000 && f[c('operacion')] === 'regular_payment');
  // La copia puede venir de una versión anterior, sin la última columna.
  const vieja = { formato: 1, propiedades: {}, hojas: { Movimientos: filas.map(f => f.slice(0, 13)), Reglas: [['nombre', 'categoria', 'sentido'], ['kiosco de prueba', 'Comida', '']] } };
  vieja.hojas.Movimientos[filas.indexOf(gasto)][c('categoria')] = 'Educación';
  vieja.hojas.Movimientos[filas.indexOf(gasto)][c('nota')] = 'corregido';
  mkdirSync(datos); writeFileSync(join(datos, 'datos'), JSON.stringify(copia));
  const app = await encender(datos), p = await abrir(app.url);
  await p.locator('nav [data-ir=ajustes]').click();
  const elegir = async contenido => {
    const [selector] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'Traer una copia' }).click()]);
    await selector.setFiles({ name: 'copia.json', mimeType: 'application/json', buffer: Buffer.from(contenido) });
  };
  await elegir('{"otra":"cosa"}');
  await p.getByText('Ese archivo no es una copia de Orbe.').waitFor();
  await elegir(JSON.stringify(vieja));
  await p.getByText('Listo: 1 corregidos.').waitFor();
  await elegir(JSON.stringify(vieja));
  await p.getByText('Ya tenías todo lo de esa copia.').waitFor();
  const queda = JSON.parse(readFileSync(join(datos, 'datos'), 'utf8')).hojas;
  assert.equal(queda.Movimientos.length, filas.length);
  assert.deepEqual(queda.Movimientos.find(f => f[0] === gasto[0]).slice(c('categoria'), c('nota') + 1), ['Educación', 'corregido']);
  assert.equal(queda.Reglas.filter(r => r[0] === 'kiosco de prueba').length, 1);
  await p.close(); await app.apagar();

  // Un guardado dañado se recupera del anterior.
  writeFileSync(join(datos, 'datos'), '{"formato":1,"propie');
  const otra = await encender(datos), q = await abrir(otra.url);
  await q.locator('.orbita').waitFor();
  await q.close(); await otra.apagar();
});

test('se actualiza solo con versiones firmadas, y vuelve atrás si una no abre', { timeout: 90000 }, async () => {
  const datos = join(obra, 'tres');
  const version = async p => { await p.locator('nav [data-ir=ajustes]').click(); return (await p.getByRole('heading', { name: /^Versión/ }).innerText()); };
  ficha(github, 51, { llave: 'otra.pem' });
  let app = await encender(datos), p = await abrir(app.url);
  assert.equal(await version(p), 'Versión 50');
  await p.getByRole('button', { name: 'Buscar una versión nueva' }).click();
  await p.getByText('No se pudo.').waitFor();
  ficha(github, 51);
  writeFileSync(join(github, 'celular/motor.js'), 'malo()');
  assert.equal((await pedir(app.url + 'aplicacion/actualizar', {}, 'POST')).codigo, 500, 'cambiaron un archivo');
  ficha(github, 51);
  await p.getByRole('button', { name: 'Buscar una versión nueva' }).click();
  await p.getByRole('button', { name: 'Actualizar', exact: true }).click();
  await p.waitForFunction(() => window.ORBE_CELULAR.version === '51');
  await p.locator('main section').first().waitFor();
  assert.equal(await version(p), 'Versión 51');
  ficha(github, 49);
  assert.equal((await pedir(app.url + 'aplicacion/actualizar', {}, 'POST')).codigo, 500, 'no vuelve a una anterior');
  ficha(github, 53, { aplicacion: 2 });
  assert.equal(JSON.parse((await pedir(app.url + 'aplicacion/novedades', {}, 'POST')).texto).reinstalar, true);
  ficha(github, 52, { 'index.html': '<html><body>rota</body></html>' });
  assert.equal((await pedir(app.url + 'aplicacion/actualizar', {}, 'POST')).codigo, 200);
  await p.close(); await app.apagar();
  app = await encender(datos);
  assert.match((await pedir(app.url)).texto, /rota/, 'le da una segunda oportunidad');
  await app.apagar();
  app = await encender(datos); p = await abrir(app.url);
  assert.equal(await version(p), 'Versión 50');
  await p.close(); await app.apagar();
});

test('nadie más puede pedirle nada, y solo habla con Mercado Pago', async () => {
  const app = await encender(join(obra, 'cuatro')), u = new URL(app.url);
  assert.equal((await pedir(u.origin + '/')).codigo, 404);
  assert.equal((await pedir(u.origin + '/' + 'a'.repeat(48) + '/guardado/datos')).codigo, 404);
  assert.equal((await pedir(app.url, { Host: 'otro.ejemplo:' + u.port })).codigo, 404);
  assert.equal((await pedir(app.url + 'guardado/../clave')).codigo, 404);
  for (const url of ['https://otro.ejemplo/', 'https://api.mercadopago.com@otro.ejemplo/', 'https://api.mercadopago.com.otro.ejemplo/']) {
    assert.equal((await pedir(app.url + 'pedir', {}, 'POST', JSON.stringify([{ url, metodo: 'GET', cabeceras: {}, cuerpo: null }]))).codigo, 500, url);
  }
  await app.apagar();
});
