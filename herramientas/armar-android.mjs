// Arma la aplicación de Android: listo/Orbe.apk, y los archivos con los que se
// actualizan las ya instaladas (listo/celular.json, celular.firma y celular/).
//
//   node herramientas/armar-android.mjs <carpeta de llaves> <carpeta de herramientas>
//
// Las llaves no van en el repositorio. La carpeta tiene orbe.p12, orbe.clave (su
// contraseña) y novedades.pem. Herramientas: android-all.jar (de Robolectric, en Maven
// Central), r8.jar, y en el sistema aapt2, zipalign, apksigner, javac y openssl.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const leer = n => readFileSync(join(RAIZ, n), 'utf8');

/** La página y el motor, como los abre el teléfono. */
export function paginas() {
  const codigo = leer('src/Codigo.gs');
  const version = codigo.match(/^const VERSION = '(\d+)';/m)[1];
  const puente = leer('android/web/puente.js').replace('@VERSION@', version);
  return {
    version: Number(version),
    'index.html': leer('src/Index.html').replace('<head>', () =>
      '<head>\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<script>\n' + puente + '</script>'),
    'motor.js': leer('android/web/motor.js') + '\n' + codigo,
  };
}

function armar(llaves, herramientas) {
  const obra = mkdtempSync(join(tmpdir(), 'orbe-'));
  const correr = (que, ...args) => execFileSync(que, args, { cwd: obra, stdio: ['ignore', 'pipe', 'inherit'] });
  const listo = join(RAIZ, 'listo'), android = join(herramientas, 'android-all.jar');
  const p = paginas();
  const aplicacion = Number(leer('android/java/ar/orbe/app/Novedades.java').match(/APLICACION = (\d+);/)[1]);

  // Lo que baja una aplicación ya instalada, con su firma.
  mkdirSync(join(listo, 'celular'), { recursive: true });
  const archivos = {};
  for (const n of ['index.html', 'motor.js']) {
    writeFileSync(join(listo, 'celular', n), p[n]);
    archivos[n] = createHash('sha256').update(p[n]).digest('hex');
  }
  writeFileSync(join(listo, 'celular.json'), JSON.stringify({ version: p.version, aplicacion, archivos }, null, 2) + '\n');
  correr('openssl', 'dgst', '-sha256', '-sign', join(llaves, 'novedades.pem'), '-out', join(listo, 'celular.firma'), join(listo, 'celular.json'));

  // Lo mismo va adentro de la aplicación.
  const incluidos = join(obra, 'assets');
  mkdirSync(incluidos);
  for (const n of ['index.html', 'motor.js']) writeFileSync(join(incluidos, n), p[n]);
  cpSync(join(listo, 'celular.json'), join(incluidos, 'celular.json'));
  correr('openssl', 'pkey', '-in', join(llaves, 'novedades.pem'), '-pubout', '-outform', 'DER', '-out', join(incluidos, 'llave.der'));

  correr('aapt2', 'compile', '--dir', join(RAIZ, 'android/res'), '-o', 'res.zip');
  correr('aapt2', 'link', '-I', android, '--manifest', join(RAIZ, 'android/AndroidManifest.xml'), '--java', 'gen', '-A', incluidos, '-o', 'base.apk',
    '--min-sdk-version', '26', '--target-sdk-version', '34', '--version-code', String(p.version), '--version-name', String(p.version), 'res.zip');
  const java = join(RAIZ, 'android/java/ar/orbe/app');
  correr('javac', '-nowarn', '-Xlint:-options', '--release', '8', '-encoding', 'UTF-8', '-classpath', android, '-d', 'clases',
    'gen/ar/orbe/app/R.java', ...readdirSync(java).map(f => join(java, f)));
  const clases = readdirSync(join(obra, 'clases/ar/orbe/app')).map(f => join('clases/ar/orbe/app', f));
  correr('java', '-cp', join(herramientas, 'r8.jar'), 'com.android.tools.r8.D8', '--release', '--min-api', '26', '--lib', android, '--lib', dirname(dirname(realpathSync(correr('which', 'javac').toString().trim()))), '--output', '.', ...clases);
  correr('zip', '-q', '-X', 'base.apk', 'classes.dex');
  correr('zipalign', '-f', '-p', '4', 'base.apk', 'alineada.apk');
  correr('apksigner', 'sign', '--ks', join(llaves, 'orbe.p12'), '--ks-type', 'PKCS12', '--ks-pass', 'file:' + join(llaves, 'orbe.clave'),
    '--v4-signing-enabled', 'false', '--out', join(listo, 'Orbe.apk'), 'alineada.apk');
  correr('apksigner', 'verify', '--min-sdk-version', '26', join(listo, 'Orbe.apk'));
  rmSync(obra, { recursive: true });
  console.log('Listo: listo/Orbe.apk, versión ' + p.version);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.length < 4) throw new Error('Faltan la carpeta de llaves y la de herramientas');
  armar(process.argv[2], process.argv[3]);
}
