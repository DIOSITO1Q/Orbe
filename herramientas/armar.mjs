// Junta Codigo.gs e Index.html en un solo archivo para copiar y pegar en
// Google Apps Script, y arma el proyecto que se puede subir a Google Drive.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const leer = n => readFileSync(new URL('../src/' + n, import.meta.url), 'utf8');
const salida = new URL('../listo/', import.meta.url);
mkdirSync(salida, { recursive: true });

const codigo = leer('Codigo.gs');
const pagina = leer('Index.html');
const comoTexto = JSON.stringify(pagina).replace(/<\/(script)/gi, '<\\/$1').replace(/\u2028|\u2029/g, '');

writeFileSync(new URL('Orbe.gs', salida), codigo.trimEnd()
  + '\n\n/* La página. Se genera con herramientas/armar.mjs: no la edites acá. */\nconst PAGINA_HTML = ' + comoTexto + ';\n');

writeFileSync(new URL('Orbe.json', salida), JSON.stringify({
  files: [
    { name: 'appsscript', type: 'json', source: leer('appsscript.json') },
    { name: 'Codigo', type: 'server_js', source: codigo },
    { name: 'Index', type: 'html', source: pagina },
  ],
}, null, 1) + '\n');
console.log('Listo: listo/Orbe.gs y listo/Orbe.json');
