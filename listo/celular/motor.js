/* El motor de Orbe en el celular. Corre en un "worker", aparte de la pantalla, y le da a
 * Codigo.gs los mismos servicios que usa en Google, guardando todo en el teléfono.
 * Codigo.gs va pegado a continuación de este archivo (herramientas/armar-android.mjs). */
var celular = (function () {
  var datos = { formato: 1, propiedades: {}, hojas: {} };
  var clave = '';
  var tocado = { datos: false, clave: false };

  /* El pedido es sincrónico porque Codigo.gs espera cada respuesta, como en Google. */
  function pedir(metodo, camino, cuerpo) {
    var x = new XMLHttpRequest();
    x.open(metodo, camino, false);
    x.send(cuerpo === undefined ? null : cuerpo);
    return { codigo: x.status, texto: x.responseText };
  }

  function abrir() {
    ['datos', 'datos.anterior'].some(function (nombre) {
      var r = pedir('GET', 'guardado/' + nombre);
      if (r.codigo === 404) return false;
      if (r.codigo !== 200) throw new Error('No pude leer los datos guardados');
      try { datos = revisar(r.texto); return true; } catch (e) { console.error('Guardado dañado: ' + nombre); return false; }
    });
    var c = pedir('GET', 'guardado/clave');
    clave = c.codigo === 200 ? c.texto : '';
  }

  function revisar(texto) {
    var d = JSON.parse(texto);
    if (!d || d.formato !== 1 || typeof d.propiedades !== 'object' || typeof d.hojas !== 'object') throw new Error('No es una copia de Orbe');
    Object.keys(d.hojas).forEach(function (n) { if (!Array.isArray(d.hojas[n]) || !d.hojas[n].every(Array.isArray)) throw new Error('No es una copia de Orbe'); });
    return d;
  }

  function guardar() {
    if (tocado.datos) {
      if (pedir('PUT', 'guardado/datos', JSON.stringify(datos)).codigo !== 200) throw new Error('No pude guardar');
      tocado.datos = false;
    }
    if (tocado.clave) {
      if (pedir(clave ? 'PUT' : 'DELETE', 'guardado/clave', clave || undefined).codigo !== 200) throw new Error('No pude guardar la clave');
      tocado.clave = false;
    }
  }

  function Rango(filas, fila, col, cuantas, columnas) {
    this.getValues = function () {
      var v = [];
      for (var i = 0; i < cuantas; i++) {
        var f = filas[fila - 1 + i] || [], r = [];
        for (var j = 0; j < columnas; j++) r.push(f[col - 1 + j] === undefined ? '' : f[col - 1 + j]);
        v.push(r);
      }
      return v;
    };
    this.setValues = function (v) {
      if (v.length !== cuantas || v.some(function (r) { return r.length !== columnas; })) throw new Error('El tamaño no coincide');
      v.forEach(function (r, i) {
        while (filas.length < fila + i) filas.push([]);
        var f = filas[fila - 1 + i];
        r.forEach(function (x, j) { while (f.length < col - 1 + j) f.push(''); f[col - 1 + j] = x === undefined || x === null ? '' : x; });
      });
      tocado.datos = true;
      return this;
    };
    this.setNumberFormats = function () { return this; };
  }
  function Hoja(filas) {
    this.getRange = function (fila, col, cuantas, columnas) { return new Rango(filas, fila, col, cuantas || 1, columnas || 1); };
    this.getLastRow = function () { return filas.length; };
    this.getMaxRows = function () { return Infinity; };
    this.insertRowsAfter = this.setFrozenRows = function () {};
    this.deleteRows = function (n, cuantas) { filas.splice(n - 1, cuantas); tocado.datos = true; };
    this.deleteRow = function (n) { this.deleteRows(n, 1); };
  }
  var libro = {
    getId: function () { return 'celular'; },
    getSheetByName: function (n) { return datos.hojas[n] ? new Hoja(datos.hojas[n]) : null; },
    insertSheet: function (n) { datos.hojas[n] = []; tocado.datos = true; return new Hoja(datos.hojas[n]); },
  };

  function respuesta(r) {
    if (!r.codigo) throw new Error('Sin conexión');
    return { getResponseCode: function () { return r.codigo; }, getContentText: function () { return r.texto; } };
  }
  function traer(pedidos) {
    var r = pedir('POST', 'pedir', JSON.stringify(pedidos.map(function (p) {
      var cabeceras = Object.assign({}, p.headers);
      if (p.contentType) cabeceras['Content-Type'] = p.contentType;
      return { url: p.url, metodo: (p.method || 'get').toUpperCase(), cabeceras: cabeceras, cuerpo: p.payload || null };
    })));
    if (r.codigo !== 200) throw new Error('Sin conexión');
    return JSON.parse(r.texto).map(respuesta);
  }

  self.PropertiesService = { getUserProperties: function () {
    return {
      getProperty: function (k) { if (k === 'MP_CLAVE') return clave || null; return datos.propiedades[k] === undefined ? null : datos.propiedades[k]; },
      setProperty: function (k, v) { if (k === 'MP_CLAVE') { clave = v; tocado.clave = true; } else { datos.propiedades[k] = String(v); tocado.datos = true; } },
      deleteProperty: function (k) { if (k === 'MP_CLAVE') { clave = ''; tocado.clave = true; } else { delete datos.propiedades[k]; tocado.datos = true; } },
    };
  } };
  self.SpreadsheetApp = { create: function () { return libro; }, openById: function () { return libro; } };
  self.LockService = { getScriptLock: function () { return { tryLock: function () { return true; }, releaseLock: function () {} }; } };
  self.ScriptApp = {
    getProjectTriggers: function () { return []; },
    newTrigger: function () { return { timeBased: function () { return { everyMinutes: function () { return { create: function () {} }; } }; } }; },
  };
  self.UrlFetchApp = {
    fetch: function (url, o) { return traer([Object.assign({ url: url }, o)])[0]; },
    fetchAll: traer,
  };
  self.Utilities = { getUuid: function () { return crypto.randomUUID(); }, sleep: function () {} };

  /**
   * Suma una copia a lo que ya hay. No borra nada: agrega lo que falte, y de lo que está
   * en los dos lados toma la categoría y la nota de la copia.
   */
  self.apiTraerCopia = function (texto) {
    return responder_(function () {
      var copia;
      try { copia = revisar(texto); } catch (e) { throw aviso_('Ese archivo no es una copia de Orbe.'); }
      var filas = copia.hojas.Movimientos || [], titulos = filas[0] || [];
      if (titulos[0] !== 'id') throw aviso_('Ese archivo no es una copia de Orbe.');
      var deLaCopia = filas.slice(1).map(function (f) {
        var m = {};
        COLUMNAS.forEach(function (c) { var v = f[titulos.indexOf(c)]; m[c] = c === 'monto' ? Number(v) || 0 : String(v === undefined ? '' : v); });
        return m;
      }).filter(function (m) { return m.id && /^\d{4}-\d{2}-\d{2}T/.test(m.fecha); });

      var hoja = hoja_('Movimientos', COLUMNAS), fila = {}, cambiados = 0;
      leerMovimientos_().forEach(function (m, i) { fila[m.id] = { n: i + 2, m: m }; });
      deLaCopia.forEach(function (m) {
        var hay = fila[m.id];
        if (!hay || (!m.categoria && !m.nota) || (m.categoria === hay.m.categoria && m.nota === hay.m.nota)) return;
        hoja.getRange(hay.n, COLUMNAS.indexOf('categoria') + 1, 1, 2).setValues([[m.categoria, m.nota]]);
        cambiados++;
      });
      var nuevos = agregarMovimientos_(deLaCopia).nuevos;

      var reglas = hoja_('Reglas', COLUMNAS_REGLAS), estan = {};
      reglas.getRange(1, 1, reglas.getLastRow(), 3).getValues().forEach(function (r) { estan[r[0] + '|' + r[2]] = true; });
      (copia.hojas.Reglas || []).slice(1).forEach(function (r) {
        var regla = [String(r[0] || ''), String(r[1] || ''), String(r[2] || '')];
        if (!regla[0] || estan[regla[0] + '|' + regla[2]]) return;
        reglas.getRange(reglas.getLastRow() + 1, 1, 1, 3).setValues([regla]);
      });
      propiedades_().deleteProperty('VERSION'); // Así se completa lo que le falte a la copia.
      anotar_('Copia: ' + nuevos + ' movimientos agregados y ' + cambiados + ' corregidos');
      return { nuevos: nuevos, cambiados: cambiados };
    });
  };

  var abierto = false;
  self.onmessage = function (m) {
    var texto;
    try {
      if (!abierto) { abrir(); abierto = true; }
      if (!/^api[A-Z]\w*$/.test(m.data.funcion)) throw new Error('No existe ' + m.data.funcion);
      texto = self[m.data.funcion](m.data.argumento);
      guardar();
    } catch (e) {
      console.error(e.stack || String(e));
      texto = JSON.stringify({ ok: false, mensaje: 'No pude guardar en el teléfono. Fijate si te queda espacio y volvé a abrir Orbe.' });
    }
    self.postMessage({ numero: m.data.numero, texto: texto });
  };
  return { revisar: revisar };
})();

/**
 * Orbe: app personal de gastos.
 *
 * Corre en la cuenta de Google de su dueño. Pide a Mercado Pago el informe de
 * movimientos ("release_report"), guarda cada movimiento en una planilla
 * privada y muestra los números en una página pensada para el celular.
 *
 * Las funciones que terminan en "_" son internas. Las que empiezan con "api"
 * son las que llama la página.
 */

const API_MP = 'https://api.mercadopago.com';
const INFORME = '/v1/account/release_report';
const ICONO = 'https://raw.githubusercontent.com/DIOSITO1Q/Orbe/801655daa39287823c9add28ef1aa7f91beb8307/icono.png';
const NOMBRE_PLANILLA = 'Orbe - Mis movimientos';
const MINUTO = 60 * 1000;
const HORA = 60 * MINUTO;
const DIA = 24 * HORA;
// Argentina usa UTC-3 todo el año.
const DESFASE_AR = -3 * HORA;

const MESES_DE_HISTORIA = 12;
const DIAS_DE_REPASO = 5;
const HORAS_ENTRE_ACTUALIZACIONES = 3;
const MAX_INTENTOS = 3;
const LOTE_DETALLES = 20;
const INFORMES_A_LA_VEZ = 4;
const MINUTOS_ENTRE_REVISIONES = 10;
const RENGLONES_DE_REGISTRO = 300;
const VERSION = '9';

// Lo único que Orbe abre de Gmail: los avisos de transferencias de este remitente.
const AVISOS_BBVA = 'avisos@bbva.com.ar';
const MINUTOS_DE_ESPERA_DE_AVISOS = 15;

const COLUMNAS = ['id', 'fecha', 'origen', 'moneda', 'monto', 'tipo', 'ref',
  'detalle', 'contraparte', 'operacion', 'detallado', 'categoria', 'nota', 'persona'];
const COLUMNAS_REGLAS = ['nombre', 'categoria', 'sentido'];
const COLUMNAS_REGISTRO = ['fecha', 'que'];

// Lo mínimo para que las cuentas den bien, y lo que suma información.
const CAMPOS_BASICOS = ['DATE', 'SOURCE_ID', 'RECORD_TYPE', 'DESCRIPTION',
  'NET_CREDIT_AMOUNT', 'NET_DEBIT_AMOUNT'];
const CAMPOS_EXTRA = ['PAYMENT_METHOD', 'PAYER_NAME', 'STORE_NAME', 'BALANCE_AMOUNT',
  'PAYOUT_BANK_ACCOUNT_NUMBER', 'CURRENCY'];

const ENTRE_CUENTAS = 'Entre mis cuentas';
const PRESTAMOS = 'Préstamos a otros';
const ME_DEVOLVIERON = 'Me devolvieron un gasto';
const CATEGORIAS = {
  gasto: ['Supermercado', 'Comida y salidas', 'Transporte', 'Servicios y casa', 'Suscripciones', 'Compras',
    'Salud', 'Educación', 'Juegos y apuestas', 'Transferencias', 'Impuestos y comisiones', 'Cuotas de créditos', 'Otros gastos'],
  ingreso: ['Sueldo', 'Ventas y cobros', 'Transferencias recibidas', 'Rendimientos', 'Otros ingresos'],
  // Estas tres van aparte: plata que vuelve, que prestás o que movés. De un préstamo solo cuenta lo que ganaste.
  devolucion: [ME_DEVOLVIERON],
  prestamo: [PRESTAMOS],
  interno: [ENTRE_CUENTAS],
};

// Una transferencia de 300.000 o 500.000 justos se toma como préstamo; se puede corregir.
const PRESTAMO_MINIMO = 200000;
const PRESTAMO_MULTIPLO = 100000;
// Lo que se suele pagar entre varios y después cada uno devuelve su parte.
const SE_COMPARTE = ['Supermercado', 'Comida y salidas', 'Transporte', 'Compras'];
const COMPRA_MINIMA_PARA_COMPARTIR = 8000;
const PARTE_MAXIMA = 100000;
const EMPRESA = /\b(s\.? ?a\.?( ?s\.?)?|s\.? ?r\.? ?l\.?|ltda?|llc|inc|sucursal|cooperativa|banco)(?![a-z0-9])/;
// Desde este monto, si una transferencia no se puede explicar sola, la app pregunta qué fue.
const PREGUNTAR_DESDE = 100000;
// Lo que mandás a otra cuenta tuya puede volver sin nombre: hasta cuándo lo espero.
const DIAS_PARA_VOLVER = 20;
// Si no se sabe a quién fue, tiene que volver el mismo monto y más cerca en el tiempo.
const DIAS_SIN_SABER_QUIEN = 3;
// Entre amigos, los montos chicos se repiten por casualidad.
const VUELTA_MINIMA = 20000;
// Un depósito sin nombre que se repite tantas veces es un sueldo.
const VECES_DE_SUELDO = 4;

// Palabras que delatan el rubro de un gasto. Se comparan sin acentos, signos ni mayúsculas.
const PALABRAS = [
  ['Suscripciones', /netflix|spotify|youtube|disney|\bhbo\b|\bmax\b|prime ?video|amazon prime|icloud|apple com|google one|google play|playstation|xbox|steam|crunchyroll|paramount|chatgpt|openai|claude|anthropic|canva|microsoft|elevenlabs|\bgoogle\b/],
  ['Transporte', /\buber\b(?! ?(eats|one))|cabify|\bdidi\b(?! ?food)|\bsube\b|\bypf\b|\bshell\b|\baxion\b|\bpuma energy\b|peaje|autopista|estacionamiento|\btaxi\b|remis|aerolineas|flybondi|jetsmart|combustible/],
  ['Supermercado', /supermercado|\bsuper\b|\bcoto\b|carrefour|\bjumbo\b|\bdisco\b|changomas|\bvea\b|dia tienda|tiendas? dia|la anonima|makro|\bmaxiconsumo\b|\balmacen\b|verduleria|carniceria|\bchino\b|autoservicio|despensa|panaderia/],
  ['Comida y salidas', /pedidos ?ya|rappi|uber ?eats|didi ?food|mc ?donald|burger|mostaza|\bkfc\b|starbucks|\bcafe\b|cafeteria|cantina|restaurant|resto\b|take ?away|\bsabores\b|cremolatti|hamburgues|parrilla|pizza|heladeria|helados|persicco|freddo|lucciano|\bgrido\b|\bbar\b|cerveceria|empanada|sushi|\bcine\b|cinemark|hoyts|showcase|ticketek|entrada|teatro/],
  ['Salud', /farmacia|farmacity|\bosde\b|swiss medical|galeno|medife|hospital|clinica|sanatorio|laboratorio|odontolog|dentista|optica|psicolog/],
  ['Educación', /\bedu\b|universidad|facultad|colegio|\bescuela\b|\binstituto\b|\bcursos?\b|udemy|coursera|platzi|coderhouse/],
  ['Juegos y apuestas', /betano|bet365|betsson|betwarrior|\bbplay\b|codere|casino|bingo|loteria|quiniela/],
  ['Servicios y casa', /edenor|edesur|metrogas|naturgy|\baysa\b|telecom|personal flow|\bpersonal\b|movistar|\bclaro\b|\bpack cl\b|telecentro|fibertel|internet|expensas|alquiler|recarga|\bluz\b|\bgas\b|camuzzi|\bepec\b|ferreteria|\beasy\b|sodimac/],
  ['Impuestos y comisiones', /\bafip\b|\barca\b|\barba\b|\bagip\b|impuesto|monotributo|patente|\babl\b|\brentas\b|comision/],
  ['Compras', /mercado ?libre|mercadolibre|\bzara\b|indumentaria|\bropa\b|zapat|fravega|garbarino|musimundo|tiendamia|shein|temu|aliexpress|amazon|libreria|kiosco/],
];

const NOMBRES_OPERACION = {
  partition_transfer: { ingreso: 'Volvió de tu reserva', gasto: 'A tu reserva' },
  money_transfer: { ingreso: 'Transferencia recibida', gasto: 'Transferencia enviada' },
  account_fund: { ingreso: 'Ingreso por transferencia' },
  investment: { ingreso: 'Volvió de tus inversiones', gasto: 'A tus inversiones' },
};
const NOMBRES_TIPO = {
  payment: { ingreso: 'Dinero recibido', gasto: 'Pago' },
  payout: { ingreso: 'Transferencia devuelta', gasto: 'Transferencia enviada' },
  refund: { ingreso: 'Devolución que hiciste', gasto: 'Devolución de una compra' },
  asset_management: { ingreso: 'Rendimiento de tu dinero', gasto: 'Baja de tu dinero invertido' },
  asset_management_gain: { ingreso: 'Rendimiento de tu dinero' },
  asset_management_loss: { gasto: 'Baja de tu dinero invertido' },
  credit_payment: { gasto: 'Cuota de préstamo' },
  digitalchange_transaction: { ingreso: 'Vuelto digital', gasto: 'Vuelto digital' },
};

/* ------------------------------------------------------------------ Página */

function doGet() {
  const pagina = typeof PAGINA_HTML === 'string'
    ? HtmlService.createHtmlOutput(PAGINA_HTML)
    : HtmlService.createHtmlOutputFromFile('Index');
  return pagina
    // Para poder abrirla desde la aplicación instalada. La página se niega si la muestra cualquier otra.
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .setTitle('Orbe')
    .setFaviconUrl(ICONO)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .addMetaTag('mobile-web-app-capable', 'yes')
    .addMetaTag('apple-mobile-web-app-capable', 'yes');
}

/** Todo lo que la página necesita para dibujarse. Va como texto JSON. */
function apiDatos() {
  return responder_(() => {
    // Quien venga de una versión anterior tiene otra frecuencia programada.
    if (clave_() && propiedades_().getProperty('FRECUENCIA') !== String(MINUTOS_ENTRE_REVISIONES)) programarActualizacion_();
    if (faltaPonerAlDia_()) {
      try { conCandado_(ponerAlDia_); } catch (e) { if (!e.esAviso) throw e; } // Ocupada: lo hace la próxima vez.
    }
    return {
      ahora: isoLocal_(Date.now()),
      // Lo que Mercado Pago aparta un momento antes de cada pago es más de la mitad de los renglones y no se muestra.
      movimientos: mostrarTodos_(leerMovimientos_(), leerReglas_()).filter(m => !m.fijo),
      categorias: CATEGORIAS,
      estado: estadoPublico_(leerEstado_()),
    };
  });
}

/* ------------------------------------------------- Conexión con Mercado Pago */

function apiGuardarClave(clave) {
  return responder_(() => {
    const limpia = String(clave || '').replace(/\s+/g, '');
    if (!limpia) throw aviso_('Pegá la clave antes de guardar.');
    if (/^TEST-/.test(limpia)) {
      throw aviso_('Esa es la clave de prueba. Necesito el Access Token de producción, que empieza con APP_USR.');
    }
    if (/^APP_USR-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(limpia)) {
      throw aviso_('Esa es la Public Key. La que necesito está al lado y se llama Access Token.');
    }
    if (!/^APP_USR-[\w-]{20,}$/.test(limpia)) {
      throw aviso_('Eso no parece un Access Token. Es un texto largo que empieza con APP_USR.');
    }

    const cuenta = pedirMP_('get', '/users/me', null, limpia);
    if (cuenta.codigo === 401 || cuenta.codigo === 403) {
      throw aviso_('Mercado Pago no reconoció esa clave. Copiala de nuevo y probá otra vez.');
    }
    const datos = cuenta.json || {};
    if ((datos.tags || []).indexOf('test_user') >= 0) {
      throw aviso_('Esa clave es de una cuenta de prueba. Entrá con tu cuenta de Mercado Pago y copiá la de producción.');
    }

    return conCandado_(() => {
      const columnas = prepararInforme_(limpia);
      const estado = leerEstado_();
      propiedades_().setProperty('MP_CLAVE', limpia);
      estado.claveMala = false;
      estado.error = '';
      estado.cuenta = datos.nickname || datos.first_name || '';
      estado.columnas = columnas;
      estado.tareas = [];
      estado.cola = [];
      encolarNuevos_(estado, Date.now());
      retomarHuecos_(estado);
      planilla_();
      programarActualizacion_();
      paso_(estado);
      guardarEstado_(estado);
      return estadoPublico_(estado);
    });
  });
}

/** Olvida la clave y frena las actualizaciones. Los movimientos quedan. */
function apiDesconectar() {
  return responder_(() => conCandado_(() => {
    propiedades_().deleteProperty('MP_CLAVE');
    borrarProgramacion_();
    const estado = leerEstado_();
    // Los meses de historia que faltaban quedan anotados para cuando vuelva a conectar.
    const faltaban = estado.cola.concat(estado.tareas).filter(v => !v.reciente);
    estado.huecos = estado.huecos.concat(faltaban.map(v => ({ desde: v.desde, hasta: v.hasta })));
    estado.tareas = [];
    estado.cola = [];
    estado.error = '';
    estado.claveMala = false;
    estado.cuenta = '';
    guardarEstado_(estado);
    return estadoPublico_(estado);
  }));
}

/** Pide movimientos nuevos. También reintenta los meses que hayan fallado. */
function apiActualizar() {
  return responder_(() => conCandado_(() => {
    const estado = leerEstado_();
    if (!clave_()) throw aviso_('Primero conectá Mercado Pago.');
    estado.claveMala = false;
    encolarNuevos_(estado, Date.now());
    retomarHuecos_(estado);
    paso_(estado);
    leerAvisos_(estado);
    guardarEstado_(estado);
    return estadoPublico_(estado);
  }));
}

/** La página la llama cada pocos segundos mientras hay algo en camino. */
function apiAvanzar() {
  return responder_(() => {
    const candado = LockService.getScriptLock();
    if (!candado.tryLock(500)) return estadoPublico_(leerEstado_());
    try {
      const estado = leerEstado_();
      if (clave_() && trabajando_(estado)) {
        paso_(estado);
        guardarEstado_(estado);
      }
      return estadoPublico_(estado);
    } finally {
      candado.releaseLock();
    }
  });
}

/** La ejecuta Google cada pocos minutos, aunque la app y la PC estén cerradas. */
function actualizacionAutomatica() {
  const limite = Date.now() + 40 * 1000;
  const candado = LockService.getScriptLock();
  if (!candado.tryLock(1000)) return;
  try {
    if (faltaPonerAlDia_()) ponerAlDia_();
    const estado = leerEstado_();
    if (!clave_() || estado.claveMala) return;
    if (Date.now() - estado.ultimoPedido >= HORAS_ENTRE_ACTUALIZACIONES * HORA) encolarNuevos_(estado, Date.now());
    if (Date.now() - estado.avisos.cuando >= HORAS_ENTRE_ACTUALIZACIONES * HORA) {
      leerAvisos_(estado);
      guardarEstado_(estado);
    }
    while (trabajando_(estado)) {
      const avanzo = paso_(estado);
      guardarEstado_(estado);
      if (estado.error || Date.now() > limite) break;
      if (!avanzo) Utilities.sleep(10 * 1000);
    }
  } finally {
    candado.releaseLock();
  }
}

function programarActualizacion_() {
  borrarProgramacion_();
  ScriptApp.newTrigger('actualizacionAutomatica').timeBased().everyMinutes(MINUTOS_ENTRE_REVISIONES).create();
  propiedades_().setProperty('FRECUENCIA', String(MINUTOS_ENTRE_REVISIONES));
}

function borrarProgramacion_() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'actualizacionAutomatica')
    .forEach(t => ScriptApp.deleteTrigger(t));
}

/* --------------------------------------------------- Pedido de los informes */

/** El mes en curso primero, para ver algo enseguida, y después hacia atrás. */
function ventanasIniciales_(ahora) {
  const local = new Date(ahora + DESFASE_AR);
  const inicioDeMes = n => Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - n, 1) - DESFASE_AR;
  const ventanas = [{ desde: inicioDeMes(0), hasta: ahora, reciente: true }];
  for (let n = 1; n < MESES_DE_HISTORIA; n++) {
    ventanas.push({ desde: inicioDeMes(n), hasta: inicioDeMes(n - 1) });
  }
  return ventanas;
}

/**
 * Desde unos días antes de lo último que ya tengo, en tramos de hasta 31 días. Va
 * adelante de los meses viejos que falten, así lo de hoy no espera a la historia.
 */
function encolarNuevos_(estado, ahora) {
  const pendientes = estado.cola.concat(estado.tareas);
  if (pendientes.some(v => v.reciente)) return;
  estado.ultimoPedido = ahora;
  if (!estado.hasta) {
    estado.cola = ventanasIniciales_(ahora);
    estado.huecos = [];
    estado.total = estado.cola.length;
    return;
  }
  const nuevos = [];
  let desde = estado.hasta - DIAS_DE_REPASO * DIA;
  while (desde < ahora) {
    const hasta = Math.min(desde + 31 * DIA, ahora);
    nuevos.push({ desde: desde, hasta: hasta, reciente: true });
    desde = hasta;
  }
  estado.cola = nuevos.concat(estado.cola);
  estado.total = (pendientes.length ? estado.total : 0) + nuevos.length;
}

function retomarHuecos_(estado) {
  estado.cola = estado.cola.concat(estado.huecos);
  estado.total += estado.huecos.length;
  estado.huecos = [];
}

function trabajando_(estado) {
  return !estado.claveMala && Boolean(estado.tareas.length || estado.cola.length || estado.sinDetalle > 0);
}

/**
 * Da un paso: baja los informes que estén listos, pide los que siguen y completa
 * nombres. Devuelve true si algo cambió. Los errores quedan en estado.error.
 */
function paso_(estado) {
  estado.error = '';
  let avanzo = false;
  try {
    estado.tareas.slice().forEach(tarea => { if (revisarTarea_(estado, tarea)) avanzo = true; });
    // Lo reciente se pide aunque ya haya varios meses viejos en camino.
    const hayLugar = () => estado.cola.length && (estado.cola[0].reciente || estado.tareas.length < estado.aLaVez);
    while (hayLugar() && pedirInforme_(estado)) avanzo = true;
    if (estado.sinDetalle > 0) {
      completarDetalles_(estado);
      avanzo = true;
    }
  } catch (e) {
    if (e.claveMala) estado.claveMala = true;
    estado.error = e.esAviso ? e.message : 'Algo falló al actualizar. Se vuelve a intentar solo en un rato.';
    anotar_('Error: ' + (e.esAviso ? e.message : e.stack || e));
    if (!e.esAviso) console.error(e.stack || e);
  }
  return avanzo;
}

/** Pide el próximo informe. Devuelve false si por ahora no conviene pedir más. */
function pedirInforme_(estado) {
  const ventana = estado.cola[0];
  const pedido = { begin_date: isoUTC_(ventana.desde), end_date: isoUTC_(ventana.hasta) };
  let r = pedirMP_('post', INFORME, pedido);
  const tomado = () => r.codigo >= 200 && r.codigo < 300 && r.codigo !== 203 && r.json && r.json.id;

  if (!tomado() && estado.tareas.length && r.codigo !== 401 && r.codigo !== 403) {
    // Puede ser que no acepte varios a la vez: sigo cuando terminen los que están.
    anotar_('No tomó otro informe a la vez (código ' + r.codigo + '). ' + resumenDeError_(r));
    estado.aLaVez = estado.tareas.length;
    return false;
  }
  if (r.codigo === 400 || r.codigo === 404) {
    // Puede faltar la configuración del informe: la rehago y pruebo una vez más.
    estado.columnas = prepararInforme_(clave_());
    r = pedirMP_('post', INFORME, pedido);
  }
  if ([400, 404, 422].indexOf(r.codigo) >= 0 && !ventana.reciente) {
    // Un mes viejo que no se puede pedir no tiene que frenar a los demás.
    anotar_('No se pudo pedir ' + nombreDeVentana_(ventana) + ' (código ' + r.codigo + '). ' + resumenDeError_(r));
    estado.huecos.push(estado.cola.shift());
    return true;
  }
  revisarRespuesta_(r, 'pedir los movimientos');
  if (!tomado()) throw aviso_('Mercado Pago no tomó el pedido. Se vuelve a intentar solo.');
  estado.cola.shift();
  estado.tareas.push(Object.assign({}, ventana, { id: r.json.id, pedida: Date.now() }));
  anotar_('Pedido ' + nombreDeVentana_(ventana) + ', informe ' + r.json.id);
  return true;
}

function revisarTarea_(estado, tarea) {
  if (Date.now() - tarea.pedida > 3 * HORA) {
    anotar_('Pasaron 3 horas sin respuesta por ' + nombreDeVentana_(tarea));
    reintentar_(estado, tarea);
    return true;
  }
  const r = pedirMP_('get', INFORME + '/task/' + tarea.id);
  if (r.codigo !== 404) revisarRespuesta_(r, 'consultar el informe');
  const info = (r.codigo !== 404 && r.json) || {};
  const situacion = String(info.status || 'sin datos, código ' + r.codigo);
  if (tarea.situacion !== situacion) {
    anotar_('Informe ' + tarea.id + ': ' + situacion);
    tarea.situacion = situacion;
  }
  if (/^(failed|deleted)$/.test(situacion)) {
    reintentar_(estado, tarea);
    return true;
  }
  const enCamino = /^(pending|processing)$/.test(situacion);
  // Si la consulta no da el nombre del archivo, lo busco entre los informes ya hechos.
  const archivo = info.file_name || (enCamino && Date.now() - tarea.pedida < 2 * MINUTO ? '' : buscarArchivo_(tarea));
  if (!archivo) return false;

  const descarga = pedirMP_('get', INFORME + '/' + encodeURIComponent(archivo));
  if (descarga.codigo === 404) return false;
  revisarRespuesta_(descarga, 'bajar el informe');
  let informe;
  try {
    informe = leerInforme_(descarga.texto, estado.columnas);
  } catch (e) {
    // El encabezado son nombres de columnas, sin datos personales.
    anotar_('No entendí el informe ' + tarea.id + '. Encabezado: ' + descarga.texto.split('\n', 1)[0].slice(0, 400));
    abandonar_(estado, tarea);
    throw e;
  }
  quitar_(estado, tarea);
  const agregados = agregarMovimientos_(informe.movimientos);
  estado.sinDetalle += agregados.sinDetalle;
  if (tarea.reciente) {
    // Solo doy por visto hasta acá si no falta un tramo anterior.
    const falta = estado.tareas.concat(estado.cola).some(v => v.reciente && v.desde < tarea.desde);
    if (!falta) estado.hasta = Math.max(estado.hasta || 0, tarea.hasta);
    if (informe.saldo !== null && tarea.hasta >= (estado.saldoMs || 0)) {
      estado.saldo = informe.saldo;
      estado.saldoMs = tarea.hasta;
      estado.saldoFecha = isoLocal_(tarea.hasta);
    }
  }
  estado.ultimaOk = Date.now();
  anotar_('Listo ' + nombreDeVentana_(tarea) + ': ' + informe.renglones + ' renglones, '
    + informe.movimientos.length + ' movimientos, ' + agregados.nuevos + ' nuevos'
    + (informe.saldo === null ? '' : ', saldo ' + informe.saldo)
    + (informe.diferencia ? ', no cierra por ' + informe.diferencia : ''));
  return true;
}

function reintentar_(estado, tarea) {
  const intentos = (tarea.intentos || 1) + 1;
  if (intentos <= MAX_INTENTOS) {
    quitar_(estado, tarea);
    estado.cola.unshift({ desde: tarea.desde, hasta: tarea.hasta, reciente: tarea.reciente, intentos: intentos });
    return;
  }
  abandonar_(estado, tarea);
  if (tarea.reciente) {
    throw aviso_('Mercado Pago no pudo armar el informe. Se vuelve a intentar solo más tarde.');
  }
}

/** Deja de insistir con una ventana, sin perder registro de lo que falta. */
function abandonar_(estado, tarea) {
  quitar_(estado, tarea);
  if (tarea.reciente) {
    // Lo que sigue se vuelve a pedir desde el mismo punto, así no queda un salto.
    estado.cola = estado.cola.filter(v => !v.reciente);
    estado.tareas = estado.tareas.filter(v => !v.reciente);
  } else {
    estado.huecos.push({ desde: tarea.desde, hasta: tarea.hasta });
  }
}

function quitar_(estado, tarea) {
  estado.tareas = estado.tareas.filter(t => t.id !== tarea.id);
}

/** Busca un informe terminado que cubra exactamente el mismo período. */
function buscarArchivo_(tarea) {
  const desde = isoUTC_(tarea.desde);
  const hasta = isoUTC_(tarea.hasta);
  const r = pedirMP_('get', INFORME + '/search?limit=50&begin_date=' + desde + '&end_date=' + hasta);
  if (r.codigo !== 200 || !r.json) return '';
  const igual = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) < 1000;
  const hallado = (r.json.results || []).filter(i => i.file_name && igual(i.begin_date, desde) && igual(i.end_date, hasta))[0];
  return hallado ? hallado.file_name : '';
}

function nombreDeVentana_(v) {
  return isoLocal_(v.desde).slice(0, 10) + ' a ' + isoLocal_(v.hasta).slice(0, 10);
}

function resumenDeError_(r) {
  const j = r.json || {};
  return String(j.message || j.error || '').slice(0, 200);
}

/**
 * Deja el informe configurado con las columnas que uso. Si ya había una
 * configuración, le sumo lo que falta y no toco el resto.
 * Devuelve el orden de columnas que va a traer el archivo.
 */
function prepararInforme_(clave) {
  const actual = pedirMP_('get', INFORME + '/config', null, clave);
  if (actual.codigo === 401 || actual.codigo === 403) revisarRespuesta_(actual, 'configurar el informe');

  if (actual.codigo === 200 && actual.json && Array.isArray(actual.json.columns)) {
    const tiene = actual.json.columns.map(c => c.key);
    const faltan = lista => lista.filter(c => tiene.indexOf(c) < 0);
    if (!faltan(CAMPOS_BASICOS.concat(CAMPOS_EXTRA)).length) return tiene;
    for (const lista of [CAMPOS_BASICOS.concat(CAMPOS_EXTRA), CAMPOS_BASICOS]) {
      const columnas = tiene.concat(faltan(lista));
      const cuerpo = Object.assign({}, actual.json, { columns: columnas.map(k => ({ key: k })) });
      delete cuerpo.scheduled;
      const r = pedirMP_('put', INFORME + '/config', cuerpo, clave);
      if (r.codigo >= 200 && r.codigo < 300) return columnas;
    }
    if (!faltan(CAMPOS_BASICOS).length) return tiene;
    throw aviso_('Mercado Pago no me dejó configurar el informe de movimientos.');
  }

  let r;
  for (const columnas of [CAMPOS_BASICOS.concat(CAMPOS_EXTRA), CAMPOS_BASICOS]) {
    r = pedirMP_('post', INFORME + '/config', {
      columns: columnas.map(k => ({ key: k })),
      file_name_prefix: 'orbe',
      frequency: { hour: 0, value: 1, type: 'monthly' },
      separator: ';',
      display_timezone: 'GMT-03',
      report_translation: 'en',
      include_withdrawal_at_end: false,
      check_available_balance: false,
      compensate_detail: false,
      execute_after_withdrawal: false,
      scheduled: false,
    }, clave);
    if (r.codigo >= 200 && r.codigo < 300) return columnas;
    if (r.codigo !== 400) break;
  }
  revisarRespuesta_(r, 'configurar el informe');
  throw aviso_('Mercado Pago no me dejó configurar el informe de movimientos.');
}

function pedirMP_(metodo, camino, cuerpo, clave) {
  const opciones = {
    method: metodo,
    headers: { Authorization: 'Bearer ' + (clave || clave_()) },
    muteHttpExceptions: true,
  };
  if (cuerpo) {
    opciones.contentType = 'application/json';
    opciones.payload = JSON.stringify(cuerpo);
  }
  let r;
  try {
    r = UrlFetchApp.fetch(API_MP + camino, opciones);
  } catch (e) {
    throw aviso_('No pude comunicarme con Mercado Pago. Se vuelve a intentar solo.');
  }
  const texto = r.getContentText('UTF-8');
  return { codigo: r.getResponseCode(), texto: texto, json: comoJson_(texto) };
}

function revisarRespuesta_(r, accion) {
  if (r.codigo >= 200 && r.codigo < 300) return;
  if (r.codigo === 401 || r.codigo === 403) {
    const e = aviso_('Mercado Pago rechazó la clave. Puede haber vencido: cargá una nueva en Ajustes.');
    e.claveMala = true;
    throw e;
  }
  if (r.codigo === 429 || r.codigo >= 500) {
    throw aviso_('Mercado Pago está ocupado. Se vuelve a intentar solo.');
  }
  throw aviso_('Mercado Pago no me dejó ' + accion + ' (código ' + r.codigo + ').');
}

/* ------------------------------------------------------ Lectura del informe */

/** Convierte el archivo del informe en movimientos y saldo. */
function leerInforme_(texto, columnas) {
  if (/^PK\u0003\u0004/.test(texto)) {
    throw aviso_('El informe vino como Excel. En Mercado Pago, cambiá el formato del informe a CSV.');
  }
  const filas = leerCsv_(texto);
  if (!filas.length) return { movimientos: [], saldo: null, diferencia: null, renglones: 0 };
  const lugar = ubicarColumnas_(filas[0], columnas || []);

  const vistos = {};
  const movimientos = [];
  let inicial = null;
  let suma = 0;
  let ultimo = null;

  filas.slice(1).forEach(fila => {
    const v = campo => (lugar[campo] === undefined ? '' : String(fila[lugar[campo]] || '').trim());
    const registro = v('RECORD_TYPE').toLowerCase();
    const tipo = v('DESCRIPTION').toLowerCase();
    const entro = numero_(v('NET_CREDIT_AMOUNT'));
    const salio = numero_(v('NET_DEBIT_AMOUNT'));
    const monto = redondear_(Math.abs(entro) - Math.abs(salio));

    if (registro === 'initial_available_balance') { inicial = redondear_(entro - Math.abs(salio)); return; }
    // Son renglones de saldo o totales, no movimientos.
    if (/^(total|subtotal|available_balance)/.test(registro) || /^(pre|pos)_/.test(tipo)) return;
    const cuando = fechaMs_(v('DATE'));
    if (!monto || cuando === null || (!tipo && !v('SOURCE_ID'))) return;

    suma += monto;
    const saldo = v('BALANCE_AMOUNT');
    if (saldo && (!ultimo || cuando >= ultimo.cuando)) ultimo = { cuando: cuando, saldo: numero_(saldo) };

    // Dos renglones idénticos en el mismo segundo son dos movimientos distintos.
    const base = ['mp', v('SOURCE_ID'), tipo, Math.floor(cuando / 1000), monto].join('|');
    vistos[base] = (vistos[base] || 0) + 1;

    const cuentaDestino = v('PAYOUT_BANK_ACCOUNT_NUMBER').replace(/\D/g, '');
    movimientos.push({
      id: base + (vistos[base] > 1 ? '|' + vistos[base] : ''),
      fecha: isoLocal_(cuando),
      origen: 'Mercado Pago',
      moneda: /^USD$/i.test(v('CURRENCY')) ? 'USD' : 'ARS',
      monto: monto,
      tipo: tipo || 'otro',
      ref: v('SOURCE_ID'),
      detalle: tipo === 'payout' && cuentaDestino ? 'Transferencia a la cuenta terminada en ' + cuentaDestino.slice(-4) : '',
      contraparte: monto > 0 ? textoSeguro_(v('PAYER_NAME')) : textoSeguro_(v('STORE_NAME')),
      operacion: '',
      // Solo los pagos tienen una ficha con nombre para consultar.
      detallado: /^(payment|refund)$/.test(tipo) && /^\d+$/.test(v('SOURCE_ID')) ? '' : 'si',
      categoria: '',
      nota: '',
      persona: '',
    });
  });

  let saldo = null;
  if (ultimo) saldo = ultimo.saldo;
  else if (inicial !== null) saldo = redondear_(inicial + suma);
  // El saldo inicial más todos los movimientos tiene que dar el saldo final.
  const diferencia = ultimo && inicial !== null ? redondear_(ultimo.saldo - inicial - suma) : null;
  return { movimientos: movimientos, saldo: saldo, diferencia: diferencia, renglones: filas.length - 1 };
}

/** Ubica cada campo por su nombre o, si el encabezado vino traducido, por su orden. */
function ubicarColumnas_(encabezado, columnas) {
  const nombres = encabezado.map(h => String(h).trim().toUpperCase());
  const lugar = {};
  nombres.forEach((n, i) => { if (lugar[n] === undefined) lugar[n] = i; });
  if (CAMPOS_BASICOS.every(c => lugar[c] !== undefined)) return lugar;
  if (columnas.length === nombres.length) {
    const porOrden = {};
    columnas.forEach((c, i) => { porOrden[c] = i; });
    return porOrden;
  }
  throw aviso_('El informe de Mercado Pago vino con un formato que no conozco.');
}

function leerCsv_(texto) {
  const t = String(texto).replace(/^\uFEFF/, '');
  const primera = t.split(/\r?\n/, 1)[0];
  const separador = [';', ',', '\t'].sort((a, b) => primera.split(b).length - primera.split(a).length)[0];
  const filas = [];
  let fila = [];
  let celda = '';
  let entreComillas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (entreComillas) {
      if (c !== '"') celda += c;
      else if (t[i + 1] === '"') { celda += '"'; i++; }
      else entreComillas = false;
    } else if (c === '"') {
      entreComillas = true;
    } else if (c === separador) {
      fila.push(celda); celda = '';
    } else if (c === '\n') {
      fila.push(celda); filas.push(fila); fila = []; celda = '';
    } else if (c !== '\r') {
      celda += c;
    }
  }
  if (celda || fila.length) { fila.push(celda); filas.push(fila); }
  return filas.filter(f => f.some(x => x.trim()));
}

/** Entiende 1234.56, 1.234,56 y 1,234.56. */
function numero_(texto) {
  const t = String(texto).replace(/[^\d.,-]/g, '');
  if (!t) return 0;
  const ultimo = Math.max(t.lastIndexOf('.'), t.lastIndexOf(','));
  const esDecimal = ultimo >= 0 && t.length - ultimo - 1 <= 2;
  const entero = (esDecimal ? t.slice(0, ultimo) : t).replace(/[.,]/g, '');
  return Number(entero + (esDecimal ? '.' + (t.slice(ultimo + 1) || '0') : '')) || 0;
}

/** Fecha del informe a milisegundos. Sin huso horario, la tomo como hora argentina. */
function fechaMs_(texto) {
  const m = String(texto).trim()
    .match(/^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::(\d\d))?(?:\.\d+)?)?\s*(Z|[+-]\d\d:?\d\d)?$/);
  if (!m) return null;
  const base = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
  if (!m[7]) return base - DESFASE_AR;
  if (m[7] === 'Z') return base;
  const signo = m[7][0] === '-' ? -1 : 1;
  const d = m[7].replace(/\D/g, '');
  return base - signo * (Number(d.slice(0, 2)) * HORA + Number(d.slice(2)) * MINUTO);
}

/* ---------------------------------------------------- Nombres de cada pago */

/** Busca el nombre de los pagos nuevos. Si uno no se puede ver, queda sin nombre. */
function completarDetalles_(estado) {
  const hoja = hoja_('Movimientos', COLUMNAS);
  const filas = leerMovimientos_();
  const pendientes = sinNombre_(filas);
  const lote = pendientes.slice(0, LOTE_DETALLES);
  estado.sinDetalle = pendientes.length - lote.length;
  if (!lote.length) return;

  const respuestas = UrlFetchApp.fetchAll(lote.map(i => ({
    url: API_MP + '/v1/payments/' + filas[i].ref,
    headers: { Authorization: 'Bearer ' + clave_() },
    muteHttpExceptions: true,
  })));
  if (respuestas.some(x => x.getResponseCode() === 401)) {
    estado.sinDetalle = pendientes.length;
    revisarRespuesta_({ codigo: 401 }, 'ver los pagos');
  }
  quienSoy_(estado);
  lote.forEach((i, n) => {
    const codigo = respuestas[n].getResponseCode();
    if (codigo === 429 || codigo >= 500) { estado.sinDetalle++; return; }
    const pago = codigo === 200 ? comoJson_(respuestas[n].getContentText('UTF-8')) : null;
    if (pago) {
      Object.assign(filas[i], detalleDePago_(pago, filas[i], estado.yo));
      if (filas[i].operacion === 'account_fund' && !filas[i].contraparte && estado.formaVista !== VERSION) {
        estado.formaVista = VERSION;
        anotar_('Un depósito vino sin nombre. Datos que trae: ' + camposCon_(pago).join(', '));
      }
    }
    if (esApartado_(filas[i])) {
      anotar_('Un pago sigue apartado, sin confirmar. En Mercado Pago figura: '
        + (pago ? [pago.status, pago.status_detail].filter(Boolean).join(', ') : 'error ' + codigo));
    }
    filas[i].detallado = esApartado_(filas[i]) ? 'visto' : 'si';
  });

  const desde = lote[0];
  const tocadas = filas.slice(desde, lote[lote.length - 1] + 1);
  [['detalle', 'contraparte', 'operacion', 'detallado'], ['persona']].forEach(campos => {
    hoja.getRange(desde + 2, COLUMNAS.indexOf(campos[0]) + 1, tocadas.length, campos.length)
      .setValues(tocadas.map(m => campos.map(c => m[c])));
  });
}

/** Mi número de usuario y mi documento, para reconocer lo que va o viene de otra cuenta mía. */
function quienSoy_(estado) {
  if (!estado.yo) {
    const yo = pedirMP_('get', '/users/me').json || {};
    estado.yo = { id: String(yo.id || ''), documento: soloNumeros_((yo.identification || {}).number) };
  }
  return estado.yo;
}

/** Los que falta consultar: los pagos nuevos y lo que quedó apartado sin confirmarse. */
function sinNombre_(filas) {
  const abiertos = new Set(apartadosAbiertos_(filas).map(a => a.i));
  return filas.map((m, i) => i).filter(i => !filas[i].detallado || (abiertos.has(i) && filas[i].detallado !== 'visto'));
}

function detalleDePago_(pago, m, yo) {
  const punto = (pago.point_of_interaction || {}).transaction_data || {};
  const banco = punto.bank_info || {};
  const pagador = pago.payer || {};
  const operacion = textoSeguro_(pago.operation_type);
  const descripcion = textoSeguro_(pago.description);
  const origen = banco.payer || {};
  const otro = m.monto > 0
    ? origen.account_holder_name || [pagador.first_name, pagador.last_name].filter(Boolean).join(' ')
    : (banco.collector || {}).account_holder_name || pago.statement_descriptor;
  const bancoDeOrigen = m.monto > 0 ? textoSeguro_(origen.long_name) : '';

  // Algo que se repita cada vez que es la misma persona, aunque no venga el nombre.
  let persona = '';
  if (operacion === 'money_transfer') {
    persona = m.monto > 0 ? pagador.id : pago.collector_id || (pago.collector || {}).id;
  } else if (operacion === 'account_fund') {
    persona = [(pagador.identification || {}).number, (origen.identification || {}).number,
      origen.account_id, origen.external_account_id, origen.id].map(soloNumeros_)
      .filter(n => n && !esMio_(n, yo))[0];
    if (persona) persona = 'cuenta ' + persona;
  }
  return {
    detalle: esGenerico_(descripcion) && bancoDeOrigen ? 'Desde ' + bancoDeOrigen : descripcion || m.detalle,
    contraparte: m.contraparte || textoSeguro_(otro),
    operacion: operacion,
    persona: textoSeguro_(persona),
  };
}

function soloNumeros_(valor) {
  return String(valor === null || valor === undefined ? '' : valor).replace(/\D/g, '');
}

/** El CUIL lleva el DNI adentro: 20-12345678-3. */
function esMio_(numero, yo) {
  if (!yo) return false;
  return numero === yo.id || Boolean(yo.documento)
    && (numero === yo.documento || numero.slice(2, -1) === yo.documento || yo.documento.slice(2, -1) === numero);
}

/** Qué campos trae una respuesta, sin sus valores: sirve para encontrar dónde viene un dato. */
function camposCon_(objeto, camino) {
  return Object.keys(objeto || {}).reduce((lista, k) => {
    const v = objeto[k];
    const nombre = camino ? camino + '.' + k : k;
    if (v === null || v === '' || (Array.isArray(v) && !v.length)) return lista;
    if (!camino && !/^(payer|collector|point_of_interaction|transaction_details|additional_info|metadata|payment_method|issuer_id|external_reference)$/.test(k)) return lista;
    return lista.concat(typeof v === 'object' ? camposCon_(v, nombre) : nombre);
  }, []);
}

/* ------------------------------------------------- Clasificar y presentar */

/** Prepara la lista completa: hay cosas que solo se entienden mirando varios movimientos juntos. */
function mostrarTodos_(filas, reglas) {
  const conNombre = seguirElegido_(ponerNombres_(filas));
  const vistas = conNombre.map(m => paraMostrar_(m, reglas));
  contarAbiertos_(filas, vistas, reglas);
  cruzarReembolsos_(filas, vistas);
  aprenderDeLoCorregido_(filas, vistas);
  reconocerSueldo_(filas, vistas);
  cruzarVueltas_(filas, vistas);
  cruzarIdaYVuelta_(filas, vistas);
  cruzarDevoluciones_(filas, vistas);
  repartirPrestamos_(conNombre, vistas);
  vistas.forEach((v, i) => {
    v.dudosa = v.automatica && !v.fijo && !v.reserva && !v.rubro && !v.habitual && !v.sabido && v.moneda === 'ARS' && Math.abs(v.monto) >= PREGUNTAR_DESDE
      && ((v.sinConfirmar && !v.conNombre) || filas[i].tipo === 'payout' || /^(money_transfer|account_fund)$/.test(filas[i].operacion));
  });
  return vistas;
}

function esApartado_(m) {
  return /^(reserve|restriction)/.test(m.tipo);
}

/**
 * Antes de cada pago, Mercado Pago aparta la plata, después la suelta y recién ahí anota el
 * pago. Cuando solo hizo lo primero, la plata ya salió del saldo y no figura en otro lado.
 */
function apartadosAbiertos_(filas) {
  const porPago = {};
  const cerrados = new Set();
  filas.forEach((m, i) => {
    if (!m.ref) return;
    if (m.tipo === 'reserve_for_payment') (porPago[m.ref] = porPago[m.ref] || []).push(i);
    else if (!esApartado_(m)) cerrados.add(m.ref);
  });
  return Object.keys(porPago).filter(ref => !cerrados.has(ref)).map(ref => {
    const salidas = porPago[ref].filter(i => filas[i].monto < 0).sort((a, b) => (filas[a].fecha < filas[b].fecha ? 1 : -1));
    return { i: salidas[0], monto: redondear_(porPago[ref].reduce((suma, i) => suma + filas[i].monto, 0)) };
  }).filter(a => a.monto < 0);
}

/** Lo apartado que no se confirmó es un gasto, hasta que llegue el pago o la plata vuelva. */
function contarAbiertos_(filas, vistas, reglas) {
  apartadosAbiertos_(filas).forEach(a => {
    const m = Object.assign({}, filas[a.i], { tipo: 'payment', monto: a.monto, operacion: filas[a.i].operacion || 'regular_payment' });
    if (!tituloPropio_(m)) {
      // Una suscripción cobra siempre lo mismo: si ese monto tiene un solo dueño, es ese.
      const iguales = vistas.filter((v, i) => filas[i].tipo === 'payment' && v.conNombre && v.monto === a.monto
        && v.moneda === m.moneda && !esTransferencia_(filas[i]));
      if (iguales.length && iguales.every(v => v.titulo === iguales[0].titulo)) {
        m.contraparte = iguales[0].titulo;
        if (!m.categoria) m.categoria = iguales[0].automatica ? '' : iguales[0].categoria;
      }
    }
    const v = paraMostrar_(m, reglas);
    Object.assign(vistas[a.i], v, { sinConfirmar: true, titulo: v.conNombre ? v.titulo : 'Pago sin confirmar' });
  });
}

/** Si ya se dijo qué era un pago sin confirmar, vale también cuando se confirma. */
function seguirElegido_(filas) {
  const elegido = {};
  filas.forEach(m => { if (m.ref && m.categoria && m.tipo === 'reserve_for_payment') elegido[m.ref] = m; });
  return filas.map(m => {
    const e = !m.categoria && m.tipo === 'payment' && elegido[m.ref];
    return e ? Object.assign({}, m, { categoria: e.categoria, nota: m.nota || e.nota }) : m;
  });
}

function esTransferencia_(m) {
  return m.tipo === 'payout' || m.operacion === 'money_transfer';
}

/** Si un comercio devuelve la plata, baja el mismo rubro de esa compra. */
function cruzarReembolsos_(filas, vistas) {
  const compras = {};
  filas.forEach((m, i) => { if (m.ref && m.monto < 0 && vistas[i].clase === 'gasto') compras[m.ref] = vistas[i]; });
  filas.forEach((m, i) => {
    const compra = compras[m.ref];
    if (m.tipo !== 'refund' || !(m.monto > 0) || !compra || !vistas[i].automatica) return;
    compra.devuelto = redondear_((compra.devuelto || 0) + m.monto);
    Object.assign(vistas[i], { categoria: compra.categoria, rubro: compra.categoria, compra: compra.titulo });
  });
}

/**
 * Los depósitos de un banco suelen venir sin nombre. Si ya se eligió la categoría de
 * otros de la misma cuenta, o de un monto parecido, los demás la siguen.
 */
function aprenderDeLoCorregido_(filas, vistas) {
  const entradas = vistas.map((v, i) => ({ v: v, m: filas[i] }))
    .filter(x => x.v.monto > 0 && x.m.operacion === 'account_fund');
  const elegidas = entradas.filter(x => !x.v.automatica && !x.v.porRegla);
  entradas.filter(x => x.v.automatica).forEach(x => {
    const parecidas = elegidas.filter(e => (x.m.persona ? e.m.persona === x.m.persona
      : !e.m.persona && Math.abs(e.v.monto - x.v.monto) <= x.v.monto * 0.1));
    const votos = {};
    parecidas.forEach(e => { votos[e.v.categoria] = (votos[e.v.categoria] || 0) + 1; });
    const gana = Object.keys(votos).sort((a, b) => votos[b] - votos[a])[0];
    if (!gana || votos[gana] < 2 || votos[gana] * 2 <= parecidas.length) return;
    Object.assign(x.v, { categoria: gana, clase: claseDe_(gana, x.v.base, x.v.monto), automatica: false, aprendida: true });
  });
}

/**
 * Un depósito sin nombre que llega poco después de mandar plata a otra cuenta propia, y
 * no la supera, es esa plata que vuelve. Si es grande, igual se pregunta.
 */
function cruzarVueltas_(filas, vistas) {
  const idas = [];
  vistas.forEach((v, i) => {
    if (filas[i].tipo === 'payout' && v.clase === 'interno') idas.push({ v: v, ms: fechaMs_(v.fecha), resto: -v.monto * 1.03 });
  });
  vistas.map((v, i) => ({ v: v, m: filas[i], ms: fechaMs_(v.fecha) }))
    .filter(x => x.v.automatica && x.v.clase === 'ingreso' && x.m.operacion === 'account_fund' && !x.v.conNombre)
    .sort((a, b) => a.ms - b.ms)
    .forEach(x => {
      const ida = idas.filter(i => i.v.moneda === x.v.moneda && i.resto >= x.v.monto && x.ms >= i.ms && x.ms - i.ms <= DIAS_PARA_VOLVER * DIA)
        .sort((a, b) => b.ms - a.ms)[0];
      if (!ida) return;
      ida.resto -= x.v.monto;
      Object.assign(x.v, { clase: 'interno', categoria: ENTRE_CUENTAS, volvio: true });
    });
}

/**
 * El sueldo suele llegar como un depósito sin nombre, siempre del mismo monto o de dos
 * juntos. Si además se sabe de qué cuenta viene, vale para todo lo que llega de ahí.
 */
function reconocerSueldo_(filas, vistas) {
  const depositos = vistas.map((v, i) => ({ v: v, persona: filas[i].persona, operacion: filas[i].operacion }))
    .filter(x => x.operacion === 'account_fund' && x.v.automatica && x.v.clase === 'ingreso' && x.v.moneda === 'ARS' && !x.v.conNombre);
  const veces = {};
  depositos.filter(x => x.v.monto >= PREGUNTAR_DESDE).forEach(x => { (veces[x.v.monto] = veces[x.v.monto] || []).push(x); });
  Object.keys(veces).forEach(k => {
    const iguales = veces[k];
    if (iguales.length < VECES_DE_SUELDO || new Set(iguales.map(x => x.v.fecha.slice(0, 7))).size < 2) return;
    const cuentas = new Set(iguales.map(x => x.persona).filter(Boolean));
    depositos.forEach(x => {
      const es = x.persona ? cuentas.has(x.persona) : x.v.monto === Number(k) || x.v.monto === 2 * Number(k);
      if (es) Object.assign(x.v, { categoria: 'Sueldo', habitual: true });
    });
  });
}

/**
 * Plata que va y vuelve: si le mandás a una cuenta y esa misma cuenta te la devuelve, suma y
 * resta, así que no gastaste ni ganaste. Cuando Mercado Pago no dice a quién le mandaste,
 * lo supongo solo si es el mismo monto y vuelve en pocos días. Lo que se eligió a mano manda.
 */
function cruzarIdaYVuelta_(filas, vistas) {
  const idas = [];
  vistas.forEach((v, i) => {
    if (!(v.monto < 0) || !esTransferencia_(filas[i]) || (v.clase !== 'gasto' && v.clase !== 'prestamo')) return;
    idas.push({ v: v, m: filas[i], ms: fechaMs_(v.fecha), resto: -v.monto });
  });
  vistas.map((v, i) => ({ v: v, m: filas[i], ms: fechaMs_(v.fecha), monto: v.monto }))
    .filter(x => x.v.automatica && x.v.clase === 'ingreso' && !x.v.habitual && !EMPRESA.test(normalizar_(x.v.titulo))
      && (x.m.operacion === 'money_transfer' || x.m.operacion === 'account_fund'))
    .sort((a, b) => a.ms - b.ms)
    .forEach(x => {
      const cerca = idas.filter(i => i.v.moneda === x.v.moneda && i.resto > 0).map(i => ({ i: i, pasaron: x.ms - i.ms }))
        .sort((a, b) => (b.i.resto === x.monto) - (a.i.resto === x.monto) || Math.abs(a.pasaron) - Math.abs(b.pasaron));
      const suyas = cerca.filter(c => x.m.persona && c.i.m.persona === x.m.persona);

      // Le habías prestado: de cuánto es ganancia se encarga repartirPrestamos_.
      const prestamo = suyas.filter(c => c.i.v.clase === 'prestamo' && c.pasaron > 0 && x.monto * 10 >= c.i.resto)[0];
      if (prestamo) {
        prestamo.i.resto = Math.max(0, prestamo.i.resto - x.monto);
        Object.assign(x.v, { clase: 'prestamo', categoria: PRESTAMOS, sabido: true });
        return;
      }
      const gastos = suyas.filter(c => c.i.v.clase === 'gasto' && c.pasaron >= -DIAS_SIN_SABER_QUIEN * DIA && c.pasaron <= DIAS_PARA_VOLVER * DIA);
      const mandado = gastos.reduce((suma, c) => suma + c.i.resto, 0);
      if (mandado && x.monto <= mandado * 1.05) { devolver_(x, gastos.map(c => c.i)); x.v.sabido = true; return; }
      // Volvió bastante más de lo que se había ido: fue un préstamo, aunque no fuera redondo.
      const antes = gastos.filter(c => c.pasaron > 0 && c.i.v.automatica);
      if (antes.reduce((suma, c) => suma + c.i.resto, 0) >= PREGUNTAR_DESDE) {
        antes.forEach(c => { c.i.resto = 0; Object.assign(c.i.v, { clase: 'prestamo', categoria: PRESTAMOS, volvioConMas: true }); });
        Object.assign(x.v, { clase: 'prestamo', categoria: PRESTAMOS });
        return;
      }

      const sinSaber = cerca.filter(c => c.i.v.clase === 'gasto' && !(x.m.persona && c.i.m.persona) && c.i.resto === -c.i.v.monto);
      if (x.m.operacion === 'account_fund') {
        // Los bancos no mandan el nombre y pueden descontar algo. Lo grande igual se pregunta.
        const ida = sinSaber.filter(c => c.i.m.tipo === 'payout' && c.i.v.automatica && c.pasaron >= 0 && x.monto <= c.i.resto
          && (x.monto === c.i.resto ? c.pasaron <= DIAS_SIN_SABER_QUIEN * DIA
            : x.monto >= PREGUNTAR_DESDE && x.monto >= c.i.resto * 0.95 && c.pasaron <= DIAS_PARA_VOLVER * DIA))[0];
        if (!ida) return;
        ida.i.resto = 0;
        [ida.i.v, x.v].forEach(v => Object.assign(v, { clase: 'interno', categoria: ENTRE_CUENTAS, volvio: true }));
        return;
      }
      const igual = x.monto >= VUELTA_MINIMA && sinSaber.filter(c => Math.abs(c.i.resto - x.monto) <= 1 && c.pasaron >= -3 * HORA && c.pasaron <= DIAS_SIN_SABER_QUIEN * DIA)[0];
      if (igual) devolver_(x, [igual.i]);
    });
}

/** Descuenta de lo mandado lo que volvió, empezando por lo más parecido. */
function devolver_(x, idas) {
  let queda = x.monto;
  idas.forEach((ida, n) => {
    // Si volvió apenas más, la diferencia queda en la última.
    const parte = n === idas.length - 1 ? queda : Math.min(ida.resto, queda);
    if (!parte) return;
    queda = redondear_(queda - parte);
    ida.resto = Math.max(0, redondear_(ida.resto - parte));
    ida.v.devuelto = redondear_((ida.v.devuelto || 0) + parte);
  });
  Object.assign(x.v, { clase: 'gasto', categoria: ME_DEVOLVIERON, rubro: idas[0].v.categoria, compra: idas[0].v.titulo, ida: true });
}

/**
 * De lo que te devuelven, primero se descuenta lo que habías prestado, aunque haya sido
 * en otro mes. Solo lo que viene de más es ganancia, y cuenta como ingreso.
 */
function repartirPrestamos_(filas, vistas) {
  const abiertos = [];
  vistas.map((v, i) => ({ v: v, quien: normalizar_(filas[i].contraparte), ms: fechaMs_(v.fecha) }))
    .filter(x => x.v.clase === 'prestamo')
    .sort((a, b) => a.ms - b.ms)
    .forEach(x => {
      if (x.v.monto < 0) {
        abiertos.push({ quien: x.quien, moneda: x.v.moneda, resto: -x.v.monto });
        return;
      }
      // Mercado Pago no siempre dice a quién le prestaste: esos valen para cualquiera.
      const suyos = abiertos.filter(p => p.moneda === x.v.moneda && (!p.quien || !x.quien || p.quien === x.quien));
      if (!suyos.length) { x.v.sinOrigen = true; return; }
      const exacto = suyos.filter(p => p.resto === x.v.monto);
      let queda = x.v.monto;
      exacto.concat(suyos).forEach(p => {
        const parte = Math.min(p.resto, queda);
        p.resto = redondear_(p.resto - parte);
        queda = redondear_(queda - parte);
      });
      x.v.ganancia = queda;
    });
}

/** Si alguien te transfirió alguna vez, ya sé cómo se llama cuando le transferís vos. */
function ponerNombres_(filas) {
  const nombres = {};
  filas.forEach(m => { if (m.persona && m.contraparte) nombres[m.persona] = m.contraparte; });
  return filas.map(m => (m.contraparte || !nombres[m.persona] ? m : Object.assign({}, m, { contraparte: nombres[m.persona] })));
}

/**
 * "clase" dice en qué cuenta entra: ingreso, gasto, prestamo o interno. Las dos primeras
 * cambian el resultado del mes, y de un préstamo, solo la ganancia. Una devolución de una compra es plata que
 * vuelve: baja el gasto en vez de sumar como ingreso.
 */
function paraMostrar_(m, reglas) {
  const titulo = tituloPropio_(m);
  let base = m.monto > 0 ? 'ingreso' : 'gasto';
  if (/^(refund|mediation|dispute|chargeback)/.test(m.tipo)) base = m.monto > 0 ? 'gasto' : 'ingreso';
  if (/^(tax_|fee|shipping)/.test(m.tipo)) base = 'gasto';

  // Mercado Pago aparta la plata un momento antes de cada pago. Lo que cuenta es el pago.
  const apartado = esApartado_(m);
  const regla = reglaPara_(titulo, m.monto, reglas);
  let categoria = m.categoria || regla || '';
  let nota = m.nota;
  // Así se marcaban los préstamos antes de que tuvieran su propia categoría.
  if (categoria === ENTRE_CUENTAS && nota === 'Préstamo') { categoria = PRESTAMOS; nota = ''; }
  let clase = apartado ? '' : claseDe_(categoria, base, m.monto);
  const automatica = !clase;
  if (automatica) {
    categoria = apartado || /^(partition_transfer|investment)$/.test(m.operacion) ? ENTRE_CUENTAS
      : pareceUnPrestamo_(m, base) ? PRESTAMOS
      : categoriaAutomatica_(m, base, titulo);
    clase = claseDe_(categoria, base, m.monto);
  }

  return {
    id: m.id,
    fecha: m.fecha,
    origen: m.origen,
    moneda: m.moneda,
    monto: m.monto,
    clase: clase,
    base: base,
    categoria: categoria,
    titulo: (m.operacion === 'money_transfer' ? nombrePropio_(titulo) : titulo) || (NOMBRES_OPERACION[m.operacion] || {})[base] || (NOMBRES_TIPO[m.tipo] || {})[base] || nombreDeTipo_(m.tipo, base),
    detalle: esGenerico_(m.detalle) ? '' : m.detalle,
    nota: nota,
    manual: m.id.indexOf('m-') === 0,
    automatica: automatica,
    porRegla: !automatica && !m.categoria,
    conNombre: Boolean(titulo),
    fijo: apartado,
    reserva: m.operacion === 'partition_transfer',
  };
}

/** Las personas vienen todo en mayúscula o todo en minúscula. */
function nombrePropio_(nombre) {
  if (nombre !== nombre.toUpperCase() && nombre !== nombre.toLowerCase()) return nombre;
  return nombre.toLowerCase().replace(/(^|[\s'-])(\S)/g, (_, antes, letra) => antes + letra.toUpperCase());
}

function tituloPropio_(m) {
  return m.contraparte || (esGenerico_(m.detalle) ? '' : m.detalle);
}

/** Vacío si esa categoría no vale para este movimiento. */
function claseDe_(categoria, base, monto) {
  if (categoria === ENTRE_CUENTAS) return 'interno';
  if (categoria === PRESTAMOS) return 'prestamo';
  if (categoria === ME_DEVOLVIERON) return monto > 0 ? 'gasto' : '';
  return CATEGORIAS[base].indexOf(categoria) >= 0 ? base : '';
}

function pareceUnPrestamo_(m, base) {
  return base === 'gasto' && m.moneda === 'ARS' && esTransferencia_(m)
    && -m.monto >= PRESTAMO_MINIMO && -m.monto % PRESTAMO_MULTIPLO === 0;
}

/**
 * Cuando pagás algo entre varios y te transfieren su parte, eso no es un ingreso:
 * baja lo que gastaste. Lo reconozco porque llega cerca del pago y es el mismo
 * monto o una parte. Lo que se eligió a mano manda siempre.
 */
function cruzarDevoluciones_(filas, vistas) {
  const compras = [];
  vistas.forEach((v, i) => {
    if (v.clase !== 'gasto' || !(v.monto < 0)) return;
    // Muchos lugares se pagan por transferencia: también vale, pero con menos tiempo.
    const transferencia = esTransferencia_(filas[i]);
    if (!transferencia && !v.sinConfirmar && !(filas[i].tipo === 'payment' && /^(regular|recurring|pos)_payment$/.test(filas[i].operacion))) return;
    compras.push({ v: v, ms: fechaMs_(v.fecha), total: -v.monto, resto: -v.monto - (v.devuelto || 0), partes: [], transferencia: transferencia, espera: transferencia ? 3 * HORA : 3 * DIA,
      seComparte: SE_COMPARTE.indexOf(v.categoria) >= 0 || (transferencia && v.categoria === 'Transferencias') });
  });
  vistas
    .map((v, i) => ({ v: v, m: filas[i], ms: fechaMs_(v.fecha), monto: v.monto }))
    .filter(d => d.monto > 0 && !d.v.ida && (d.v.categoria === ME_DEVOLVIERON
      || (d.v.automatica && d.v.clase === 'ingreso' && d.m.operacion === 'money_transfer' && d.v.conNombre && !EMPRESA.test(normalizar_(d.v.titulo)))))
    .sort((a, b) => a.ms - b.ms)
    .forEach(d => {
      const elegida = d.v.categoria === ME_DEVOLVIERON;
      const cerca = compras.map(c => ({ c: c, pasaron: d.ms - c.ms }))
        .filter(x => x.c.v.moneda === d.v.moneda && x.c.resto >= d.monto * 0.98 && x.pasaron >= -20 * MINUTO && x.pasaron <= 5 * DIA);
      const igual = cerca.filter(x => x.pasaron <= (elegida ? 3 * DIA : x.c.espera) && Math.abs(x.c.total - d.monto) <= d.monto * 0.02)
        .sort((a, b) => Math.abs(a.pasaron) - Math.abs(b.pasaron))[0];
      const parte = cerca.filter(x => {
        const c = x.c;
        if (!c.seComparte) return false;
        if (elegida) return x.pasaron <= 3 * DIA;
        if (c.total < COMPRA_MINIMA_PARA_COMPARTIR || d.monto >= PARTE_MAXIMA || d.monto > c.total * 0.6) return false;
        // El primero que devuelve lo hace enseguida y los demás pueden tardar, sobre todo si es lo mismo que puso otro.
        if (!c.partes.length) return x.pasaron <= 3 * HORA && d.monto >= c.total * 0.05;
        return x.pasaron <= DIA || c.partes.some(p => Math.abs(p - d.monto) <= 1);
      }).sort((a, b) => a.c.transferencia - b.c.transferencia || (b.pasaron <= 3 * HORA) - (a.pasaron <= 3 * HORA) || b.c.total - a.c.total)[0];
      const elegido = igual || parte;
      if (!elegido) return;
      const compra = elegido.c;
      compra.partes.push(d.monto);
      compra.resto -= d.monto;
      compra.v.devuelto = redondear_((compra.v.devuelto || 0) + d.monto);
      Object.assign(d.v, { clase: 'gasto', categoria: ME_DEVOLVIERON, rubro: compra.v.categoria, compra: compra.v.titulo });
    });
}

function categoriaAutomatica_(m, clase, titulo) {
  if (clase === 'ingreso') {
    if (/^asset_management/.test(m.tipo)) return 'Rendimientos';
    if (/\b(sueldo|haberes|salario|aguinaldo)\b/.test(normalizar_(titulo + ' ' + m.detalle))) return 'Sueldo';
    if (m.operacion === 'regular_payment' || m.operacion === 'pos_payment') return 'Ventas y cobros';
    return m.tipo === 'payment' ? 'Transferencias recibidas' : 'Otros ingresos';
  }
  if (/^(tax_|fee)/.test(m.tipo)) return 'Impuestos y comisiones';
  if (m.tipo === 'credit_payment') return 'Cuotas de créditos';
  if (esTransferencia_(m)) return 'Transferencias';
  const texto = normalizar_([titulo, m.detalle].join(' ')).replace(/[^a-z0-9]+/g, ' ');
  for (const [categoria, patron] of PALABRAS) if (patron.test(texto)) return categoria;
  if (m.operacion === 'recurring_payment') return 'Suscripciones';
  return m.tipo === 'payment' ? 'Compras' : 'Otros gastos';
}

function nombreDeTipo_(tipo, clase) {
  if (/^tax_/.test(tipo)) return 'Impuesto';
  if (/^fee/.test(tipo)) return 'Comisión';
  if (/^shipping/.test(tipo)) return 'Envío';
  if (/^(mediation|dispute|chargeback)/.test(tipo)) return 'Reclamo';
  if (/^(reserve|restriction)/.test(tipo)) return 'Dinero apartado';
  return clase === 'ingreso' ? 'Ingreso' : 'Gasto';
}

function esGenerico_(detalle) {
  return !detalle || /^(varios|producto|pago|payment|bank transfer|transferencia|money transfer|venta presencial)$/i.test(detalle.trim());
}

/* ---------------------------------------------------------- Avisos de BBVA */

function puedeLeerAvisos_() {
  return typeof Gmail !== 'undefined';
}

/**
 * BBVA no deja conectar cuentas personales, pero avisa por mail cada transferencia. Lo que
 * va a otra cuenta mía, o viene de ahí, no se anota: ya figura del lado de Mercado Pago.
 * Una falla acá no frena lo demás.
 */
function leerAvisos_(estado) {
  if (!puedeLeerAvisos_()) return;
  const ahora = Date.now();
  const avisos = estado.avisos;
  avisos.cuando = ahora;
  avisos.error = '';
  try {
    const desde = avisos.hasta ? avisos.hasta - 3 * DIA : ahora - 366 * DIA;
    const leidos = [];
    let pagina = '';
    do {
      const r = Gmail.Users.Messages.list('me', Object.assign({
        q: 'from:' + AVISOS_BBVA + ' {subject:"realizaste una transferencia" subject:"transferencia inmediata"} after:' + Math.floor(desde / 1000), maxResults: 100,
      }, pagina ? { pageToken: pagina } : {}));
      (r.messages || []).forEach(m => {
        const aviso = leerAviso_(Gmail.Users.Messages.get('me', m.id, { format: 'full' }));
        if (aviso) leidos.push(aviso);
      });
      pagina = r.nextPageToken || '';
    } while (pagina);

    if (estado.yo && !estado.yo.documento) estado.yo = null;
    const yo = quienSoy_(estado);
    if (!yo.documento) throw aviso_('Mercado Pago no me dijo tu documento, así que no puedo separar lo que te mandás a vos.');
    const ajenos = leidos.filter(a => !esMio_(a.documento, yo));
    const nuevos = agregarMovimientos_(avisosAMovimientos_(ajenos, ahora)).nuevos;
    if (nuevos) anotar_('BBVA: ' + nuevos + ' transferencias nuevas, de ' + leidos.length + ' avisos leídos');
    avisos.hasta = ahora;
  } catch (e) {
    avisos.error = e.esAviso ? e.message
      : /permi|autori|authori|scope|insufficient|disabled|not been used/i.test(String(e.message)) ? 'Falta darle permiso para leer los avisos.'
      : 'No pude leer los avisos. Vuelvo a probar en un rato.';
    anotar_('BBVA: ' + (e.message || e));
  }
}

/** Saca los datos de un aviso. Devuelve null si no es de una transferencia. */
function leerAviso_(mensaje) {
  const titulo = campo => ((mensaje.payload.headers || []).filter(h => h.name.toLowerCase() === campo)[0] || {}).value || '';
  const remitente = (titulo('from').match(/<([^>]+)>/) || [0, titulo('from')])[1].trim().toLowerCase();
  if (remitente !== AVISOS_BBVA) return null;
  const celdas = celdasDe_(cuerpoDe_(mensaje.payload));
  const campos = {};
  // El mail trae los datos dos veces: en dos columnas y, al final, de a uno. Vale lo último.
  celdas.forEach((c, i) => {
    const campo = CAMPOS_DE_AVISO[normalizar_(c)];
    const valor = celdas.slice(i + 1).filter(x => !CAMPOS_DE_AVISO[normalizar_(x)])[0];
    if (campo && valor) campos[campo] = valor;
  });
  const entra = /acreditada/.test(normalizar_(titulo('subject')));
  const dia = (campos.fecha || '').match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\D+(\d{2}:\d{2}))?/);
  const monto = Math.abs(numero_((campos.importe || '').replace(/[^\d.,]/g, '')));
  if (!dia || !monto || !campos.documento) {
    anotar_('BBVA: no entendí un aviso del ' + isoLocal_(Number(mensaje.internalDate)).slice(0, 10) + ', "' + textoSeguro_(titulo('subject')) + '"');
    return null;
  }
  const fecha = [dia[3], dia[2], dia[1]].join('-');
  const llego = isoLocal_(Number(mensaje.internalDate));
  return {
    llego: Number(mensaje.internalDate),
    fecha: fecha + 'T' + (dia[4] ? dia[4] + ':00' : llego.slice(0, 10) === fecha ? llego.slice(11, 19) : '12:00:00'),
    monto: entra ? monto : -monto,
    moneda: /US?D|U\$S/i.test(campos.importe) ? 'USD' : 'ARS',
    documento: soloNumeros_(campos.documento),
    nombre: textoSeguro_(campos.nombre),
    numero: soloNumeros_(campos.numero),
    motivo: textoSeguro_(campos.motivo),
  };
}

const CAMPOS_DE_AVISO = {
  destinatario: 'nombre', cuil: 'documento', cuit: 'documento', 'cuit destino': 'documento', 'cuit origen': 'documento',
  importe: 'importe', fecha: 'fecha', 'fecha y hora': 'fecha', 'numero de referencia': 'numero', motivo: 'motivo',
  cbu: 'cuenta', cvu: 'cuenta', 'cbu destino': 'cuenta', 'cvu destino': 'cuenta', 'cbu origen': 'cuenta', 'cvu origen': 'cuenta',
  'numero cuenta': 'propia',
};

/**
 * De la misma transferencia suelen llegar dos avisos: uno con nombre y número, y otro sin
 * eso. El segundo solo se usa si, pasado un rato, el primero no llegó.
 */
function avisosAMovimientos_(avisos, ahora) {
  const clave = (fecha, monto, persona) => [fecha.slice(0, 10), monto, persona].join('|');
  const hechos = {};
  const sinNumero = {};
  const yaEstan = {};
  const contar = m => { const k = clave(m.fecha, m.monto, m.persona); hechos[k] = (hechos[k] || 0) + 1; };
  leerMovimientos_().filter(m => m.id.indexOf('bbva|') === 0).forEach(m => {
    yaEstan[m.id] = true;
    contar(m);
    if (m.id.split('|').length > 2) { const k = clave(m.fecha, m.monto, m.persona); sinNumero[k] = (sinNumero[k] || 0) + 1; }
  });
  const armar = (a, id) => ({
    id: 'bbva|' + id,
    fecha: a.fecha,
    origen: 'BBVA',
    moneda: a.moneda,
    monto: a.monto,
    tipo: 'payment',
    ref: '',
    detalle: esGenerico_(a.motivo) ? '' : a.motivo,
    contraparte: a.nombre,
    operacion: 'money_transfer',
    detallado: 'si',
    categoria: '',
    nota: '',
    persona: 'cuit ' + a.documento,
  });
  const salida = [];
  avisos.filter(a => a.numero).forEach(a => {
    const m = armar(a, a.numero);
    const k = clave(m.fecha, m.monto, m.persona);
    if (yaEstan[m.id]) return;
    yaEstan[m.id] = true;
    // Llegó tarde, y ya se había anotado con el otro aviso.
    if (sinNumero[k]-- > 0) return;
    salida.push(m);
    contar(m);
  });
  const vistos = {};
  avisos.filter(a => !a.numero && ahora - a.llego >= MINUTOS_DE_ESPERA_DE_AVISOS * MINUTO)
    .sort((a, b) => a.llego - b.llego)
    .forEach(a => {
      const k = clave(a.fecha, a.monto, 'cuit ' + a.documento);
      vistos[k] = (vistos[k] || 0) + 1;
      if (vistos[k] <= (hechos[k] || 0)) return;
      const m = armar(a, k + '|' + vistos[k]);
      salida.push(m);
      contar(m);
    });
  return salida;
}

/** El texto del mail. Google lo entrega como lista de bytes o en base64. */
function cuerpoDe_(parte) {
  const partes = parte.parts || [];
  const elegida = partes.filter(p => p.mimeType === 'text/html')[0];
  if (!elegida && partes.length) return partes.map(cuerpoDe_).filter(Boolean)[0] || '';
  const datos = ((elegida || parte).body || {}).data;
  if (!datos || !/^text\//.test((elegida || parte).mimeType)) return '';
  const bytes = typeof datos === 'string' ? Utilities.base64DecodeWebSafe(datos) : datos;
  return Utilities.newBlob(bytes).getDataAsString('UTF-8');
}

function celdasDe_(html) {
  const letras = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', uuml: 'ü',
    Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ', Uuml: 'Ü' };
  return html.replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, '').replace(/<\/?(td|tr|br|div|p)\b[^>]*>/gi, '\u0001').replace(/<[^>]*>/g, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&(\w+);/g, (todo, n) => letras[n] || todo)
    .split('\u0001').map(t => t.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

/* ------------------------------------------------------- Cargar y corregir */

function apiAgregar(datos) {
  return responder_(() => conCandado_(() => {
    const d = datos || {};
    const clase = d.clase === 'ingreso' ? 'ingreso' : 'gasto';
    const monto = redondear_(Number(d.monto));
    if (!(monto > 0) || monto > 1e12) throw aviso_('Poné un monto mayor que cero.');
    const ms = fechaMs_(String(d.fecha || ''));
    if (ms === null) throw aviso_('Elegí una fecha.');
    if (ms > Date.now() + DIA) throw aviso_('La fecha todavía no llegó.');
    if (!claseDe_(d.categoria, clase, clase === 'ingreso' ? 1 : -1)) throw aviso_('Elegí una categoría.');
    const m = {
      id: 'm-' + Utilities.getUuid(),
      fecha: isoLocal_(ms),
      origen: textoSeguro_(d.cuenta) || 'Efectivo',
      moneda: d.moneda === 'USD' ? 'USD' : 'ARS',
      monto: clase === 'ingreso' ? monto : -monto,
      tipo: 'manual',
      ref: '',
      detalle: textoSeguro_(d.detalle),
      contraparte: '',
      operacion: '',
      detallado: 'si',
      categoria: d.categoria,
      nota: '',
      persona: '',
    };
    agregarMovimientos_([m]);
    return paraMostrar_(m, {});
  }));
}

/** Cambia la categoría o la nota. Con "siempre", vale para lo que venga de esa persona, o para lo que le mandes. */
function apiEditar(datos) {
  return responder_(() => conCandado_(() => {
    const d = datos || {};
    const validas = [].concat.apply([], Object.keys(CATEGORIAS).map(k => CATEGORIAS[k]));
    if (validas.indexOf(d.categoria) < 0) throw aviso_('Elegí una categoría.');
    const filas = leerMovimientos_();
    const i = filas.findIndex(m => m.id === d.id);
    if (i < 0) throw aviso_('No encontré ese movimiento. Actualizá la app.');
    filas[i].categoria = d.categoria;
    filas[i].nota = textoSeguro_(d.nota);
    hoja_('Movimientos', COLUMNAS)
      .getRange(i + 2, COLUMNAS.indexOf('categoria') + 1, 1, 2)
      .setValues([[filas[i].categoria, filas[i].nota]]);
    const titulo = tituloPropio_(ponerNombres_(filas)[i]);
    if (d.siempre && titulo) guardarRegla_(titulo, filas[i].monto, d.categoria);
    return true;
  }));
}

function apiBorrar(id) {
  return responder_(() => conCandado_(() => {
    if (String(id).indexOf('m-') !== 0) throw aviso_('Solo se pueden borrar los movimientos que cargaste a mano.');
    const i = leerMovimientos_().findIndex(m => m.id === id);
    if (i >= 0) hoja_('Movimientos', COLUMNAS).deleteRow(i + 2);
    return true;
  }));
}

/* ---------------------------------------------------------------- Planilla */

function planilla_() {
  const id = propiedades_().getProperty('PLANILLA');
  if (id) {
    try {
      return SpreadsheetApp.openById(id);
    } catch (e) {
      throw aviso_('No pude abrir la planilla "' + NOMBRE_PLANILLA + '". Si la borraste, restaurala desde la papelera de Google Drive.');
    }
  }
  const nueva = SpreadsheetApp.create(NOMBRE_PLANILLA);
  propiedades_().setProperty('PLANILLA', nueva.getId());
  propiedades_().setProperty('VERSION', VERSION);
  return nueva;
}

function hoja_(nombre, columnas) {
  const libro = planilla_();
  let hoja = libro.getSheetByName(nombre);
  if (!hoja) {
    hoja = libro.insertSheet(nombre);
    hoja.getRange(1, 1, 1, columnas.length).setValues([columnas]);
    hoja.setFrozenRows(1);
  }
  return hoja;
}

function leerHoja_(nombre, columnas) {
  const hoja = hoja_(nombre, columnas);
  const ultima = hoja.getLastRow();
  if (ultima < 2) return [];
  return hoja.getRange(2, 1, ultima - 1, columnas.length).getValues().map(fila => {
    const m = {};
    columnas.forEach((c, i) => { m[c] = c === 'monto' ? Number(fila[i]) || 0 : String(fila[i]); });
    return m;
  });
}

function leerMovimientos_() {
  return leerHoja_('Movimientos', COLUMNAS);
}

/** Agrega los que faltan. Devuelve cuántos eran nuevos y cuántos esperan su nombre. */
function agregarMovimientos_(movimientos) {
  const yaEstan = new Set(leerMovimientos_().map(m => m.id));
  const nuevos = movimientos.filter(m => !yaEstan.has(m.id));
  if (!nuevos.length) return { nuevos: 0, sinDetalle: 0 };
  const hoja = hoja_('Movimientos', COLUMNAS);
  const desde = hoja.getLastRow() + 1;
  const faltan = desde + nuevos.length - 1 - hoja.getMaxRows();
  if (faltan > 0) hoja.insertRowsAfter(hoja.getMaxRows(), faltan);
  const rango = hoja.getRange(desde, 1, nuevos.length, COLUMNAS.length);
  // Como texto, para que la planilla no convierta fechas ni números de operación.
  rango.setNumberFormats(nuevos.map(() => COLUMNAS.map(c => (c === 'monto' ? '#,##0.00' : '@'))));
  rango.setValues(nuevos.map(m => COLUMNAS.map(c => m[c])));
  return { nuevos: nuevos.length, sinDetalle: nuevos.filter(m => !m.detallado).length };
}

/**
 * Deja asentado qué fue pasando con Mercado Pago, para poder entender una falla.
 * Va a la hoja "Registro" y nunca incluye la clave.
 */
function anotar_(que) {
  try {
    const hoja = hoja_('Registro', COLUMNAS_REGISTRO);
    if (hoja.getLastRow() > RENGLONES_DE_REGISTRO) hoja.deleteRows(2, RENGLONES_DE_REGISTRO / 2);
    const fila = hoja.getLastRow() + 1;
    hoja.getRange(fila, 1, 1, 2).setNumberFormats([['@', '@']])
      .setValues([[isoLocal_(Date.now()), String(que).replace(/APP_USR-[\w-]+/g, '(clave)').replace(/^=+/, '').slice(0, 2000)]]);
  } catch (e) {
    console.error(e.stack || e);
  }
}

/** Prestarle a alguien y que te devuelva son cosas distintas: cada regla vale para un sentido. */
function claveDeRegla_(nombre, monto) {
  return normalizar_(nombre) + '|' + (monto > 0 ? 'entra' : monto < 0 ? 'sale' : '');
}

/** El mismo nombre puede venir en otro orden o con un segundo nombre en el medio. */
function reglaPara_(titulo, monto, reglas) {
  if (!titulo) return '';
  const exacta = reglas[claveDeRegla_(titulo, monto)] || reglas[claveDeRegla_(titulo, 0)];
  if (exacta) return exacta;
  const palabras = normalizar_(titulo).split(/[^a-z0-9]+/);
  const sentido = monto > 0 ? 'entra' : 'sale';
  const clave = Object.keys(reglas).filter(k => {
    const corte = k.lastIndexOf('|');
    const nombre = k.slice(0, corte).split(/[^a-z0-9]+/).filter(Boolean);
    return (!k.slice(corte + 1) || k.slice(corte + 1) === sentido)
      && nombre.length >= 2 && nombre.every(p => palabras.indexOf(p) >= 0);
  })[0];
  return clave ? reglas[clave] : '';
}

function leerReglas_() {
  const reglas = {};
  leerHoja_('Reglas', COLUMNAS_REGLAS).forEach(r => { if (r.nombre) reglas[r.nombre + '|' + r.sentido] = r.categoria; });
  return reglas;
}

function guardarRegla_(titulo, monto, categoria) {
  const hoja = hoja_('Reglas', COLUMNAS_REGLAS);
  const clave = claveDeRegla_(titulo, monto);
  const i = leerHoja_('Reglas', COLUMNAS_REGLAS).findIndex(r => r.nombre + '|' + r.sentido === clave);
  const fila = i >= 0 ? i + 2 : hoja.getLastRow() + 1;
  if (fila > hoja.getMaxRows()) hoja.insertRowsAfter(hoja.getMaxRows(), 1);
  const partes = clave.split('|');
  const sentido = partes.pop();
  hoja.getRange(fila, 1, 1, 3).setNumberFormats([['@', '@', '@']]).setValues([[partes.join('|'), categoria, sentido]]);
}

function faltaPonerAlDia_() {
  const p = propiedades_();
  return Boolean(p.getProperty('PLANILLA')) && p.getProperty('VERSION') !== VERSION;
}

/**
 * Adapta la planilla de una versión anterior: agrega las columnas nuevas y vuelve a
 * mirar las transferencias, para saber a quién fueron.
 */
function ponerAlDia_() {
  const hoja = hoja_('Movimientos', COLUMNAS);
  hoja.getRange(1, 1, 1, COLUMNAS.length).setValues([COLUMNAS]);
  hoja_('Reglas', COLUMNAS_REGLAS).getRange(1, 1, 1, COLUMNAS_REGLAS.length).setValues([COLUMNAS_REGLAS]);
  const filas = leerMovimientos_();
  if (filas.length) {
    filas.forEach(m => { if (!m.persona && /^(money_transfer|account_fund)$/.test(m.operacion)) m.detallado = ''; });
    hoja.getRange(2, COLUMNAS.indexOf('persona') + 1, filas.length, 1).setNumberFormats(filas.map(() => ['@']));
    hoja.getRange(2, COLUMNAS.indexOf('detallado') + 1, filas.length, 1).setValues(filas.map(m => [m.detallado]));
  }
  const estado = leerEstado_();
  estado.sinDetalle = sinNombre_(filas).length;
  guardarEstado_(estado);
  propiedades_().setProperty('VERSION', VERSION);
  anotar_('Planilla al día con la versión ' + VERSION);
}

/* ------------------------------------------------------------------ Estado */

function propiedades_() {
  return PropertiesService.getUserProperties();
}

function clave_() {
  return propiedades_().getProperty('MP_CLAVE') || '';
}

function leerEstado_() {
  const vacio = {
    cuenta: '', columnas: [], cola: [], tareas: [], aLaVez: INFORMES_A_LA_VEZ, total: 0, huecos: [], hasta: 0,
    ultimaOk: 0, sinDetalle: 0, ultimoPedido: 0, yo: null, saldo: null, saldoFecha: '', error: '', claveMala: false,
    avisos: { cuando: 0, hasta: 0, error: '' },
  };
  const estado = Object.assign(vacio, comoJson_(propiedades_().getProperty('ESTADO') || '{}'));
  // La primera versión pedía de a un informe.
  if (estado.tarea) estado.tareas = [estado.tarea];
  delete estado.tarea;
  return estado;
}

function guardarEstado_(estado) {
  propiedades_().setProperty('ESTADO', JSON.stringify(estado));
}

/** Lo que ve la página. La clave nunca sale de acá. */
function estadoPublico_(estado) {
  const id = propiedades_().getProperty('PLANILLA');
  const quedan = estado.cola.length + estado.tareas.length;
  return {
    conectado: Boolean(clave_()),
    claveMala: estado.claveMala,
    cuenta: estado.cuenta,
    trabajando: Boolean(clave_()) && trabajando_(estado),
    listos: Math.max(0, estado.total - quedan),
    total: estado.total,
    esperaDesde: estado.tareas.reduce((a, t) => Math.min(a, t.pedida), Infinity) || null,
    ultimaOk: estado.ultimaOk,
    ultimoPedido: estado.ultimoPedido,
    hasta: estado.hasta,
    error: estado.error,
    huecos: estado.huecos.map(h => isoLocal_(h.desde).slice(0, 7)),
    saldo: estado.saldo,
    saldoFecha: estado.saldoFecha,
    avisos: puedeLeerAvisos_() ? estado.avisos : null,
    planilla: id ? 'https://docs.google.com/spreadsheets/d/' + id : '',
  };
}

/* ------------------------------------------------------------ Herramientas */

function responder_(accion) {
  try {
    return JSON.stringify({ ok: true, datos: accion() });
  } catch (e) {
    if (!e.esAviso) console.error(e.stack || e);
    return JSON.stringify({ ok: false, mensaje: e.esAviso ? e.message : 'Algo falló. Probá de nuevo en un momento.' });
  }
}

/** Un error con un mensaje pensado para mostrar tal cual. */
function aviso_(mensaje) {
  const e = new Error(mensaje);
  e.esAviso = true;
  return e;
}

function conCandado_(accion) {
  const candado = LockService.getScriptLock();
  if (!candado.tryLock(20 * 1000)) throw aviso_('La app está terminando de actualizarse. Probá en unos segundos.');
  try {
    return accion();
  } finally {
    candado.releaseLock();
  }
}

function comoJson_(texto) {
  try { return JSON.parse(texto); } catch (e) { return null; }
}

function redondear_(n) {
  return Math.round(n * 100) / 100;
}

function isoLocal_(ms) {
  return new Date(ms + DESFASE_AR).toISOString().slice(0, 19);
}

function isoUTC_(ms) {
  return new Date(ms).toISOString().slice(0, 19) + 'Z';
}

/** Texto ajeno: corto, en un renglón y sin "=" adelante, para que la planilla no lo tome como fórmula. */
function textoSeguro_(valor) {
  return String(valor === null || valor === undefined ? '' : valor)
    .replace(/\s+/g, ' ').replace(/^[\s=+']+/, '').trim().slice(0, 140);
}

function normalizar_(texto) {
  return String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}
