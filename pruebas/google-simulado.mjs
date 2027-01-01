// Imita, dentro de lo que usa Orbe, los servicios de Google Apps Script y el
// informe de movimientos de Mercado Pago tal como los describe su documentación.
// Sirve para probar la app en una computadora, sin cuentas ni claves reales.
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import vm from 'node:vm';

const CODIGO = new URL('../src/Codigo.gs', import.meta.url);

export const CLAVE = 'APP_USR-1234567890123456-122726-0123456789abcdef0123456789abcdef-55555555';

class Rango {
  constructor(hoja, fila, col, filas = 1, cols = 1) { Object.assign(this, { hoja, fila, col, filas, cols }); }
  revisar(valores) {
    if (valores.length !== this.filas || valores.some(v => v.length !== this.cols)) throw new Error('El tamaño de los datos no coincide con el del rango');
    if (this.fila + this.filas - 1 > this.hoja.max) throw new Error('El rango se sale de la hoja');
  }
  setNumberFormats(f) {
    this.revisar(f);
    f.forEach((r, i) => r.forEach((x, j) => { this.hoja.formatos[`${this.fila + i},${this.col + j}`] = x; }));
    return this;
  }
  setValues(v) {
    this.revisar(v);
    v.forEach((r, i) => r.forEach((x, j) => {
      const fila = this.hoja.celdas[this.fila - 1 + i] ??= [];
      const comoTexto = this.hoja.formatos[`${this.fila + i},${this.col + j}`] === '@';
      if (typeof x === 'string' && x.startsWith('=')) throw new Error('Se guardó una fórmula: ' + x);
      // Igual que la planilla real: sin formato de texto, un número escrito como texto se convierte.
      fila[this.col - 1 + j] = !comoTexto && typeof x === 'string' && /^-?\d+(\.\d+)?$/.test(x) ? Number(x) : x;
    }));
    return this;
  }
  getValues() {
    return Array.from({ length: this.filas }, (_, i) =>
      Array.from({ length: this.cols }, (_, j) => this.hoja.celdas[this.fila - 1 + i]?.[this.col - 1 + j] ?? ''));
  }
}

class Hoja {
  constructor() { this.celdas = []; this.formatos = {}; this.max = 1000; }
  getRange(...a) { return new Rango(this, ...a); }
  getLastRow() { return this.celdas.length; }
  getMaxRows() { return this.max; }
  insertRowsAfter(_, n) { this.max += n; }
  deleteRow(n) { this.deleteRows(n, 1); }
  deleteRows(n, cuantas) { this.celdas.splice(n - 1, cuantas); this.max -= cuantas; }
  setFrozenRows() {}
}

class Libro {
  constructor() { this.id = 'planilla-' + randomUUID(); this.hojas = {}; }
  getId() { return this.id; }
  getSheetByName(n) { return this.hojas[n] || null; }
  insertSheet(n) { return (this.hojas[n] = new Hoja()); }
}

const respuesta = (codigo, cuerpo) => ({
  getResponseCode: () => codigo,
  getContentText: () => (typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo)),
});

const NOMBRES_EN_CASTELLANO = {
  DATE: 'FECHA DE LIBERACIÓN', SOURCE_ID: 'ID DE OPERACIÓN EN MERCADO PAGO', RECORD_TYPE: 'TIPO DE REGISTRO',
  DESCRIPTION: 'DESCRIPCIÓN', NET_CREDIT_AMOUNT: 'MONTO NETO ACREDITADO', NET_DEBIT_AMOUNT: 'MONTO NETO DEBITADO',
};

/** Un Mercado Pago de mentira. `movimientos`: { ms, id, tipo, monto, pagador?, pago? } */
export class MercadoPago {
  constructor({ movimientos = [], saldoInicial = 0, demora = 1, traducido = false, separador = ';' } = {}) {
    Object.assign(this, { movimientos, saldoInicial, demora, traducido, separador });
    this.config = null; this.tareas = []; this.pedidos = []; this.fallar = () => null; this.columnasInvalidas = [];
  }
  atender(url, o = {}) {
    const camino = url.replace('https://api.mercadopago.com', '');
    const metodo = (o.method || 'get').toLowerCase();
    const cuerpo = o.payload ? JSON.parse(o.payload) : null;
    this.pedidos.push({ metodo, camino, cuerpo });
    const forzada = this.fallar(metodo, camino, cuerpo);
    if (forzada) return respuesta(...forzada);
    if (o.headers?.Authorization !== 'Bearer ' + CLAVE) return respuesta(401, { message: 'Invalid token' });

    if (camino === '/users/me') return respuesta(200, { id: 55555555, nickname: 'ORBE.DEMO', tags: ['normal'], identification: { type: 'DNI', number: this.documento } });
    const base = '/v1/account/release_report';
    if (camino === base + '/config') {
      if (metodo === 'get') return this.config ? respuesta(200, this.config) : respuesta(404, { error: 'not_found' });
      if (cuerpo.columns.some(c => this.columnasInvalidas.includes(c.key))) return respuesta(400, { message: 'Invalid columns' });
      if (metodo === 'post' && this.config) return respuesta(409, { message: 'The record already exists.' });
      this.config = cuerpo;
      return respuesta(metodo === 'post' ? 201 : 200, cuerpo);
    }
    if (camino === base && metodo === 'post') {
      if (!this.config) return respuesta(404, { error: 'config_not_found' });
      if (this.maximoALaVez && this.tareas.filter(t => t.status === 'pending').length >= this.maximoALaVez) return respuesta(429, { message: 'Too many reports' });
      const t = { id: 1000 + this.tareas.length, begin_date: cuerpo.begin_date, end_date: cuerpo.end_date, status: 'pending', consultas: 0, file_name: null };
      this.tareas.push(t);
      return respuesta(202, t);
    }
    let m = camino.match(/\/task\/(\d+)$/);
    if (m) {
      const t = this.tareas.find(x => x.id === Number(m[1]));
      if (!t) return respuesta(404, { error: 'task_not_found_for_user' });
      if (++t.consultas >= this.demora) { t.status = 'processed'; t.file_name = `orbe-${t.id}.csv`; }
      return respuesta(200, t);
    }
    if (camino.startsWith(base + '/search?')) {
      const q = new URLSearchParams(camino.split('?')[1]);
      const results = this.tareas.filter(t => t.file_name && t.begin_date === q.get('begin_date') && t.end_date === q.get('end_date'));
      return respuesta(200, { paging: {}, results: results.map(t => ({ ...t, status: 'enabled', begin_date: t.begin_date.replace('Z', '.000Z') })) });
    }
    m = camino.match(/release_report\/orbe-(\d+)\.csv$/);
    if (m) return respuesta(200, this.archivo(this.tareas.find(x => x.id === Number(m[1]))));
    m = camino.match(/^\/v1\/payments\/(\d+)$/);
    if (m) {
      const mov = this.movimientos.find(x => String(x.id) === m[1]);
      return mov?.pago ? respuesta(200, mov.pago) : respuesta(404, { message: 'Payment not found' });
    }
    return respuesta(404, {});
  }
  archivo(t) {
    const desde = Date.parse(t.begin_date), hasta = Date.parse(t.end_date);
    const orden = [...this.movimientos].sort((a, b) => a.ms - b.ms);
    let saldo = this.saldoInicial;
    orden.filter(x => x.ms < desde).forEach(x => { saldo += x.monto; });
    const fecha = ms => new Date(ms - 3 * 36e5).toISOString().slice(0, 19) + '.000-03:00';
    const plata = n => n.toFixed(2);
    const filas = [{ DATE: fecha(desde), RECORD_TYPE: 'initial_available_balance', NET_CREDIT_AMOUNT: plata(saldo), NET_DEBIT_AMOUNT: '0.00' }];
    orden.filter(x => x.ms >= desde && x.ms <= hasta).forEach(x => {
      saldo += x.monto;
      filas.push({
        DATE: fecha(x.ms), SOURCE_ID: x.id, RECORD_TYPE: 'release', DESCRIPTION: x.tipo, CURRENCY: 'ARS',
        NET_CREDIT_AMOUNT: plata(Math.max(0, x.monto)), NET_DEBIT_AMOUNT: plata(Math.max(0, -x.monto)),
        PAYER_NAME: x.pagador, BALANCE_AMOUNT: plata(saldo), PAYOUT_BANK_ACCOUNT_NUMBER: x.destino,
      });
      if (x.tipo === 'payout') filas.push({ DATE: fecha(x.ms), RECORD_TYPE: 'available_balance', DESCRIPTION: 'pos_payout_' + x.id, NET_CREDIT_AMOUNT: plata(saldo), NET_DEBIT_AMOUNT: '0.00' });
    });
    filas.push({ DATE: '', RECORD_TYPE: 'total', NET_CREDIT_AMOUNT: plata(saldo), NET_DEBIT_AMOUNT: '0.00' });
    const campos = this.config.columns.map(c => c.key);
    const celda = v => (/[;,"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
    const titulos = campos.map(c => (this.traducido ? NOMBRES_EN_CASTELLANO[c] || 'COLUMNA ' + c.length : c));
    return [titulos, ...filas.map(f => campos.map(c => celda(String(f[c] ?? ''))))].map(f => f.join(this.separador)).join('\r\n') + '\r\n';
  }
}

/** Un Gmail de mentira. `mails`: { ms, de, asunto, html } */
export class Correo {
  constructor(mails = []) { this.mails = mails; this.abiertos = []; this.fallar = () => null; this.porPagina = 2; }
  servicio() {
    const revisar = () => { const e = this.fallar(); if (e) throw new Error(e); };
    return { Users: { Messages: {
      list: (quien, { q, pageToken }) => {
        revisar();
        const de = q.match(/from:(\S+)/)[1], desde = Number(q.match(/after:(\d+)/)[1]) * 1000;
        const frases = [...q.matchAll(/subject:"([^"]+)"/g)].map(m => m[1]);
        const hallados = this.mails.map((m, i) => ({ ...m, id: 'm' + i }))
          .filter(m => m.de.includes(de) && m.ms >= desde && frases.some(f => m.asunto.toLowerCase().includes(f))).reverse();
        const n = Number(pageToken || 0);
        return { messages: hallados.length ? hallados.slice(n, n + this.porPagina).map(m => ({ id: m.id })) : undefined,
          nextPageToken: n + this.porPagina < hallados.length ? String(n + this.porPagina) : undefined };
      },
      get: (quien, id) => {
        revisar();
        const m = this.mails[Number(id.slice(1))], bytes = [...Buffer.from(m.html, 'utf8')].map(b => (b > 127 ? b - 256 : b));
        this.abiertos.push(m.asunto);
        return { id, internalDate: String(m.ms), payload: {
          mimeType: 'multipart/mixed', headers: [{ name: 'From', value: m.de }, { name: 'Subject', value: m.asunto }], body: { size: 0 },
          parts: [{ mimeType: 'multipart/related', body: { size: 0 }, parts: [{ mimeType: 'text/html', body: { data: m.enBase64 ? Buffer.from(m.html).toString('base64url') : bytes } }, { mimeType: 'image/png', body: { attachmentId: 'x' } }] }],
        } };
      },
    } } };
  }
}

/** Carga Codigo.gs con los servicios simulados. `reloj.ahora` es la hora que ve la app. */
export function crearApp(mp, reloj = { ahora: Date.now() }, correo = null) {
  const propiedades = {}, libros = {}, disparadores = [];
  const candado = { tryLock: () => true, releaseLock() {} };
  class Fecha extends Date {
    constructor(...a) { if (a.length) super(...a); else super(reloj.ahora); }
    static now() { return reloj.ahora; }
  }
  const mundo = {
    console: { error: m => mundo.errores.push(m), log() {} }, errores: [], Date: Fecha,
    PropertiesService: { getUserProperties: () => ({
      getProperty: k => propiedades[k] ?? null,
      setProperty: (k, v) => { if (v.length > 9000) throw new Error('Propiedad demasiado grande'); propiedades[k] = v; },
      deleteProperty: k => { delete propiedades[k]; },
    }) },
    LockService: { getScriptLock: () => candado },
    SpreadsheetApp: {
      create: () => { const l = new Libro(); libros[l.id] = l; return l; },
      openById: id => { if (!libros[id]) throw new Error('No existe'); return libros[id]; },
    },
    UrlFetchApp: { fetch: (u, o) => mp.atender(u, o), fetchAll: l => l.map(p => mp.atender(p.url, p)) },
    ScriptApp: {
      getProjectTriggers: () => [...disparadores],
      deleteTrigger: t => disparadores.splice(disparadores.indexOf(t), 1),
      newTrigger: f => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => disparadores.push({ getHandlerFunction: () => f }) }) }) }),
    },
    Utilities: {
      getUuid: randomUUID, sleep: ms => { reloj.ahora += ms; },
      base64DecodeWebSafe: t => [...Buffer.from(t, 'base64url')],
      newBlob: bytes => ({ getDataAsString: () => Buffer.from(bytes).toString('utf8') }),
    },
  };
  if (correo) mundo.Gmail = correo.servicio();
  vm.createContext(mundo);
  vm.runInContext(readFileSync(CODIGO, 'utf8'), mundo);
  const llamar = (f, a) => JSON.parse(mundo[f](a === undefined ? undefined : structuredClone(a)));
  return { mundo, llamar, propiedades, libros, disparadores, reloj };
}

/** Repite apiAvanzar como lo hace la página, hasta que no queda nada pendiente. */
export function terminar(app, limite = 200) {
  for (let i = 0; i < limite; i++) {
    const r = app.llamar('apiAvanzar');
    if (!r.datos.trabajando || r.datos.error) return r.datos;
  }
  throw new Error('No terminó de actualizar');
}
