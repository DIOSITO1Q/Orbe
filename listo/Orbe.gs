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

/* La página. Se genera con herramientas/armar.mjs: no la edites acá. */
const PAGINA_HTML = [
  "<!DOCTYPE html>",
  "<html lang=\"es-AR\">",
  "<head>",
  "<meta charset=\"utf-8\">",
  "<title>Orbe</title>",
  "<style>",
  "  :root {",
  "    color-scheme: light;",
  "    --pagina: #eef1f5; --tarjeta: #ffffff; --hundido: #f3f5f8;",
  "    --tinta: #14181f; --tinta-2: #566072; --linea: #dfe4ea;",
  "    --acento: #1b64be; --sobre-acento: #ffffff;",
  "    --entra: #257de0; --sale: #f47230; --barra: #257de0; --pista: #dbe8f8;",
  "    --mal: #c02c2d; --mal-fondo: #fdeceb; --aviso-fondo: #e6effb;",
  "    --sombra: 0 1px 2px rgba(20,24,31,.05), 0 6px 20px rgba(20,24,31,.05);",
  "  }",
  "  @media (prefers-color-scheme: dark) {",
  "    :root {",
  "      color-scheme: dark;",
  "      --pagina: #0e1115; --tarjeta: #191919; --hundido: #232527;",
  "      --tinta: #efefef; --tinta-2: #a5abb5; --linea: #2d3034;",
  "      --acento: #84b9f3; --sobre-acento: #0e1115;",
  "      --entra: #338ced; --sale: #e76624; --barra: #338ced; --pista: #1b2c42;",
  "      --mal: #f08a8a; --mal-fondo: #35191a; --aviso-fondo: #172638;",
  "      --sombra: none;",
  "    }",
  "  }",
  "  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }",
  "  html { -webkit-text-size-adjust: 100%; }",
  "  body {",
  "    margin: 0; background: var(--pagina); color: var(--tinta);",
  "    font: 16px/1.45 system-ui, Roboto, \"Helvetica Neue\", Arial, sans-serif;",
  "    padding: 0 16px calc(104px + env(safe-area-inset-bottom));",
  "  }",
  "  button, input, select, textarea { font: inherit; color: inherit; }",
  "  button { cursor: pointer; background: none; border: 0; padding: 0; }",
  "  :focus-visible { outline: 2px solid var(--acento); outline-offset: 2px; }",
  "  h1, h2, h3, p { margin: 0; }",
  "  [hidden] { display: none !important; }",
  "  .ancho { max-width: 560px; margin: 0 auto; }",
  "  .num { font-variant-numeric: tabular-nums; }",
  "  .suave { color: var(--tinta-2); }",
  "  .chico { font-size: 14px; }",
  "",
  "  header { padding: 14px 0 6px; }",
  "  .marca { display: flex; align-items: center; gap: 10px; min-height: 44px; }",
  "  .marca svg { width: 26px; height: 26px; flex: none; }",
  "  .marca h1 { font-size: 20px; font-weight: 700; letter-spacing: -.01em; }",
  "  .marca .estado { margin-left: auto; font-size: 14px; color: var(--tinta-2); text-align: right; }",
  "  .redondo { width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; flex: none; }",
  "  .redondo svg { width: 22px; height: 22px; }",
  "  .redondo:disabled { opacity: .3; cursor: default; }",
  "  .girando svg { animation: girar 1.1s linear infinite; }",
  "  @keyframes girar { to { transform: rotate(360deg); } }",
  "",
  "  .mes { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }",
  "  .mes strong { font-size: 18px; font-weight: 650; }",
  "",
  "  .tarjeta { background: var(--tarjeta); border-radius: 20px; padding: 18px; margin-bottom: 12px; box-shadow: var(--sombra); }",
  "  .tarjeta h2 { font-size: 16px; font-weight: 650; margin-bottom: 12px; }",
  "  .cinta { border-radius: 14px; padding: 12px 14px; margin-bottom: 12px; background: var(--aviso-fondo); font-size: 15px; }",
  "  .cinta.mal { background: var(--mal-fondo); }",
  "  .cinta button { color: var(--acento); font-weight: 650; text-decoration: underline; text-underline-offset: 3px; padding: 6px 0; }",
  "  .progreso { height: 6px; border-radius: 3px; background: var(--pista); margin-top: 8px; overflow: hidden; }",
  "  .progreso i { display: block; height: 100%; border-radius: 3px; background: var(--barra); transition: width .4s; }",
  "",
  "  .orbita { position: relative; max-width: 300px; margin: 2px auto 14px; container-type: inline-size; }",
  "  .orbita svg { display: block; width: 100%; }",
  "  .orbita .centro { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 0 40px; }",
  "  .orbita .cifra { font-size: 36px; font-weight: 700; letter-spacing: -.03em; line-height: 1.15; white-space: nowrap; }",
  "  .orbita .centro span { font-size: 14px; color: var(--tinta-2); }",
  "  .dos { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }",
  "  .ficha { background: var(--hundido); border-radius: 14px; padding: 12px; min-width: 0; }",
  "  .ficha .rotulo { display: flex; align-items: center; gap: 7px; font-size: 14px; color: var(--tinta-2); }",
  "  .ficha .valor { font-size: 21px; font-weight: 650; letter-spacing: -.02em; margin-top: 2px; white-space: nowrap; }",
  "  .ficha .delta { font-size: 13px; color: var(--tinta-2); margin-top: 2px; }",
  "  .punto { width: 10px; height: 10px; border-radius: 3px; flex: none; }",
  "  .punto.entra { background: var(--entra); } .punto.sale { background: var(--sale); }",
  "",
  "  .leyenda { display: flex; gap: 16px; font-size: 14px; color: var(--tinta-2); margin: -4px 0 8px; }",
  "  .leyenda span { display: flex; align-items: center; gap: 7px; }",
  "  .columnas { display: block; width: 100%; touch-action: manipulation; }",
  "  .columnas text { fill: var(--tinta-2); font-size: 12px; }",
  "  .columnas .elegido { fill: var(--tinta); font-weight: 650; }",
  "  .columnas .banda { fill: transparent; cursor: pointer; }",
  "  .columnas .banda:focus-visible { outline: none; stroke: var(--acento); stroke-width: 2; }",
  "  .lectura { font-size: 14px; color: var(--tinta-2); margin-top: 6px; }",
  "  .lectura b { color: var(--tinta); font-weight: 650; }",
  "",
  "  .rubro summary { display: block; padding: 8px 0; min-height: 44px; cursor: pointer; list-style: none; }",
  "  .rubro summary::-webkit-details-marker { display: none; }",
  "  .rubro .flecha { display: inline-block; width: 7px; height: 7px; margin: 0 9px 2px 2px; border: solid var(--tinta-2); border-width: 0 2px 2px 0; transform: rotate(-45deg); }",
  "  .rubro[open] .flecha { transform: rotate(45deg); margin-bottom: 4px; }",
  "  .rubro .cosas { list-style: none; margin: 4px 0 6px; padding: 0 0 0 18px; }",
  "  .rubro .cosas li { display: flex; justify-content: space-between; gap: 12px; padding: 7px 0; font-size: 14px; border-top: 1px solid var(--linea); }",
  "  .rubro .cosas li:first-child { border-top: 0; }",
  "  .rubro .cosas span:first-child { min-width: 0; overflow-wrap: anywhere; }",
  "  .rubro .cosas .num { white-space: nowrap; }",
  "  .rubro .vermas { min-height: 44px; margin-left: 18px; color: var(--acento); font-size: 14px; font-weight: 600; }",
  "  .rubro .linea { display: flex; justify-content: space-between; gap: 12px; font-size: 15px; }",
  "  .rubro .linea span:last-child { font-weight: 600; white-space: nowrap; }",
  "  .rubro .via { display: block; height: 8px; margin-top: 5px; }",
  "  .rubro .via i { display: block; height: 100%; min-width: 3px; background: var(--sale); border-radius: 0 4px 4px 0; }",
  "",
  "  .pregunta { padding: 12px 0; border-top: 1px solid var(--linea); }",
  "  .pregunta:last-child { padding-bottom: 0; }",
  "  .pregunta .linea { display: flex; justify-content: space-between; gap: 12px; font-weight: 600; }",
  "  .pregunta .linea b { font-weight: 600; min-width: 0; overflow-wrap: anywhere; }",
  "  .pregunta .linea .num { white-space: nowrap; flex: none; }",
  "  .pregunta .opciones { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }",
  "  .pregunta .chip { background: var(--hundido); box-shadow: none; }",
  "  .pregunta .chip:disabled { opacity: .5; }",
  "",
  "  .datos { list-style: none; margin: 0; padding: 0; }",
  "  .datos li { display: flex; justify-content: space-between; gap: 16px; padding: 10px 0; border-top: 1px solid var(--linea); font-size: 15px; }",
  "  .datos li:first-child { border-top: 0; padding-top: 0; }",
  "  .datos li:last-child { padding-bottom: 0; }",
  "  .datos span:first-child { color: var(--tinta-2); }",
  "  .datos span:last-child { text-align: right; font-weight: 600; max-width: 62%; overflow-wrap: break-word; }",
  "  .datos .suma span { color: var(--tinta); font-weight: 650; }",
  "  .datos .suma span:last-child { font-size: 19px; letter-spacing: -.02em; }",
  "  .datos .suma.mal span:last-child { color: var(--mal); }",
  "  .datos small { display: block; font-weight: 400; color: var(--tinta-2); font-size: 13px; }",
  "",
  "  table { width: 100%; border-collapse: collapse; font-size: 14px; }",
  "  td small { display: block; color: var(--tinta-2); font-size: 12px; font-weight: 400; }",
  "  th { text-align: right; font-weight: 500; color: var(--tinta-2); padding: 0 0 8px; }",
  "  td + td, th + th { padding-left: 10px !important; }",
  "  td { text-align: right; padding: 9px 0; border-top: 1px solid var(--linea); white-space: nowrap; }",
  "  th:first-child, td:first-child { text-align: left; }",
  "  tfoot td { font-weight: 650; }",
  "  /* Para que las cuatro columnas entren sin correr la tabla. */",
  "  @media (max-width: 420px) { table { font-size: 13px; } td small { font-size: 11px; } td + td, th + th { padding-left: 6px !important; } }",
  "",
  "  .filtros { display: flex; gap: 8px; margin: 4px 0 12px; flex-wrap: wrap; }",
  "  .chip { min-height: 40px; padding: 0 15px; border-radius: 20px; background: var(--tarjeta); font-size: 15px; box-shadow: var(--sombra); }",
  "  .chip[aria-pressed=\"true\"] { background: var(--acento); color: var(--sobre-acento); }",
  "  .buscar { width: 100%; min-height: 48px; border: 1px solid var(--linea); border-radius: 14px; background: var(--tarjeta); padding: 0 14px; margin-bottom: 10px; }",
  "  .dia { display: flex; justify-content: space-between; font-size: 14px; color: var(--tinta-2); padding: 14px 4px 6px; }",
  "  .grupo { background: var(--tarjeta); border-radius: 16px; box-shadow: var(--sombra); overflow: hidden; }",
  "  .mov { display: flex; align-items: center; gap: 12px; width: 100%; text-align: left; padding: 12px 14px; min-height: 60px; border-top: 1px solid var(--linea); }",
  "  .mov:first-child { border-top: 0; }",
  "  .mov .que { flex: 1; min-width: 0; }",
  "  .mov .que b { display: block; font-weight: 550; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
  "  .mov .que small { display: block; color: var(--tinta-2); font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
  "  .mov .cuanto { font-weight: 600; white-space: nowrap; }",
  "  .mov.interno .cuanto { color: var(--tinta-2); font-weight: 400; }",
  "",
  "  nav { position: fixed; left: 0; right: 0; bottom: 0; background: var(--tarjeta); border-top: 1px solid var(--linea); padding-bottom: env(safe-area-inset-bottom); z-index: 5; }",
  "  nav .ancho { display: grid; grid-template-columns: repeat(4, 1fr); }",
  "  nav button { min-height: 64px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; font-size: 13px; color: var(--tinta-2); }",
  "  nav button svg { width: 24px; height: 24px; }",
  "  nav button[aria-current=\"page\"] { color: var(--acento); font-weight: 650; }",
  "",
  "  dialog { width: 100%; max-width: 560px; margin: auto auto 0; border: 0; padding: 0; background: var(--tarjeta); color: var(--tinta); border-radius: 22px 22px 0 0; max-height: 92vh; }",
  "  dialog::backdrop { background: rgba(8,11,15,.5); }",
  "  .hoja { padding: 18px 18px calc(20px + env(safe-area-inset-bottom)); }",
  "  .hoja .titulo { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 8px; }",
  "  .hoja h2 { font-size: 19px; font-weight: 650; min-width: 0; overflow-wrap: anywhere; }",
  "  label.campo { display: block; font-size: 14px; color: var(--tinta-2); margin-top: 14px; }",
  "  .campo input, .campo select { display: block; width: 100%; min-height: 50px; margin-top: 5px; padding: 0 14px; border: 1px solid var(--linea); border-radius: 14px; background: var(--hundido); color: var(--tinta); font-size: 16px; }",
  "  .campo input.monto { font-size: 28px; font-weight: 650; min-height: 62px; }",
  "  .tilde { display: flex; gap: 12px; align-items: center; min-height: 48px; margin-top: 8px; font-size: 15px; }",
  "  .tilde input { width: 22px; height: 22px; flex: none; accent-color: var(--acento); }",
  "  .boton { display: flex; align-items: center; justify-content: center; width: 100%; min-height: 52px; border-radius: 16px; background: var(--acento); color: var(--sobre-acento); font-weight: 650; margin-top: 16px; text-decoration: none; }",
  "  .boton.segundo { background: var(--hundido); color: var(--tinta); }",
  "  .boton.peligro { background: none; color: var(--mal); }",
  "  .boton:disabled { opacity: .55; }",
  "  .partido { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; background: var(--hundido); border-radius: 14px; padding: 4px; }",
  "  .partido button { min-height: 44px; border-radius: 11px; }",
  "  .partido button[aria-pressed=\"true\"] { background: var(--tarjeta); font-weight: 650; box-shadow: 0 1px 3px rgba(0,0,0,.14); }",
  "  ol.pasos { margin: 0; padding: 0 0 0 22px; }",
  "  ol.pasos li { padding: 4px 0 4px 4px; }",
  "  a { color: var(--acento); }",
  "",
  "  #aviso { position: fixed; left: 16px; right: 16px; bottom: calc(80px + env(safe-area-inset-bottom)); max-width: 528px; margin: 0 auto; background: var(--tinta); color: var(--tarjeta); padding: 13px 16px; border-radius: 14px; font-size: 15px; z-index: 20; }",
  "  .vacio { text-align: center; padding: 34px 12px; color: var(--tinta-2); }",
  "  #cargando { min-height: 60vh; display: grid; place-items: center; color: var(--tinta-2); }",
  "  @media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }",
  "</style>",
  "</head>",
  "<body>",
  "<div class=\"ancho\">",
  "  <header>",
  "    <div class=\"marca\">",
  "      <svg viewBox=\"0 0 26 26\" aria-hidden=\"true\"><circle cx=\"13\" cy=\"13\" r=\"9.5\" fill=\"none\" stroke=\"var(--entra)\" stroke-width=\"3\"/><circle cx=\"19.7\" cy=\"6.3\" r=\"4.6\" fill=\"var(--sale)\" stroke=\"var(--pagina)\" stroke-width=\"2\"/></svg>",
  "      <h1>Orbe</h1>",
  "      <span class=\"estado\" id=\"estado\" role=\"status\"></span>",
  "      <button class=\"redondo\" id=\"actualizar\" aria-label=\"Actualizar movimientos\" hidden><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 12a8 8 0 1 1-2.6-5.9\"/><path d=\"M20 3v5h-5\"/></svg></button>",
  "    </div>",
  "  </header>",
  "",
  "  <div id=\"cargando\" role=\"status\">Abriendo tus cuentas…</div>",
  "  <div id=\"cintas\"></div>",
  "  <div class=\"mes\" id=\"mes\" hidden>",
  "    <button class=\"redondo\" id=\"antes\" aria-label=\"Mes anterior\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M15 5l-7 7 7 7\"/></svg></button>",
  "    <strong id=\"nombreMes\" aria-live=\"polite\"></strong>",
  "    <button class=\"redondo\" id=\"despues\" aria-label=\"Mes siguiente\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M9 5l7 7-7 7\"/></svg></button>",
  "  </div>",
  "  <div class=\"filtros\" id=\"monedas\" hidden></div>",
  "  <main id=\"vista\"></main>",
  "</div>",
  "",
  "<nav id=\"barra\" hidden><div class=\"ancho\">",
  "  <button data-ir=\"resumen\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\"><path d=\"M5 20v-7M12 20V5M19 20v-10\"/></svg>Resumen</button>",
  "  <button data-ir=\"movimientos\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\"><path d=\"M4 7h16M4 12h16M4 17h10\"/></svg>Movimientos</button>",
  "  <button id=\"cargar\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 8v8M8 12h8\"/></svg>Cargar</button>",
  "  <button data-ir=\"ajustes\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\"><path d=\"M4 8h9M19 8h1M4 16h1M11 16h9\"/><circle cx=\"16\" cy=\"8\" r=\"2.6\"/><circle cx=\"8\" cy=\"16\" r=\"2.6\"/></svg>Ajustes</button>",
  "</div></nav>",
  "",
  "<dialog id=\"dialogo\"></dialog>",
  "<div id=\"aviso\" role=\"alert\" hidden></div>",
  "",
  "<script>",
  "(function () {",
  "  'use strict';",
  "  var PANEL_MP = 'https://www.mercadopago.com.ar/developers/panel/app';",
  "  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];",
  "  var DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];",
  "  var CUENTAS = ['Efectivo', 'BBVA', 'ARQ (DolarApp)', 'Otra cuenta'];",
  "  var ENTRE_CUENTAS = 'Entre mis cuentas';",
  "  var ME_DEVOLVIERON = 'Me devolvieron un gasto';",
  "  var SUELDO = 'Sueldo';",
  "",
  "  // La página que se instala como aplicación. Solo ella y Google pueden mostrar Orbe adentro.",
  "  var INSTALAR = 'https://diosito1q.github.io';",
  "  var GUIA = 'https://github.com/DIOSITO1Q/Orbe/blob/claude/project-thread-ie3hez/INSTALAR.md';",
  "  var PERMITIDOS = /^(null|https:\\/\\/(script\\.google\\.com|[\\w.-]+\\.googleusercontent\\.com|diosito1q\\.github\\.io))$/;",
  "  var donde = [].slice.call(location.ancestorOrigins || []);",
  "  // La aplicación de Android deja acá lo suyo. En Google no existe.",
  "  var celular = window.ORBE_CELULAR || null;",
  "  var instalada = Boolean(celular) || donde.indexOf(INSTALAR) >= 0;",
  "  var APLICACION = 'https://github.com/DIOSITO1Q/Orbe/raw/HEAD/listo/Orbe.apk';",
  "",
  "  var datos = null;",
  "  var ver = { pagina: 'resumen', mes: '', moneda: 'ARS', filtro: 'todo', texto: '', rubro: '', limite: 150 };",
  "  var reloj = null;",
  "  var faltaRecargar = false;",
  "  var novedad = null;",
  "",
  "  /* ---------------------------------------------------------- Herramientas */",
  "",
  "  function $(id) { return document.getElementById(id); }",
  "",
  "  // Todo texto entra como texto, nunca como HTML: los nombres vienen de terceros.",
  "  function el(nombre, atributos) {",
  "    var svg = /^(svg|g|path|circle|rect|line|text)$/.test(nombre);",
  "    var e = svg ? document.createElementNS('http://www.w3.org/2000/svg', nombre) : document.createElement(nombre);",
  "    Object.keys(atributos || {}).forEach(function (k) {",
  "      var v = atributos[k];",
  "      if (k === 'al') Object.keys(v).forEach(function (ev) { e.addEventListener(ev, v[ev]); });",
  "      else if (v === true) e.setAttribute(k, '');",
  "      else if (v !== false && v !== null && v !== undefined) e.setAttribute(k, v);",
  "    });",
  "    for (var i = 2; i < arguments.length; i++) agregar(e, arguments[i]);",
  "    return e;",
  "  }",
  "  function agregar(e, hijo) {",
  "    if (Array.isArray(hijo)) hijo.forEach(function (h) { agregar(e, h); });",
  "    else if (hijo !== null && hijo !== undefined && hijo !== false) e.appendChild(hijo.nodeType ? hijo : document.createTextNode(String(hijo)));",
  "  }",
  "",
  "  function servidor(funcion, argumento) {",
  "    return new Promise(function (bien, mal) {",
  "      google.script.run",
  "        .withSuccessHandler(function (texto) {",
  "          var r = JSON.parse(texto);",
  "          if (r.ok) bien(r.datos); else mal(new Error(r.mensaje));",
  "        })",
  "        .withFailureHandler(function () { mal(new Error('No pude conectarme. Fijate si tenés internet y probá de nuevo.')); })[funcion](argumento);",
  "    });",
  "  }",
  "",
  "  var ocultar = null;",
  "  function avisar(mensaje) {",
  "    clearTimeout(ocultar);",
  "    $('aviso').textContent = mensaje;",
  "    $('aviso').hidden = false;",
  "    ocultar = setTimeout(function () { $('aviso').hidden = true; }, 5000);",
  "  }",
  "",
  "  function plata(n, moneda, centavos) {",
  "    var decimales = centavos || (moneda || ver.moneda) === 'USD' ? 2 : 0;",
  "    var t = Math.abs(n).toLocaleString('es-AR', { minimumFractionDigits: decimales, maximumFractionDigits: decimales });",
  "    var cero = Number(Math.abs(n).toFixed(decimales)) === 0;",
  "    return (n < 0 && !cero ? '−' : '') + ((moneda || ver.moneda) === 'USD' ? 'US$\\u00a0' : '$\\u00a0') + t;",
  "  }",
  "  function plataCorta(n) {",
  "    if (n >= 1e6) return (n / 1e6).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' M';",
  "    if (n >= 1e4) return Math.round(n / 1e3).toLocaleString('es-AR') + ' mil';",
  "    return n.toLocaleString('es-AR', { maximumFractionDigits: 0 });",
  "  }",
  "  function mayuscula(t) { return t.charAt(0).toUpperCase() + t.slice(1); }",
  "  function nombreMes(mes) {",
  "    var p = mes.split('-');",
  "    return mayuscula(MESES[p[1] - 1]) + ' ' + p[0];",
  "  }",
  "  function sumarMes(mes, n) {",
  "    var p = mes.split('-');",
  "    return new Date(Date.UTC(+p[0], +p[1] - 1 + n, 1)).toISOString().slice(0, 7);",
  "  }",
  "  function diasDelMes(mes) {",
  "    var p = mes.split('-');",
  "    return new Date(Date.UTC(+p[0], +p[1], 0)).getUTCDate();",
  "  }",
  "  function nombreDia(fecha) {",
  "    var d = new Date(fecha.slice(0, 10) + 'T00:00:00Z');",
  "    var hoy = datos.ahora.slice(0, 10);",
  "    var ayer = new Date(new Date(hoy + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10);",
  "    if (fecha.slice(0, 10) === hoy) return 'Hoy';",
  "    if (fecha.slice(0, 10) === ayer) return 'Ayer';",
  "    return mayuscula(DIAS[d.getUTCDay()]) + ' ' + d.getUTCDate() + ' de ' + MESES[d.getUTCMonth()];",
  "  }",
  "  function haceCuanto(ms) {",
  "    var min = Math.max(0, Math.round((Date.now() - ms) / 6e4));",
  "    if (min < 2) return 'Al día';",
  "    if (min < 60) return 'Hace ' + min + ' min';",
  "    var h = Math.round(min / 60);",
  "    return h < 24 ? 'Hace ' + h + ' h' : 'Hace ' + Math.round(h / 24) + (Math.round(h / 24) === 1 ? ' día' : ' días');",
  "  }",
  "",
  "  /* --------------------------------------------------------------- Cuentas */",
  "",
  "  function mesActual() { return datos.ahora.slice(0, 7); }",
  "",
  "  function delMes(mes, hastaDia) {",
  "    return datos.movimientos.filter(function (m) {",
  "      return m.moneda === ver.moneda && m.fecha.slice(0, 7) === mes && (!hastaDia || +m.fecha.slice(8, 10) <= hastaDia);",
  "    });",
  "  }",
  "",
  "  function rubroDe(m) { return m.rubro || m.categoria; }",
  "  function costo(m) { return -m.monto - (m.devuelto || 0); }",
  "",
  "  function resumir(lista) {",
  "    var r = { entro: 0, gasto: 0, sueldo: 0, ganancia: 0, presto: 0, cobro: 0, debian: 0, cantidad: 0, entradas: {}, rubros: {}, cosas: {}, dias: {}, mayor: null };",
  "    lista.forEach(function (m) {",
  "      if (m.clase === 'interno') return;",
  "      r.cantidad++;",
  "      if (m.clase === 'prestamo') {",
  "        if (m.monto < 0) { r.presto -= m.monto; return; }",
  "        // De lo que te devuelven, solo es tuyo de verdad lo que supera a lo que prestaste.",
  "        var gano = m.ganancia || 0;",
  "        r.cobro += m.monto;",
  "        if (!m.sinOrigen) r.debian += m.monto - gano;",
  "        r.ganancia += gano;",
  "        r.entro += gano;",
  "        return;",
  "      }",
  "      if (m.clase === 'ingreso') {",
  "        r.entro += m.monto;",
  "        if (m.categoria === SUELDO) r.sueldo += m.monto;",
  "        else r.entradas[m.categoria] = (r.entradas[m.categoria] || 0) + m.monto;",
  "        return;",
  "      }",
  "      var rubro = rubroDe(m), cosas = r.cosas[rubro] = r.cosas[rubro] || {}, nombre = m.compra || m.titulo;",
  "      r.gasto -= m.monto;",
  "      r.rubros[rubro] = (r.rubros[rubro] || 0) - m.monto;",
  "      cosas[nombre] = cosas[nombre] || { total: 0, veces: 0 };",
  "      cosas[nombre].total -= m.monto;",
  "      if (m.monto < 0) cosas[nombre].veces++;",
  "      // Lo que te devolvieron de una compra ya se descuenta en la compra misma.",
  "      if (m.rubro) return;",
  "      var dia = m.fecha.slice(0, 10);",
  "      r.dias[dia] = (r.dias[dia] || 0) + costo(m);",
  "      if (m.monto < 0 && (!r.mayor || costo(m) > costo(r.mayor))) r.mayor = m;",
  "    });",
  "    r.resultado = r.entro - r.gasto;",
  "    return r;",
  "  }",
  "",
  "  function comparar(ahora, antes, conQue) {",
  "    if (!(antes > 0) || !(ahora > 0)) return null;",
  "    var p = Math.round((ahora - antes) / antes * 100);",
  "    if (Math.abs(p) > 999) return null;",
  "    if (p === 0) return 'Igual que ' + conQue;",
  "    return Math.abs(p) + '% ' + (p > 0 ? 'más' : 'menos') + ' que ' + conQue;",
  "  }",
  "",
  "  function primerMes() {",
  "    return datos.movimientos.reduce(function (a, m) {",
  "      return m.moneda === ver.moneda && m.fecha.slice(0, 7) < a ? m.fecha.slice(0, 7) : a;",
  "    }, mesActual());",
  "  }",
  "",
  "  /* --------------------------------------------------------------- Dibujar */",
  "",
  "  function dibujar() {",
  "    var e = datos.estado;",
  "    var bienvenida = !e.conectado && !datos.movimientos.length && ver.pagina !== 'ajustes';",
  "    $('cargando').hidden = true;",
  "    $('barra').hidden = false;",
  "    $('mes').hidden = bienvenida || ver.pagina === 'ajustes';",
  "    $('nombreMes').textContent = nombreMes(ver.mes);",
  "    $('antes').disabled = ver.mes <= primerMes();",
  "    $('despues').disabled = ver.mes >= mesActual();",
  "    $('actualizar').hidden = !e.conectado;",
  "    $('actualizar').disabled = false;",
  "    $('actualizar').classList.toggle('girando', e.trabajando && !e.error);",
  "    $('estado').textContent = !e.conectado ? '' : e.trabajando && !e.error ? 'Actualizando…' : e.hasta ? haceCuanto(e.hasta) : '';",
  "    document.querySelectorAll('nav [data-ir]').forEach(function (b) {",
  "      if (b.dataset.ir === ver.pagina) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');",
  "    });",
  "    dibujarMonedas(bienvenida);",
  "    $('cintas').replaceChildren.apply($('cintas'), cintas());",
  "    var paginas = { resumen: vistaResumen, movimientos: vistaMovimientos, ajustes: vistaAjustes };",
  "    $('vista').replaceChildren.apply($('vista'), (bienvenida ? vistaBienvenida() : paginas[ver.pagina]()).filter(Boolean));",
  "  }",
  "",
  "  function dibujarMonedas(ocultas) {",
  "    var hay = {};",
  "    datos.movimientos.forEach(function (m) { hay[m.moneda] = true; });",
  "    var varias = hay.ARS && hay.USD;",
  "    if (!varias) ver.moneda = hay.USD && !hay.ARS ? 'USD' : 'ARS';",
  "    $('monedas').hidden = !varias || ocultas || ver.pagina === 'ajustes';",
  "    $('monedas').replaceChildren.apply($('monedas'), [['ARS', 'Pesos'], ['USD', 'Dólares']].map(function (p) {",
  "      return el('button', { 'class': 'chip', 'aria-pressed': String(ver.moneda === p[0]), al: { click: function () { ver.moneda = p[0]; dibujar(); } } }, p[1]);",
  "    }));",
  "  }",
  "",
  "  function cintas() {",
  "    var e = datos.estado, lista = [];",
  "    if (e.error) {",
  "      lista.push(el('div', { 'class': 'cinta mal' }, el('p', {}, e.error),",
  "        e.claveMala",
  "          ? el('button', { al: { click: function () { ir('ajustes'); } } }, 'Ir a Ajustes')",
  "          : el('button', { al: { click: actualizar } }, 'Probar ahora')));",
  "    } else if (e.trabajando && e.total > 2) {",
  "      lista.push(el('div', { 'class': 'cinta' },",
  "        el('p', {}, e.listos < e.total",
  "          ? (e.listos ? 'Trayendo tu historia de Mercado Pago: ' + e.listos + ' de ' + e.total + ' meses.' : 'Mercado Pago está preparando tus movimientos' + (e.esperaDesde && Date.now() - e.esperaDesde > 9e4 ? ', desde hace ' + Math.round((Date.now() - e.esperaDesde) / 6e4) + ' min.' : '.'))",
  "          : 'Poniendo nombre a los pagos.'),",
  "        el('div', { 'class': 'progreso' }, el('i', { style: 'width:' + Math.max(4, e.listos / e.total * 100) + '%' })),",
  "        el('p', { 'class': 'chico suave', style: 'margin-top:8px' }, celular ? 'Dejá la app abierta. Si la cerrás, sigue cuando vuelvas.' : 'Podés cerrar la app. Sigue sola.')));",
  "    }",
  "    return lista;",
  "  }",
  "",
  "  function vistaBienvenida() {",
  "    return [",
  "      el('section', { 'class': 'tarjeta' },",
  "        el('h2', { style: 'font-size:22px' }, 'Conectá tu Mercado Pago'),",
  "        el('p', { 'class': 'suave' }, 'Una sola vez. Después los movimientos llegan solos y acá ves cuánto entra, cuánto gastás y cuánto te queda.'),",
  "        el('button', { 'class': 'boton', al: { click: function () { ir('ajustes'); } } }, 'Conectar'),",
  "        el('button', { 'class': 'boton segundo', style: 'margin-top:10px', al: { click: abrirCarga } }, 'Cargar un gasto a mano'),",
  "        celular && el('button', { 'class': 'boton segundo', style: 'margin-top:10px', al: { click: traerCopia } }, 'Traer una copia')),",
  "    ];",
  "  }",
  "",
  "  function vistaResumen() {",
  "    var actual = ver.mes === mesActual();",
  "    var hoy = +datos.ahora.slice(8, 10);",
  "    var r = resumir(delMes(ver.mes));",
  "    var previo = resumir(delMes(sumarMes(ver.mes, -1), actual ? hoy : 0));",
  "    var conQue = actual ? 'a esta altura de ' + MESES[+sumarMes(ver.mes, -1).slice(5) - 1] : 'en ' + MESES[+sumarMes(ver.mes, -1).slice(5) - 1];",
  "    return [",
  "      tarjetaCopia(),",
  "      tarjetaResultado(r, previo, conQue, actual),",
  "      tarjetaSueldo(r, actual),",
  "      tarjetaRubros(r),",
  "      tarjetaPreguntas(),",
  "      tarjetaMeses(),",
  "      tarjetaPrestamos(r),",
  "      tarjetaDatos(r, actual, hoy),",
  "      tarjetaTabla(),",
  "    ];",
  "  }",
  "",
  "  /** En el celular, sin lo que ya se corrigió en la PC los totales no dan igual. */",
  "  function tarjetaCopia() {",
  "    if (!celular || datos.movimientos.some(function (m) { return !m.automatica && !m.manual; })) return null;",
  "    return el('section', { 'class': 'tarjeta' },",
  "      el('h2', {}, 'Falta traer tu copia'),",
  "      el('p', { 'class': 'suave' }, 'Si ya usabas Orbe en la PC, traé la copia de tus datos. Ahí está lo que ya aclaraste: tu sueldo, los préstamos y tus otras cuentas. Sin eso, lo que entró y lo que gastaste puede dar de más.'),",
  "      el('button', { 'class': 'boton', al: { click: traerCopia } }, 'Traer una copia'));",
  "  }",
  "",
  "  function tarjetaResultado(r, previo, conQue, actual) {",
  "    var parte = r.entro > 0 ? r.gasto / r.entro : (r.gasto > 0 ? 2 : 0);",
  "    var pasado = parte > 1;",
  "    var largo = 2 * Math.PI * 104;",
  "    var dibujo = Math.max(0, Math.min(1, parte)) * largo;",
  "    var corte = parte > 0.01 && parte < 0.99 ? 3 : 0;",
  "    // El anillo entero es lo que entró; la parte naranja es lo que ya se gastó.",
  "    var arco = function (desde, hasta, color) {",
  "      return hasta - desde > corte && el('circle', { cx: 120, cy: 120, r: 104, fill: 'none', stroke: color, 'stroke-width': 14, 'stroke-dasharray': (hasta - desde - corte) + ' ' + largo, 'stroke-dashoffset': -(desde + corte / 2), transform: 'rotate(-90 120 120)' });",
  "    };",
  "    var texto = r.entro > 0",
  "      ? (pasado ? 'Gastaste más de lo que entró' : 'Gastaste el ' + Math.round(parte * 100) + '% de lo que entró')",
  "      : (r.gasto > 0 ? 'Este mes no entró plata' : 'Sin movimientos este mes');",
  "    var cifra = plata(r.resultado);",
  "    return el('section', { 'class': 'tarjeta', 'aria-label': 'Resultado del mes' },",
  "      el('div', { 'class': 'orbita' },",
  "        el('svg', { viewBox: '0 0 240 240', 'aria-hidden': 'true' },",
  "          pasado ? arco(0, largo, 'var(--mal)')",
  "            : r.entro > 0 ? [arco(0, dibujo, 'var(--sale)'), arco(dibujo, largo, 'var(--entra)')]",
  "            : arco(0, largo, 'var(--linea)')),",
  "        el('div', { 'class': 'centro' },",
  "          el('span', {}, r.resultado < 0 ? (actual ? 'Vas perdiendo' : 'Perdiste') : (actual ? 'Te quedan' : 'Te quedaron')),",
  "          el('strong', { 'class': 'cifra', style: 'font-size:min(36px,' + Math.floor(1450 / cifra.length) / 10 + 'cqw)' }, cifra),",
  "          el('span', {}, texto))),",
  "      el('div', { 'class': 'dos' },",
  "        ficha('entra', 'Entró', r.entro, comparar(r.entro, previo.entro, conQue)),",
  "        ficha('sale', 'Gastaste', r.gasto, comparar(r.gasto, previo.gasto, conQue))));",
  "  }",
  "",
  "  function ficha(clase, rotulo, valor, delta) {",
  "    return el('div', { 'class': 'ficha' },",
  "      el('div', { 'class': 'rotulo' }, el('i', { 'class': 'punto ' + clase }), rotulo),",
  "      el('div', { 'class': 'valor', style: plata(valor).length > 12 ? 'font-size:15px' : null }, plata(valor)),",
  "      delta && el('div', { 'class': 'delta' }, delta));",
  "  }",
  "",
  "  function renglon(nombre, valor, nota, clase) {",
  "    return el('li', { 'class': clase }, el('span', {}, nombre), el('span', { 'class': 'num' }, valor, nota && el('small', {}, nota)));",
  "  }",
  "",
  "  /** El sueldo contra los gastos, y aparte lo demás que entró. La última línea es la misma del anillo. */",
  "  function tarjetaSueldo(r, actual) {",
  "    if (!r.entro && !r.gasto) return null;",
  "    var resto = r.sueldo - r.gasto, mes = MESES[+ver.mes.slice(5) - 1];",
  "    var otras = Object.keys(r.entradas).map(function (k) { return [k, r.entradas[k]]; })",
  "      .filter(function (p) { return p[1] >= 0.5; }).sort(function (a, b) { return b[1] - a[1]; });",
  "    var sobra = actual ? 'Te queda del sueldo' : 'Te quedó del sueldo', falta = 'Gastaste más que el sueldo';",
  "    return el('section', { 'class': 'tarjeta' },",
  "      el('h2', {}, r.sueldo ? 'Tu sueldo de ' + mes : 'Qué entró en ' + mes),",
  "      el('ul', { 'class': 'datos' },",
  "        r.sueldo > 0 && [",
  "          renglon('Cobraste', plata(r.sueldo)),",
  "          renglon('Gastaste', plata(-r.gasto)),",
  "          renglon(resto < 0 ? falta : sobra, plata(resto), resto >= 0 && 'el ' + Math.round(resto / r.sueldo * 100) + '% de lo que cobraste', 'suma' + (resto < 0 ? ' mal' : '')),",
  "        ],",
  "        r.ganancia > 0 && renglon('Ganaste con préstamos', '+' + plata(r.ganancia), 'ya descontado lo que habías prestado'),",
  "        otras.map(function (p) { return renglon(p[0], '+' + plata(p[1])); }),",
  "        !r.sueldo && renglon('Gastaste', plata(-r.gasto)),",
  "        (!r.sueldo || r.ganancia > 0 || otras.length > 0) && renglon(r.resultado < 0 ? 'En total, perdiste' : actual ? 'En total te queda' : 'En total te quedó', plata(r.resultado), null, 'suma' + (r.resultado < 0 ? ' mal' : ''))));",
  "  }",
  "",
  "  function escala(maximo) {",
  "    if (!(maximo > 0)) return { paso: 1, tope: 1 };",
  "    var crudo = maximo / 3, base = Math.pow(10, Math.floor(Math.log10(crudo)));",
  "    var paso = [1, 2, 2.5, 5, 10].map(function (k) { return k * base; }).filter(function (p) { return p >= crudo; })[0];",
  "    return { paso: paso, tope: Math.ceil(maximo / paso) * paso };",
  "  }",
  "",
  "  function tarjetaMeses() {",
  "    var ultimo = ver.mes < sumarMes(mesActual(), -5) ? sumarMes(ver.mes, 5) : mesActual();",
  "    var meses = [];",
  "    for (var n = 5; n >= 0; n--) meses.push(sumarMes(ultimo, -n));",
  "    var filas = meses.map(function (m) { var r = resumir(delMes(m)); r.mes = m; return r; });",
  "    var maximo = Math.max.apply(null, filas.map(function (r) { return Math.max(r.entro, r.gasto); }));",
  "    if (!(maximo > 0)) return null;",
  "",
  "    var W = 340, H = 180, izq = 54, arriba = 8, piso = 152;",
  "    var eje = escala(maximo);",
  "    var y = function (v) { return piso - Math.max(0, v) / eje.tope * (piso - arriba); };",
  "    var ancho = (W - izq) / 6, barra = 16;",
  "    var svg = el('svg', { 'class': 'columnas', viewBox: '0 0 ' + W + ' ' + H, role: 'group', 'aria-label': 'Entradas y gastos de los últimos seis meses' });",
  "    for (var v = 0; v <= eje.tope + eje.paso / 2; v += eje.paso) {",
  "      agregar(svg, el('line', { x1: izq, x2: W, y1: y(v), y2: y(v), stroke: 'var(--linea)', 'stroke-width': 1 }));",
  "      agregar(svg, el('text', { x: izq - 6, y: y(v) + 4, 'text-anchor': 'end' }, plataCorta(v)));",
  "    }",
  "    var lectura = el('p', { 'class': 'lectura', 'aria-live': 'polite' });",
  "    filas.forEach(function (r, i) {",
  "      var centro = izq + ancho * i + ancho / 2;",
  "      var elegido = r.mes === ver.mes;",
  "      agregar(svg, columna(centro - barra - 1, barra, y(r.entro), piso, 'var(--entra)', elegido));",
  "      agregar(svg, columna(centro + 1, barra, y(r.gasto), piso, 'var(--sale)', elegido));",
  "      agregar(svg, el('text', { x: centro, y: piso + 18, 'text-anchor': 'middle', 'class': elegido ? 'elegido' : null }, MESES[+r.mes.slice(5) - 1].slice(0, 3)));",
  "      var leer = function () { lectura.replaceChildren(el('b', {}, nombreMes(r.mes)), ': entró ' + plata(r.entro) + ', gastaste ' + plata(r.gasto) + '.'); };",
  "      var elegir = function () { ver.mes = r.mes; dibujar(); };",
  "      agregar(svg, el('rect', {",
  "        'class': 'banda', x: izq + ancho * i + 1, y: 1, width: ancho - 2, height: H - 2, rx: 8, tabindex: 0, role: 'button',",
  "        'aria-label': nombreMes(r.mes) + ', entró ' + plata(r.entro) + ', gastaste ' + plata(r.gasto),",
  "        al: { click: elegir, mouseenter: leer, focus: leer, keydown: function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); elegir(); } } },",
  "      }));",
  "      if (elegido) leer();",
  "    });",
  "    return el('section', { 'class': 'tarjeta' },",
  "      el('h2', {}, 'Mes a mes'),",
  "      el('div', { 'class': 'leyenda' },",
  "        el('span', {}, el('i', { 'class': 'punto entra' }), 'Entró'),",
  "        el('span', {}, el('i', { 'class': 'punto sale' }), 'Gastaste')),",
  "      svg, lectura);",
  "  }",
  "",
  "  function columna(x, ancho, y, piso, color, elegido) {",
  "    var alto = piso - y;",
  "    if (alto < 0.5) return null;",
  "    var r = Math.min(4, alto);",
  "    return el('path', {",
  "      d: 'M' + x + ' ' + piso + 'V' + (y + r) + 'q0 ' + -r + ' ' + r + ' ' + -r + 'h' + (ancho - 2 * r) + 'q' + r + ' 0 ' + r + ' ' + r + 'V' + piso + 'Z',",
  "      fill: color, opacity: elegido ? 1 : 0.55,",
  "    });",
  "  }",
  "",
  "  function tarjetaRubros(r) {",
  "    var lista = Object.keys(r.rubros).map(function (k) { return [k, r.rubros[k]]; })",
  "      .filter(function (p) { return p[1] > 0.5; }).sort(function (a, b) { return b[1] - a[1]; });",
  "    if (!lista.length) return null;",
  "    var total = lista.reduce(function (s, p) { return s + p[1]; }, 0);",
  "    var suelto = r.rubros[ME_DEVOLVIERON];",
  "    return el('section', { 'class': 'tarjeta' },",
  "      el('h2', {}, 'En qué se fue'),",
  "      el('p', { 'class': 'suave chico', style: 'margin:-8px 0 4px' }, 'Tocá una categoría para ver el detalle.'),",
  "      lista.map(function (p) {",
  "        var cosas = Object.keys(r.cosas[p[0]]).map(function (k) { return [k, r.cosas[p[0]][k]]; })",
  "          .filter(function (c) { return c[1].total >= 0.5; }).sort(function (a, b) { return b[1].total - a[1].total; });",
  "        var otras = cosas.slice(6), suma = otras.reduce(function (s, c) { return s + c[1].total; }, 0);",
  "        return el('details', { 'class': 'rubro' },",
  "          el('summary', {},",
  "            el('span', { 'class': 'linea' }, el('span', {}, el('i', { 'class': 'flecha' }), p[0], el('span', { 'class': 'suave' }, '  ' + Math.round(p[1] / total * 100) + '%')), el('span', { 'class': 'num' }, plata(p[1]))),",
  "            el('span', { 'class': 'via' }, el('i', { style: 'width:' + p[1] / lista[0][1] * 100 + '%' }))),",
  "          el('ul', { 'class': 'cosas' },",
  "            cosas.slice(0, 6).map(function (c) { return el('li', {}, el('span', {}, c[0].replace(/^Transferencia a la cuenta/, 'Cuenta'), c[1].veces > 1 && el('span', { 'class': 'suave' }, '  ' + c[1].veces + ' veces')), el('span', { 'class': 'num' }, plata(c[1].total))); }),",
  "            otras.length > 0 && el('li', { 'class': 'suave' }, el('span', {}, 'Otros ' + otras.length), el('span', { 'class': 'num' }, plata(suma)))),",
  "          p[0] === 'Transferencias' && el('p', { 'class': 'suave chico', style: 'padding:0 0 4px 18px' }, 'Mercado Pago no siempre dice a quién fueron. Entrá a una para ponerle la categoría que va.'),",
  "          el('button', { 'class': 'vermas', al: { click: function () { ver.rubro = p[0]; ver.filtro = 'todo'; ver.texto = ''; ir('movimientos'); } } }, 'Ver los movimientos'));",
  "      }),",
  "      suelto < 0 && el('p', { 'class': 'suave chico', style: 'margin-top:12px' }, 'Además te devolvieron ' + plata(-suelto) + ' de gastos. Ya está descontado del total.'));",
  "  }",
  "",
  "  /** Lo que solo puede saber quien movió la plata. Se contesta con un toque. */",
  "  function tarjetaPreguntas() {",
  "    var dudas = datos.movimientos.filter(function (m) { return m.dudosa && m.moneda === ver.moneda; })",
  "      .sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; });",
  "    if (!dudas.length) return null;",
  "    return el('section', { 'class': 'tarjeta' },",
  "      el('h2', {}, '¿Qué fueron estos movimientos?'),",
  "      el('p', { 'class': 'suave chico', style: 'margin:-8px 0 4px' }, 'Mercado Pago no lo dice. Contestá una vez y queda guardado.'),",
  "      dudas.slice(0, 3).map(function (m) { return pregunta(m, dudas); }),",
  "      dudas.length > 3 && el('p', { 'class': 'suave chico', style: 'margin-top:12px' }, dudas.length === 4 ? 'Queda 1 más.' : 'Quedan ' + (dudas.length - 3) + ' más.'));",
  "  }",
  "",
  "  function pregunta(m, dudas) {",
  "    var c = datos.categorias, entra = m.monto > 0;",
  "    var iguales = !m.conNombre ? 0 : dudas.filter(function (o) { return o.titulo === m.titulo && (o.monto > 0) === entra; }).length - 1;",
  "    var todas = el('input', { type: 'checkbox' });",
  "    var opciones = m.sinConfirmar",
  "      ? [['Una factura', 'Servicios y casa'], ['Una compra', 'Compras'], ['Una salida', 'Comida y salidas'], ['Otro gasto', 'Otros gastos']]",
  "      : entra",
  "      ? [['Mi sueldo', 'Sueldo'], ['Me devolvieron un préstamo', c.prestamo[0]], ['Era plata mía', ENTRE_CUENTAS], ['Otro ingreso', 'Transferencias recibidas']]",
  "      : [['Un gasto', 'Transferencias'], ['Un préstamo', c.prestamo[0]], ['Me la pasé a otra cuenta', ENTRE_CUENTAS]];",
  "    var botones = opciones.map(function (o) {",
  "      return el('button', { 'class': 'chip', al: { click: function () {",
  "        botones.forEach(function (b) { b.disabled = true; });",
  "        servidor('apiEditar', { id: m.id, categoria: o[1], nota: m.nota, siempre: todas.checked }).then(function () {",
  "          avisar('Guardado.');",
  "          return recargar();",
  "        }).catch(function (e) { botones.forEach(function (b) { b.disabled = false; }); avisar(e.message); });",
  "      } } }, o[0]);",
  "    });",
  "    return el('div', { 'class': 'pregunta' },",
  "      el('div', { 'class': 'linea' }, el('b', {}, m.titulo), el('b', { 'class': 'num' }, (entra ? '+' : '') + plata(m.monto, m.moneda))),",
  "      el('p', { 'class': 'suave chico' }, nombreDia(m.fecha) + ', ' + m.fecha.slice(11, 16) + (m.detalle && m.detalle !== m.titulo ? ' · ' + m.detalle : '')),",
  "      iguales > 0 && el('label', { 'class': 'tilde' }, todas, entra ? 'Igual para todo lo que llegue de ahí' : 'Igual para todo lo que mande ahí'),",
  "      el('div', { 'class': 'opciones' }, botones));",
  "  }",
  "",
  "  function tarjetaPrestamos(r) {",
  "    var todos = datos.movimientos.filter(function (m) { return m.clase === 'prestamo' && m.moneda === ver.moneda; })",
  "      .sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; });",
  "    if (!todos.length) return null;",
  "    var t = resumir(todos);",
  "    return el('section', { 'class': 'tarjeta' },",
  "      el('h2', {}, 'Préstamos'),",
  "      el('p', { 'class': 'suave chico', style: 'margin:-8px 0 8px' }, 'Prestar no es un gasto. De lo que te devuelven se descuenta lo que diste, y solo lo que sobra es ganancia.'),",
  "      el('ul', { 'class': 'datos' },",
  "        renglon('Prestaste este mes', plata(r.presto)),",
  "        renglon('Te devolvieron este mes', plata(r.cobro)),",
  "        renglon('Ganaste este mes', plata(r.ganancia)),",
  "        renglon('Todavía te deben', plata(Math.max(0, t.presto - t.debian)), 'de lo que prestaste, sin la ganancia', 'suma'),",
  "        renglon('Ganaste en total', plata(t.ganancia), 'desde ' + nombreMes(primerMes()).toLowerCase())),",
  "      el('h3', { 'class': 'dia', style: 'font-weight:500' }, 'Los últimos. Tocá uno si no fue un préstamo.'),",
  "      el('div', { 'class': 'grupo' }, todos.slice(0, 8).map(function (m) { return filaMovimiento(m, nombreDia(m.fecha)); })));",
  "  }",
  "",
  "  function tarjetaDatos(r, actual, hoy) {",
  "    if (!r.cantidad && datos.estado.saldo === null) return null;",
  "    var filas = [];",
  "    var dato = function (nombre, valor, nota) { filas.push(el('li', {}, el('span', {}, nombre), el('span', {}, valor, nota && el('small', {}, nota)))); };",
  "    var dias = actual ? hoy : diasDelMes(ver.mes);",
  "    if (actual && ver.moneda === 'ARS' && datos.estado.saldo !== null) {",
  "      var reserva = datos.movimientos.reduce(function (s, m) { return m.reserva ? s - m.monto : s; }, 0);",
  "      if (reserva > 0) dato('En tu reserva', plata(reserva));",
  "      dato('Saldo en Mercado Pago', plata(datos.estado.saldo), (reserva > 0 ? 'sin la reserva, ' : '') + 'al ' + (+datos.estado.saldoFecha.slice(8, 10)) + '/' + (+datos.estado.saldoFecha.slice(5, 7)) + ', ' + datos.estado.saldoFecha.slice(11, 16));",
  "    }",
  "    if (r.gasto > 0) {",
  "      dato('Gasto promedio por día', plata(r.gasto / dias));",
  "      if (actual && hoy >= 5 && hoy < diasDelMes(ver.mes)) dato('A este ritmo cerrás el mes en', plata(r.gasto / hoy * diasDelMes(ver.mes)), 'de gasto');",
  "    }",
  "    if (r.mayor) dato('Tu gasto más grande', plata(costo(r.mayor)), r.mayor.titulo);",
  "    var dia = Object.keys(r.dias).sort(function (a, b) { return r.dias[b] - r.dias[a]; })[0];",
  "    if (dia && r.dias[dia] > 0) dato('El día que más gastaste', nombreDia(dia), plata(r.dias[dia]));",
  "    if (r.entro > 0 && r.resultado > 0) dato('Ahorro del mes', Math.round(r.resultado / r.entro * 100) + '%', 'de lo que entró');",
  "    if (r.cantidad) dato('Movimientos', r.cantidad);",
  "    return el('section', { 'class': 'tarjeta' }, el('h2', {}, 'Otros números'), el('ul', { 'class': 'datos' }, filas));",
  "  }",
  "",
  "  function tarjetaTabla() {",
  "    var filas = [], total = { sueldo: 0, entro: 0, gasto: 0 }, desde = primerMes();",
  "    for (var mes = mesActual(), n = 0; n < 12 && mes >= desde; n++, mes = sumarMes(mes, -1)) {",
  "      var r = resumir(delMes(mes));",
  "      total.sueldo += r.sueldo; total.entro += r.entro; total.gasto += r.gasto;",
  "      filas.push([mes, r]);",
  "    }",
  "    if (filas.length < 2) return null;",
  "    var corta = function (n) { return plata(Math.round(n)).replace(/(US)?\\$\\u00a0/, '').replace(/,00$/, ''); };",
  "    var celda = function (n, sueldo) { return el('td', { 'class': 'num' }, corta(n), sueldo > 0 && el('small', {}, 'sueldo ' + corta(sueldo))); };",
  "    return el('section', { 'class': 'tarjeta' },",
  "      el('h2', {}, 'Total de los últimos ' + filas.length + ' meses'),",
  "      el('p', { 'class': 'suave chico', style: 'margin:-8px 0 12px' }, 'En ' + (ver.moneda === 'USD' ? 'dólares' : 'pesos') + ', sin centavos. En \"Entró\" está el sueldo y todo lo demás.'),",
  "      el('div', { style: 'overflow-x:auto' }, el('table', {},",
  "        el('thead', {}, el('tr', {}, ['Mes', 'Entró', 'Gastaste', 'Quedó'].map(function (t) { return el('th', { scope: 'col' }, t); }))),",
  "        el('tbody', {}, filas.map(function (f) {",
  "          return el('tr', {}, el('td', {}, mayuscula(MESES[+f[0].slice(5) - 1].slice(0, 3)) + ' ' + f[0].slice(2, 4)), celda(f[1].entro, f[1].sueldo), celda(f[1].gasto), celda(f[1].resultado));",
  "        })),",
  "        el('tfoot', {}, el('tr', {}, el('td', {}, 'Total'), celda(total.entro, total.sueldo), celda(total.gasto), celda(total.entro - total.gasto))))));",
  "  }",
  "",
  "  function sinAcentos(t) { return t.normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase(); }",
  "",
  "  // \"Devolución de Uber\", pero \"devolución de una transferencia enviada\".",
  "  function deQue(nombre) { return /^Transferencia /.test(nombre) ? 'una ' + nombre.charAt(0).toLowerCase() + nombre.slice(1) : nombre; }",
  "",
  "  function filaMovimiento(m, dia) {",
  "    var partes = [m.sinConfirmar && m.conNombre && 'Sin confirmar', m.ganancia > 0 && 'Ganaste ' + plata(m.ganancia, m.moneda), dia, m.devuelto && 'Te devolvieron ' + plata(m.devuelto, m.moneda),",
  "      m.compra ? 'Devolución de ' + deQue(m.compra) : !dia && m.categoria, m.origen !== 'Mercado Pago' && m.origen, m.nota];",
  "    return el('button', { 'class': 'mov' + (m.clase === 'interno' || m.clase === 'prestamo' ? ' interno' : ''), al: { click: function () { abrirMovimiento(m); } } },",
  "      el('span', { 'class': 'que' }, el('b', {}, m.titulo), el('small', {}, partes.filter(Boolean).join(' · '))),",
  "      el('span', { 'class': 'cuanto num' }, (m.monto > 0 ? '+' : '') + plata(m.monto, m.moneda)));",
  "  }",
  "",
  "  function vistaMovimientos() {",
  "    var lista = el('div', {});",
  "    var buscador = el('input', { 'class': 'buscar', type: 'search', placeholder: 'Buscar en ' + nombreMes(ver.mes).toLowerCase(), 'aria-label': 'Buscar movimientos', al: { input: function () { ver.texto = buscador.value; ver.limite = 150; llenar(); } } });",
  "    buscador.value = ver.texto;",
  "    var filtros = el('div', { 'class': 'filtros' });",
  "",
  "    function llenar() {",
  "      var texto = sinAcentos(ver.texto.trim());",
  "      var movs = delMes(ver.mes).filter(function (m) {",
  "        if (ver.rubro && rubroDe(m) !== ver.rubro) return false;",
  "        if (ver.filtro === 'entro' && m.monto < 0) return false;",
  "        if (ver.filtro === 'salio' && m.monto > 0) return false;",
  "        return !texto || sinAcentos([m.titulo, m.detalle, m.categoria, m.nota, m.origen].join(' ')).indexOf(texto) >= 0;",
  "      }).sort(function (a, b) { return a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0; });",
  "",
  "      filtros.replaceChildren.apply(filtros, [['todo', 'Todo'], ['entro', 'Entró'], ['salio', 'Salió']].map(function (f) {",
  "        return el('button', { 'class': 'chip', 'aria-pressed': String(ver.filtro === f[0]), al: { click: function () { ver.filtro = f[0]; llenar(); } } }, f[1]);",
  "      }).concat(ver.rubro ? [el('button', { 'class': 'chip', 'aria-pressed': 'true', 'aria-label': 'Quitar el filtro ' + ver.rubro, al: { click: function () { ver.rubro = ''; llenar(); } } }, ver.rubro + '  ✕')] : []));",
  "",
  "      if (!movs.length) {",
  "        lista.replaceChildren(el('p', { 'class': 'vacio' }, texto || ver.rubro || ver.filtro !== 'todo' ? 'Nada coincide con esa búsqueda.' : 'No hay movimientos en ' + nombreMes(ver.mes).toLowerCase() + '.'));",
  "        return;",
  "      }",
  "      var partes = [], dia = '', grupo = null;",
  "      movs.slice(0, ver.limite).forEach(function (m) {",
  "        if (m.fecha.slice(0, 10) !== dia) {",
  "          dia = m.fecha.slice(0, 10);",
  "          grupo = el('div', { 'class': 'grupo' });",
  "          partes.push(el('h3', { 'class': 'dia', style: 'font-weight:500' }, nombreDia(dia)), grupo);",
  "        }",
  "        grupo.appendChild(filaMovimiento(m));",
  "      });",
  "      if (movs.length > ver.limite) partes.push(el('button', { 'class': 'boton segundo', al: { click: function () { ver.limite += 150; llenar(); } } }, 'Ver más'));",
  "      lista.replaceChildren.apply(lista, partes);",
  "    }",
  "    llenar();",
  "    return [buscador, filtros, lista];",
  "  }",
  "",
  "  function vistaAjustes() {",
  "    var e = datos.estado, partes = [];",
  "    if (e.conectado && !e.claveMala) {",
  "      partes.push(el('section', { 'class': 'tarjeta' },",
  "        el('h2', {}, 'Mercado Pago'),",
  "        el('p', {}, 'Conectado' + (e.cuenta ? ' como ' + e.cuenta : '') + '.'),",
  "        el('p', { 'class': 'suave chico', style: 'margin-top:4px' }, celular ? 'Se actualiza cuando abrís la app.' : 'Se actualiza solo cada unas horas y cuando abrís la app.'),",
  "        e.huecos.length > 0 && el('p', { 'class': 'chico', style: 'margin-top:10px' }, 'No pude traer: ' + e.huecos.map(function (m) { return nombreMes(m).toLowerCase(); }).join(', ') + '.'),",
  "        el('button', { 'class': 'boton segundo', al: { click: actualizar } }, e.huecos.length ? 'Actualizar y reintentar' : 'Actualizar ahora'),",
  "        el('button', { 'class': 'boton peligro', style: 'margin-top:4px', al: { click: desconectar } }, 'Desconectar')));",
  "    } else {",
  "      partes.push(formularioClave(e));",
  "    }",
  "    if (celular) return partes.concat(ajustesDelCelular());",
  "    if (e.conectado) {",
  "      partes.push(el('section', { 'class': 'tarjeta' },",
  "        el('h2', {}, 'BBVA'),",
  "        el('p', {}, !e.avisos ? 'Orbe puede leer los avisos de transferencias que BBVA te manda por mail. Falta darle el permiso.'",
  "          : e.avisos.error || (e.avisos.hasta ? 'Leo los avisos de transferencias que te manda por mail. Última vez: ' + haceCuanto(e.avisos.hasta).toLowerCase().replace('al día', 'recién') + '.' : 'Listo para leer los avisos. Tocá \"Actualizar ahora\".')),",
  "        el('p', { 'class': 'suave chico', style: 'margin-top:4px' }, 'No abro ningún otro mail. Todavía no leo los avisos de lo que pagás con la tarjeta ni de lo que sacás del cajero: eso cargalo a mano.'),",
  "        (!e.avisos || /permiso/.test(e.avisos.error)) && el('a', { 'class': 'boton segundo', href: GUIA + '#avisos-de-bbva-pc', target: '_blank', rel: 'noopener' }, 'Ver cómo se activa')));",
  "    }",
  "    if (!instalada) {",
  "      partes.push(el('section', { 'class': 'tarjeta' },",
  "        el('h2', {}, 'Orbe como aplicación'),",
  "        el('p', { 'class': 'suave' }, 'Con su ícono y sin la barra del navegador. Copiá la dirección que ves arriba, en la barra de Chrome, y seguí:'),",
  "        el('a', { 'class': 'boton segundo', href: INSTALAR + '/Orbe/', target: '_blank', rel: 'noopener' }, 'Instalar en el celular')));",
  "    }",
  "    if (e.planilla) {",
  "      partes.push(el('section', { 'class': 'tarjeta' },",
  "        el('h2', {}, 'Tus datos'),",
  "        el('p', { 'class': 'suave' }, 'Están en una planilla de tu cuenta de Google. Mirala o descargala cuando quieras, pero no cambies el orden de las columnas.'),",
  "        el('a', { 'class': 'boton segundo', href: e.planilla, target: '_blank', rel: 'noopener' }, 'Abrir la planilla')));",
  "    }",
  "    return partes;",
  "  }",
  "",
  "  function ajustesDelCelular() {",
  "    var version = novedad && novedad.reinstalar",
  "      ? el('a', { 'class': 'boton segundo', href: APLICACION, target: '_blank', rel: 'noopener' }, 'Bajar la versión nueva')",
  "      : el('button', { 'class': 'boton segundo', al: { click: novedad ? actualizarAplicacion : buscarNovedades } }, novedad ? 'Actualizar' : 'Buscar una versión nueva');",
  "    return [",
  "      el('section', { 'class': 'tarjeta' },",
  "        el('h2', {}, 'Tus datos'),",
  "        el('p', { 'class': 'suave' }, 'Están guardados en este teléfono. Guardá una copia cada tanto, por si lo perdés. La clave de Mercado Pago no va en la copia.'),",
  "        el('button', { 'class': 'boton segundo', al: { click: function () { celular.pedir('copia').catch(function (err) { avisar(err.message); }); } } }, 'Guardar una copia'),",
  "        el('button', { 'class': 'boton segundo', style: 'margin-top:10px', al: { click: traerCopia } }, 'Traer una copia')),",
  "      el('section', { 'class': 'tarjeta' },",
  "        el('h2', {}, 'Versión ' + celular.version),",
  "        el('p', { 'class': 'suave' }, !novedad ? 'Las versiones nuevas salen en GitHub.'",
  "          : novedad.reinstalar ? 'Hay una versión nueva. Bajala e instalala arriba de esta: no se pierde nada.'",
  "          : 'Hay una versión nueva. Tus datos no se tocan.'),",
  "        version)];",
  "  }",
  "",
  "  function traerCopia() {",
  "    var archivo = el('input', { type: 'file', al: { change: function () {",
  "      if (!archivo.files.length) return;",
  "      archivo.files[0].text().then(function (texto) { return servidor('apiTraerCopia', texto); }).then(function (r) {",
  "        var hecho = [r.nuevos && r.nuevos + ' movimientos agregados', r.cambiados && r.cambiados + ' corregidos'].filter(Boolean);",
  "        avisar(hecho.length ? 'Listo: ' + hecho.join(' y ') + '.' : 'Ya tenías todo lo de esa copia.');",
  "        return recargar();",
  "      }).catch(function (err) { avisar(err.message); });",
  "    } } });",
  "    archivo.click();",
  "  }",
  "",
  "  function buscarNovedades(callado) {",
  "    return celular.pedir('novedades').then(function (n) {",
  "      novedad = n.nueva > n.actual ? n : null;",
  "      if (callado !== true) { if (novedad) dibujar(); else avisar('Ya tenés la última versión.'); }",
  "    }).catch(function (err) { if (callado !== true) avisar(err.message); });",
  "  }",
  "",
  "  function actualizarAplicacion(ev) {",
  "    ev.target.disabled = true;",
  "    ev.target.textContent = 'Actualizando…';",
  "    celular.pedir('actualizar').then(function () { location.reload(); })",
  "      .catch(function (err) { avisar(err.message); dibujar(); });",
  "  }",
  "",
  "  // El botón \"atrás\" del teléfono. Devuelve si había algo para cerrar.",
  "  window.orbeAtras = function () {",
  "    if ($('dialogo').open) { cerrar(); return true; }",
  "    if (!datos || ver.pagina === 'resumen') return false;",
  "    ver.rubro = '';",
  "    ir('resumen');",
  "    return true;",
  "  };",
  "",
  "  function formularioClave(e) {",
  "    var campo = el('input', { type: 'password', name: 'clave', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'APP_USR-…', required: true });",
  "    var boton = el('button', { 'class': 'boton', type: 'submit' }, 'Guardar y conectar');",
  "    return el('form', { 'class': 'tarjeta', al: { submit: function (ev) {",
  "      ev.preventDefault();",
  "      boton.disabled = true;",
  "      boton.textContent = 'Conectando…';",
  "      servidor('apiGuardarClave', campo.value).then(function (estado) {",
  "        campo.value = '';",
  "        datos.estado = estado;",
  "        ver.pagina = 'resumen';",
  "        avisar('Listo, Mercado Pago quedó conectado.');",
  "        return recargar();",
  "      }).catch(function (err) {",
  "        avisar(err.message);",
  "        boton.disabled = false;",
  "        boton.textContent = 'Guardar y conectar';",
  "      });",
  "    } } },",
  "      el('h2', {}, e.claveMala ? 'Cargá una clave nueva' : 'Conectar Mercado Pago'),",
  "      el('ol', { 'class': 'pasos' },",
  "        el('li', {}, 'Abrí ', el('a', { href: PANEL_MP, target: '_blank', rel: 'noopener' }, 'tus integraciones de Mercado Pago'), ' y entrá con tu cuenta.'),",
  "        el('li', {}, 'Creá una aplicación, o abrí la que ya tengas.'),",
  "        el('li', {}, 'Entrá a Credenciales de producción. Si te lo pide, activalas. Copiá el Access Token.'),",
  "        el('li', {}, 'Pegalo acá abajo.')),",
  "      el('label', { 'class': 'campo' }, 'Access Token de producción', campo),",
  "      el('p', { 'class': 'suave chico', style: 'margin-top:10px' }, (celular ? 'Queda guardado y cifrado en este teléfono.' : 'Queda guardado en tu cuenta de Google.') + ' No se lo mandes a nadie, tampoco por chat: con esa clave se puede operar tu cuenta.'),",
  "      boton);",
  "  }",
  "",
  "  /* -------------------------------------------------------------- Diálogos */",
  "",
  "  function abrir(titulo) {",
  "    var hoja = el('div', { 'class': 'hoja' },",
  "      el('div', { 'class': 'titulo' }, el('h2', {}, titulo),",
  "        el('button', { 'class': 'redondo', 'aria-label': 'Cerrar', type: 'button', al: { click: cerrar } },",
  "          el('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round' }, el('path', { d: 'M6 6l12 12M18 6L6 18' })))));",
  "    for (var i = 1; i < arguments.length; i++) agregar(hoja, arguments[i]);",
  "    $('dialogo').replaceChildren(hoja);",
  "    if (!$('dialogo').open) $('dialogo').showModal();",
  "  }",
  "  function cerrar() { $('dialogo').close(); }",
  "  $('dialogo').addEventListener('click', function (ev) { if (ev.target === $('dialogo')) cerrar(); });",
  "",
  "  function selector(opciones, elegida) {",
  "    var s = el('select', {}, opciones.map(function (o) { return el('option', { value: o }, o); }));",
  "    if (elegida) s.value = elegida;",
  "    return s;",
  "  }",
  "",
  "  // Un gasto o un ingreso puede ser, en realidad, plata prestada o plata propia que cambió de lugar.",
  "  function opcionesDe(base, entra) {",
  "    var c = datos.categorias;",
  "    return c[base].concat(entra && base === 'ingreso' ? c.devolucion : [], c.prestamo, c.interno);",
  "  }",
  "",
  "  function explicar(m) {",
  "    if (m.sinConfirmar) return 'Mercado Pago ya descontó esta plata de tu saldo, pero todavía no confirmó el pago. Si lo confirma o la devuelve, se corrige solo.';",
  "    if (m.reserva) return 'Es plata tuya que movés con tu reserva. No se cuenta como gasto ni como ingreso.';",
  "    if (m.aprendida) return 'Le puse \"' + m.categoria + '\" porque así marcaste otros depósitos parecidos.';",
  "    if (m.habitual) return 'Lo tomé como tu sueldo porque este depósito se repite. Si no lo es, cambiá la categoría.';",
  "    if (m.ida) return 'Lo tomé como plata que fue y volvió, porque cerca de esa fecha mandaste ' + (m.sabido ? 'plata a esa misma persona' : 'el mismo monto') + '. Suma y resta, así que no es un ingreso. Si no fue eso, cambiá la categoría.';",
  "    if (m.compra) return 'Lo tomé como la devolución de ' + deQue(m.compra) + ', así que baja ese gasto. Si no fue eso, cambiá la categoría.';",
  "    if (m.devuelto) return 'Te devolvieron ' + plata(m.devuelto, m.moneda) + '. Te terminó costando ' + plata(costo(m), m.moneda) + '.';",
  "    if (m.volvio && m.monto < 0) return 'Lo tomé como plata tuya que fue a otra cuenta y volvió. Si no fue eso, cambiá la categoría.';",
  "    if (m.volvio) return 'Lo tomé como plata tuya que volvió, porque un poco antes habías mandado esa plata a otra cuenta tuya. Si no fue eso, cambiá la categoría.';",
  "    if (m.sinOrigen) return 'No encontré un préstamo anterior, así que no lo cuento como ganancia.';",
  "    if (m.ganancia > 0) return 'De acá, ' + plata(m.ganancia, m.moneda) + ' son ganancia: es lo que sobró después de descontar lo que habías prestado.';",
  "    if (m.clase === 'prestamo' && m.monto > 0) return 'Es parte de lo que habías prestado. Va a haber ganancia cuando te devuelvan más de lo que diste.';",
  "    if (m.volvioConMas) return 'Lo tomé como préstamo porque esa persona te devolvió más de lo que le mandaste. Si no lo fue, cambiá la categoría.';",
  "    if (m.automatica && m.clase === 'prestamo') return 'Lo tomé como préstamo porque es una transferencia de un monto redondo. Si no lo fue, cambiá la categoría.';",
  "    return '';",
  "  }",
  "",
  "  function abrirMovimiento(m) {",
  "    var categoria = selector(opcionesDe(m.base, m.monto > 0), m.categoria);",
  "    var nota = el('input', { type: 'text', maxlength: 140, placeholder: 'Opcional' });",
  "    nota.value = m.nota;",
  "    var siempre = el('input', { type: 'checkbox' });",
  "    var guardar = el('button', { 'class': 'boton', type: 'submit' }, 'Guardar');",
  "    abrir(m.titulo, el('form', { al: { submit: function (ev) {",
  "      ev.preventDefault();",
  "      enviar(guardar, 'apiEditar', { id: m.id, categoria: categoria.value, nota: nota.value, siempre: siempre.checked }, 'Guardado.');",
  "    } } },",
  "      el('p', { style: 'font-size:28px;font-weight:700;letter-spacing:-.02em' }, (m.monto > 0 ? '+' : '') + plata(m.monto, m.moneda, true)),",
  "      el('p', { 'class': 'suave chico' }, nombreDia(m.fecha) + (m.manual ? '' : ', ' + m.fecha.slice(11, 16)) + ' · ' + m.origen),",
  "      m.detalle && m.detalle !== m.titulo && el('p', { style: 'margin-top:8px;overflow-wrap:anywhere' }, m.detalle),",
  "      explicar(m) && el('p', { 'class': 'chico', style: 'margin-top:10px' }, explicar(m)),",
  "      el('label', { 'class': 'campo' }, 'Categoría', categoria),",
  "      el('p', { 'class': 'suave chico', style: 'margin-top:6px' }, '\"' + ENTRE_CUENTAS + '\" no cuenta. De \"' + datos.categorias.prestamo[0] + '\" cuenta solo la ganancia.'),",
  "      el('label', { 'class': 'campo' }, 'Nota', nota),",
  "      !m.manual && m.conNombre && el('label', { 'class': 'tilde' }, siempre, (m.monto > 0 ? 'Usar siempre para lo que llegue de \"' : 'Usar siempre para lo que pagues a \"') + m.titulo + '\"'),",
  "      guardar,",
  "      m.manual && el('button', { 'class': 'boton peligro', type: 'button', style: 'margin-top:4px', al: { click: function (ev) { enviar(ev.currentTarget, 'apiBorrar', m.id, 'Borrado.'); } } }, 'Borrar')));",
  "  }",
  "",
  "  function abrirCarga() {",
  "    var clase = 'gasto';",
  "    var monto = el('input', { 'class': 'monto', type: 'text', inputmode: 'decimal', placeholder: '0', autocomplete: 'off', required: true });",
  "    var detalle = el('input', { type: 'text', maxlength: 140, placeholder: 'Por ejemplo, verdulería' });",
  "    var fecha = el('input', { type: 'date', max: datos.ahora.slice(0, 10), required: true });",
  "    fecha.value = datos.ahora.slice(0, 10);",
  "    var categoria = selector(opcionesDe('gasto', false));",
  "    var cuenta = selector(CUENTAS);",
  "    var moneda = selector(['Pesos', 'Dólares'], ver.moneda === 'USD' ? 'Dólares' : 'Pesos');",
  "    var guardar = el('button', { 'class': 'boton', type: 'submit' }, 'Guardar');",
  "    var botones = [['gasto', 'Gasto'], ['ingreso', 'Ingreso']].map(function (p) {",
  "      return el('button', { type: 'button', 'aria-pressed': String(p[0] === clase), al: { click: function () {",
  "        clase = p[0];",
  "        botones.forEach(function (b, i) { b.setAttribute('aria-pressed', String((i === 0) === (clase === 'gasto'))); });",
  "        categoria.replaceChildren.apply(categoria, opcionesDe(clase, clase === 'ingreso').map(function (o) { return el('option', { value: o }, o); }));",
  "      } } }, p[1]);",
  "    });",
  "    abrir('Cargar a mano', el('form', { al: { submit: function (ev) {",
  "      ev.preventDefault();",
  "      enviar(guardar, 'apiAgregar', {",
  "        clase: clase, monto: leerMonto(monto.value), detalle: detalle.value, fecha: fecha.value,",
  "        categoria: categoria.value, cuenta: cuenta.value, moneda: moneda.value === 'Dólares' ? 'USD' : 'ARS',",
  "      }, 'Guardado.');",
  "    } } },",
  "      el('div', { 'class': 'partido' }, botones),",
  "      el('label', { 'class': 'campo' }, 'Monto', monto),",
  "      el('div', { 'class': 'dos' }, el('label', { 'class': 'campo' }, 'Moneda', moneda), el('label', { 'class': 'campo' }, 'Cuenta', cuenta)),",
  "      el('label', { 'class': 'campo' }, 'Qué fue', detalle),",
  "      el('div', { 'class': 'dos' }, el('label', { 'class': 'campo' }, 'Categoría', categoria), el('label', { 'class': 'campo' }, 'Fecha', fecha)),",
  "      guardar));",
  "    monto.focus();",
  "  }",
  "",
  "  // 12.500 son doce mil quinientos; 12,5 y 12.50 llevan decimales.",
  "  function leerMonto(texto) {",
  "    var t = texto.replace(/[^\\d.,]/g, '');",
  "    var ultimo = Math.max(t.lastIndexOf('.'), t.lastIndexOf(','));",
  "    if (ultimo >= 0 && t.length - ultimo - 1 <= 2) return Number(t.slice(0, ultimo).replace(/[.,]/g, '') + '.' + (t.slice(ultimo + 1) || '0'));",
  "    return Number(t.replace(/[.,]/g, ''));",
  "  }",
  "",
  "  function enviar(boton, funcion, argumento, listo) {",
  "    boton.disabled = true;",
  "    servidor(funcion, argumento).then(function () {",
  "      cerrar();",
  "      avisar(listo);",
  "      return recargar();",
  "    }).catch(function (e) { boton.disabled = false; avisar(e.message); });",
  "  }",
  "",
  "  /* ----------------------------------------------------------- Actualizar */",
  "",
  "  function ir(pagina) {",
  "    ver.pagina = pagina;",
  "    dibujar();",
  "    if (faltaRecargar) recargar().catch(function (e) { avisar(e.message); });",
  "    window.scrollTo(0, 0);",
  "  }",
  "",
  "  function recargar() {",
  "    return servidor('apiDatos').then(function (d) {",
  "      datos = d;",
  "      faltaRecargar = false;",
  "      if (!ver.mes) ver.mes = mesActual();",
  "      dibujar();",
  "      seguir();",
  "    });",
  "  }",
  "",
  "  function actualizar() {",
  "    $('actualizar').disabled = true;",
  "    return servidor('apiActualizar').then(function (e) {",
  "      datos.estado = e;",
  "      return recargar();",
  "    }).catch(function (e) { $('actualizar').disabled = false; avisar(e.message); });",
  "  }",
  "",
  "  function desconectar() {",
  "    var boton = el('button', { 'class': 'boton', type: 'button', al: { click: function () { enviar(boton, 'apiDesconectar', undefined, 'Mercado Pago quedó desconectado.'); } } }, 'Sí, desconectar');",
  "    abrir('¿Desconectar Mercado Pago?',",
  "      el('p', { 'class': 'suave' }, 'La app olvida la clave y deja de actualizarse. Los movimientos que ya trajo quedan guardados.'),",
  "      boton,",
  "      el('button', { 'class': 'boton segundo', type: 'button', style: 'margin-top:10px', al: { click: cerrar } }, 'Cancelar'));",
  "  }",
  "",
  "  /** Mientras haya informes en camino, pregunta cada pocos segundos. */",
  "  function seguir() {",
  "    clearTimeout(reloj);",
  "    if (!datos.estado.trabajando || datos.estado.error) return;",
  "    reloj = setTimeout(function () {",
  "      if (document.hidden) { seguir(); return; }",
  "      servidor('apiAvanzar').then(function (e) {",
  "        var antes = datos.estado;",
  "        faltaRecargar = faltaRecargar || e.ultimaOk !== antes.ultimaOk || e.trabajando !== antes.trabajando || e.error !== antes.error;",
  "        datos.estado = e;",
  "        // Con un formulario a medio llenar no redibujo, para no pisarlo.",
  "        if (faltaRecargar && !$('dialogo').open && ver.pagina !== 'ajustes') return recargar();",
  "        seguir();",
  "      }).catch(function () { seguir(); });",
  "    // En el teléfono no hay límite de uso: los nombres de los pagos se piden sin esperar.",
  "    }, !celular ? 6000 : datos.estado.listos < datos.estado.total ? 3000 : 300);",
  "  }",
  "",
  "  document.querySelectorAll('nav [data-ir]').forEach(function (b) {",
  "    b.addEventListener('click', function () { ver.rubro = ''; ir(b.dataset.ir); });",
  "  });",
  "  $('cargar').addEventListener('click', abrirCarga);",
  "  $('actualizar').addEventListener('click', actualizar);",
  "  $('antes').addEventListener('click', function () { ver.mes = sumarMes(ver.mes, -1); dibujar(); });",
  "  $('despues').addEventListener('click', function () { ver.mes = sumarMes(ver.mes, 1); dibujar(); });",
  "",
  "  var ultimaVista = Date.now();",
  "  function ponerAlDia() {",
  "    ultimaVista = Date.now();",
  "    return recargar().then(function () {",
  "      var e = datos.estado;",
  "      if (e.conectado && !e.claveMala && Date.now() - e.ultimoPedido > 30 * 6e4) actualizar();",
  "    });",
  "  }",
  "  // Una aplicación queda abierta de fondo: al volver a ella, traigo lo nuevo.",
  "  document.addEventListener('visibilitychange', function () {",
  "    if (document.hidden || !datos || $('dialogo').open || ver.pagina === 'ajustes' || Date.now() - ultimaVista < 5 * 6e4) return;",
  "    ponerAlDia().catch(function () {});",
  "  });",
  "",
  "  function empezar() {",
  "    $('cargando').textContent = 'Abriendo tus cuentas…';",
  "    ponerAlDia().then(function () {",
  "      if (!celular) return;",
  "      celular.pedir('lista');",
  "      buscarNovedades(true).then(function () { if (novedad) avisar('Hay una versión nueva de Orbe. La encontrás en Ajustes.'); });",
  "    }).catch(function (e) {",
  "      $('cargando').replaceChildren(el('div', { style: 'text-align:center' }, el('p', {}, e.message),",
  "        el('button', { 'class': 'boton', al: { click: empezar } }, 'Probar de nuevo')));",
  "    });",
  "  }",
  "  if (donde.every(function (o) { return PERMITIDOS.test(o); })) empezar();",
  "  else $('cargando').textContent = 'Orbe no se puede abrir dentro de otra página.';",
  "})();",
  "<\/script>",
  "</body>",
  "</html>",
  "",
].join('\n');
