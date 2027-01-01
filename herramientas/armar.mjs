// Junta Codigo.gs e Index.html en un solo archivo para copiar y pegar en
// Google Apps Script.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const leer = n => readFileSync(new URL('../src/' + n, import.meta.url), 'utf8');
const salida = new URL('../listo/', import.meta.url);
mkdirSync(salida, { recursive: true });

const codigo = leer('Codigo.gs');
const pagina = leer('Index.html');
// Un texto por renglón: el editor de Google se traba con renglones de miles de letras.
const renglones = pagina.split('\n').map(r => '  ' + JSON.stringify(r).replace(/<\/(script)/gi, '<\\/$1'));

writeFileSync(new URL('Orbe.gs', salida), codigo.trimEnd()
  + '\n\n/* La página. Se genera con herramientas/armar.mjs: no la edites acá. */\nconst PAGINA_HTML = [\n'
  + renglones.join(',\n') + ',\n].join(\'\\n\');\n');

writeFileSync(new URL('appsscript.json', salida), leer('appsscript.json'));

console.log('Listo: listo/Orbe.gs y listo/appsscript.json');
