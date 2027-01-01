import test from 'node:test';
import assert from 'node:assert/strict';
import { CLAVE, Correo, MercadoPago, crearApp, terminar } from './google-simulado.mjs';

const ar = t => Date.parse(t + '-03:00');
const AHORA = ar('2026-12-27T19:40:00');

function ejemplo() {
  return [
    { ms: ar('2026-11-30T23:59:30'), id: 90001, tipo: 'payment', monto: -1000, pago: { description: 'COTO CICSA', operation_type: 'regular_payment' } },
    { ms: ar('2026-12-01T00:00:00'), id: 90002, tipo: 'payment', monto: 500000, pagador: 'Ana Pérez', pago: { description: 'Varios', operation_type: 'money_transfer' } },
    { ms: ar('2026-12-10T10:00:00'), id: 90003, tipo: 'payment', monto: -20000.55, pago: { description: '=HYPERLINK("http://malo")', operation_type: 'regular_payment' } },
    { ms: ar('2026-12-11T10:00:00'), id: 90003, tipo: 'refund', monto: 5000.55 },
    { ms: ar('2026-12-12T10:00:00'), id: 90004, tipo: 'payout', monto: -100000, destino: '0170099220000067797370' },
    { ms: ar('2026-12-13T10:00:00'), id: 90005, tipo: 'asset_management_gain', monto: 321.09 },
    { ms: ar('2026-12-14T10:00:00'), id: 90006, tipo: 'reserve_for_payment', monto: -700 },
    { ms: ar('2026-12-14T10:05:00'), id: 90006, tipo: 'reserve_for_payment', monto: 700 },
    { ms: ar('2026-12-15T10:00:00'), id: 90007, tipo: 'tax_withholding_payer', monto: -12.5 },
    { ms: ar('2026-12-15T10:00:00'), id: 90007, tipo: 'tax_withholding_payer', monto: -12.5 },
  ];
}

function conectada(mp, reloj = { ahora: AHORA }) {
  const app = crearApp(mp, reloj);
  const r = app.llamar('apiGuardarClave', ' ' + CLAVE + '\n');
  assert.equal(r.ok, true, r.mensaje);
  return app;
}
// Con lo apartado incluido, que la página no recibe.
const movs = app => {
  app.llamar('apiDatos');
  return structuredClone(app.mundo.mostrarTodos_(app.mundo.leerMovimientos_(), app.mundo.leerReglas_()));
};
const suma = (lista, clase) => Math.round(lista.filter(m => m.clase === clase).reduce((s, m) => s + m.monto, 0) * 100) / 100;

test('trae 12 meses, una sola vez cada movimiento, y calcula el saldo', () => {
  const mp = new MercadoPago({ movimientos: ejemplo(), saldoInicial: 10000, demora: 2 });
  const app = conectada(mp);
  const estado = terminar(app);
  assert.equal(mp.tareas.length, 12);
  assert.equal(estado.error, '');
  assert.equal(movs(app).length, ejemplo().length);
  assert.equal(estado.saldo, Math.round((10000 + ejemplo().reduce((s, m) => s + m.monto, 0)) * 100) / 100);
  assert.deepEqual(app.mundo.errores, []);
});

test('separa ingresos, gastos y lo que no cuenta', () => {
  const app = conectada(new MercadoPago({ movimientos: ejemplo() }));
  terminar(app);
  const dic = movs(app).filter(m => m.fecha.startsWith('2026-12'));
  assert.equal(suma(dic, 'ingreso'), 500321.09);
  // La devolución baja el gasto y los dos impuestos iguales cuentan dos veces.
  assert.equal(suma(dic, 'gasto'), -(20000.55 - 5000.55 + 100000 + 25));
  assert.equal(suma(dic, 'interno'), 0);
  const nov = movs(app).filter(m => m.fecha.startsWith('2026-11'));
  assert.deepEqual(nov.map(m => [m.fecha, m.titulo, m.categoria]), [['2026-11-30T23:59:30', 'COTO CICSA', 'Supermercado']]);
  assert.equal(dic.find(m => m.monto === 500000).titulo, 'Ana Pérez');
  assert.equal(dic.find(m => m.monto === -100000).titulo, 'Transferencia a la cuenta terminada en 7370');
});

test('un texto que parece fórmula no llega como fórmula a la planilla', () => {
  const app = conectada(new MercadoPago({ movimientos: ejemplo() }));
  terminar(app);
  assert.ok(movs(app).some(m => m.titulo.startsWith('HYPERLINK')));
});

test('entiende encabezados traducidos, comas y columnas recortadas', () => {
  const casos = [{ traducido: true }, { separador: ',' }, { columnasInvalidas: ['BALANCE_AMOUNT'] }];
  for (const caso of casos) {
    const mp = Object.assign(new MercadoPago({ movimientos: ejemplo(), saldoInicial: 50, ...caso }), caso);
    const app = conectada(mp);
    const estado = terminar(app);
    assert.equal(movs(app).length, ejemplo().length, JSON.stringify(caso));
    assert.equal(estado.saldo, Math.round((50 + ejemplo().reduce((s, m) => s + m.monto, 0)) * 100) / 100);
  }
});

test('respeta una configuración de informe que ya existía', () => {
  const mp = new MercadoPago({ movimientos: ejemplo() });
  mp.config = { columns: [{ key: 'ORDER_ID' }, { key: 'DATE' }], file_name_prefix: 'mi-negocio', separator: ',', scheduled: true };
  const app = conectada(mp);
  terminar(app);
  assert.equal(mp.config.file_name_prefix, 'mi-negocio');
  assert.equal(mp.config.columns[0].key, 'ORDER_ID');
  assert.equal(movs(app).length, ejemplo().length);
});

test('la actualización automática suma lo nuevo sin repetir lo viejo', () => {
  const mp = new MercadoPago({ movimientos: ejemplo() });
  const reloj = { ahora: AHORA };
  const app = conectada(mp, reloj);
  terminar(app);
  assert.equal(app.disparadores.length, 1);
  const antes = mp.tareas.length;
  app.mundo.actualizacionAutomatica();
  assert.equal(mp.tareas.length, antes, 'recién actualizada, no tiene que pedir otra vez');
  reloj.ahora += 40 * 864e5;
  mp.movimientos.push({ ms: ar('2026-12-29T09:00:00'), id: 90100, tipo: 'payment', monto: -99 }, { ms: ar('2027-02-01T09:00:00'), id: 90101, tipo: 'payment', monto: -1 });
  app.mundo.actualizacionAutomatica();
  assert.equal(mp.tareas.length, antes + 2, '40 días se piden en dos tramos');
  assert.equal(movs(app).length, ejemplo().length + 2);
});

test('una clave vencida avisa y deja de insistir hasta que se cargue otra', () => {
  const mp = new MercadoPago({ movimientos: ejemplo() });
  const reloj = { ahora: AHORA };
  const app = conectada(mp, reloj);
  terminar(app);
  reloj.ahora += 864e5;
  mp.fallar = () => [401, { message: 'Invalid token' }];
  app.mundo.actualizacionAutomatica();
  const e = app.llamar('apiDatos').datos.estado;
  assert.equal(e.claveMala, true);
  assert.match(e.error, /rechazó la clave/);
  const pedidos = mp.pedidos.length;
  app.mundo.actualizacionAutomatica();
  assert.equal(mp.pedidos.length, pedidos);
  mp.fallar = () => null;
  assert.equal(app.llamar('apiGuardarClave', CLAVE).ok, true);
  assert.equal(terminar(app).error, '');
});

test('si un mes viejo falla, sigue con los demás y lo deja anotado', () => {
  const mp = new MercadoPago({ movimientos: ejemplo() });
  mp.fallar = (metodo, camino, cuerpo) => (metodo === 'post' && cuerpo?.begin_date?.startsWith('2026-06') ? [400, { error: 'invalid_begin_date' }] : null);
  const app = conectada(mp);
  const e = terminar(app);
  assert.deepEqual(e.huecos, ['2026-06']);
  assert.equal(movs(app).length, ejemplo().length);
  mp.fallar = () => null;
  app.llamar('apiActualizar');
  assert.deepEqual(terminar(app).huecos, []);
});

test('un informe que falla se vuelve a pedir y no deja saltos', () => {
  const mp = new MercadoPago({ movimientos: ejemplo() });
  let fallas = 0;
  mp.fallar = (m, camino) => (/\/task\//.test(camino) && fallas++ < 2 ? [200, { status: 'failed' }] : null);
  const app = conectada(mp);
  terminar(app);
  assert.equal(movs(app).length, ejemplo().length);
});

test('Mercado Pago caído: avisa y retoma después', () => {
  const mp = new MercadoPago({ movimientos: ejemplo() });
  const app = conectada(mp);
  mp.fallar = () => [503, 'down'];
  assert.match(terminar(app).error, /ocupado/);
  mp.fallar = () => null;
  app.reloj.ahora += 36e5;
  for (let i = 0; i < 3; i++) app.mundo.actualizacionAutomatica();
  assert.equal(movs(app).length, ejemplo().length);
});

test('rechaza claves equivocadas y nunca devuelve ni guarda en la planilla la buena', () => {
  const app = crearApp(new MercadoPago(), { ahora: AHORA });
  for (const mala of ['', 'hola', 'TEST-123-456', 'APP_USR-7b1c2d3e-1111-2222-3333-444455556666', CLAVE + '9']) {
    assert.equal(app.llamar('apiGuardarClave', mala).ok, false, mala);
  }
  assert.match(app.llamar('apiGuardarClave', 'APP_USR-7b1c2d3e-1111-2222-3333-444455556666').mensaje, /Public Key/);
  assert.equal(app.propiedades.MP_CLAVE, undefined);
  app.llamar('apiGuardarClave', CLAVE);
  terminar(app);
  assert.ok(!JSON.stringify(app.llamar('apiDatos')).includes(CLAVE));
  assert.ok(!JSON.stringify(app.libros).includes(CLAVE));
  assert.ok(!app.propiedades.ESTADO.includes(CLAVE));
  app.llamar('apiDesconectar');
  assert.equal(app.propiedades.MP_CLAVE, undefined);
  assert.equal(app.disparadores.length, 0);
});

test('desconectar a mitad de la carga no pierde los meses que faltaban', () => {
  const mp = new MercadoPago({ movimientos: ejemplo() });
  const app = conectada(mp);
  app.llamar('apiAvanzar');
  assert.equal(app.llamar('apiDesconectar').datos.huecos.length, 8);
  app.llamar('apiGuardarClave', CLAVE);
  assert.deepEqual(terminar(app).huecos, []);
  assert.equal(movs(app).length, ejemplo().length);
});

test('cambiar la categoría, aplicarla siempre y marcar entre cuentas propias', () => {
  const app = conectada(new MercadoPago({ movimientos: ejemplo() }));
  terminar(app);
  const coto = movs(app).find(m => m.titulo === 'COTO CICSA');
  assert.equal(app.llamar('apiEditar', { id: coto.id, categoria: 'Compras', nota: '=1+1', siempre: true }).ok, true);
  const despues = movs(app).find(m => m.id === coto.id);
  assert.deepEqual([despues.categoria, despues.nota], ['Compras', '1+1']);
  const envio = movs(app).find(m => m.monto === -100000);
  app.llamar('apiEditar', { id: envio.id, categoria: 'Entre mis cuentas', nota: '' });
  assert.equal(movs(app).find(m => m.id === envio.id).clase, 'interno');
  assert.equal(app.llamar('apiEditar', { id: envio.id, categoria: 'Inventada' }).ok, false);
});

test('cargar y borrar a mano; lo de Mercado Pago no se borra', () => {
  const app = conectada(new MercadoPago({ movimientos: ejemplo() }));
  terminar(app);
  const total = movs(app).length;
  const base = { clase: 'gasto', monto: 1500.5, detalle: 'Feria', fecha: '2026-12-20', categoria: 'Supermercado', cuenta: 'Efectivo', moneda: 'ARS' };
  const nuevo = app.llamar('apiAgregar', base).datos;
  assert.equal(nuevo.monto, -1500.5);
  assert.equal(movs(app).find(m => m.id === nuevo.id).fecha.slice(0, 10), '2026-12-20');
  for (const mal of [{ monto: 0 }, { monto: 'x' }, { fecha: '' }, { fecha: '2027-05-01' }, { categoria: 'Sueldo' }]) {
    assert.equal(app.llamar('apiAgregar', { ...base, ...mal }).ok, false, JSON.stringify(mal));
  }
  assert.equal(app.llamar('apiBorrar', movs(app)[0].id).ok, false);
  app.llamar('apiBorrar', nuevo.id);
  assert.equal(movs(app).length, total);
});

test('lee montos y fechas en los formatos posibles', () => {
  const { mundo } = crearApp(new MercadoPago());
  assert.deepEqual(['1234.56', '1.234,56', '1,234.56', '1234', '-0.5', ''].map(mundo.numero_), [1234.56, 1234.56, 1234.56, 1234, -0.5, 0]);
  const esperado = ar('2026-12-01T00:10:00');
  for (const f of ['2026-11-30T23:10:00.000-04:00', '2026-11-30T23:10:00-0400', '2026-12-01T03:10:00Z', '2026-12-01 00:10:00']) {
    assert.equal(mundo.fechaMs_(f), esperado, f);
  }
});

test('si solo deja pedir un informe por vez, se adapta y termina', () => {
  const mp = Object.assign(new MercadoPago({ movimientos: ejemplo(), demora: 2 }), { maximoALaVez: 1 });
  const app = conectada(mp);
  assert.equal(terminar(app).error, '');
  assert.equal(movs(app).length, ejemplo().length);
});

test('si la consulta no trae el nombre del archivo, lo encuentra por fechas', () => {
  const mp = new MercadoPago({ movimientos: ejemplo() });
  const reloj = { ahora: AHORA };
  let vueltas = 0;
  mp.fallar = (m, camino) => {
    const id = camino.match(/\/task\/(\d+)$/)?.[1];
    if (!id) return null;
    const t = mp.tareas.find(x => x.id === Number(id));
    t.status = 'processed'; t.file_name = `orbe-${t.id}.csv`;
    return vueltas++ % 2 ? [200, { id: t.id, status: 'processed', file_name: null }] : [404, {}];
  };
  const app = conectada(mp, reloj);
  assert.equal(terminar(app).error, '');
  assert.equal(movs(app).length, ejemplo().length);
});

test('retoma lo que dejó pendiente la primera versión', () => {
  const mp = new MercadoPago({ movimientos: ejemplo() });
  const app = conectada(mp);
  const e = JSON.parse(app.propiedades.ESTADO);
  e.tarea = e.tareas[0]; e.cola = [...e.tareas.slice(1).map(({ desde, hasta }) => ({ desde, hasta })), ...e.cola];
  delete e.tareas; delete e.aLaVez;
  app.propiedades.ESTADO = JSON.stringify(e);
  delete app.propiedades.FRECUENCIA;
  app.llamar('apiDatos');
  assert.equal(app.disparadores.length, 1);
  assert.equal(terminar(app).error, '');
  assert.equal(movs(app).length, ejemplo().length);
});

test('el registro cuenta lo que pasó, sin la clave y sin crecer para siempre', () => {
  const mp = new MercadoPago({ movimientos: ejemplo() });
  const app = conectada(mp);
  terminar(app);
  for (let i = 0; i < 700; i++) app.mundo.anotar_('=prueba ' + CLAVE);
  const hoja = Object.values(app.libros)[0].hojas.Registro;
  const textos = hoja.celdas.map(f => f[1]);
  assert.ok(textos.length <= 302 && textos.length > 100);
  assert.ok(textos.at(-1).startsWith('prueba') && !textos.join().includes(CLAVE));
});

/* ------------------------------------------ Qué es un gasto y qué no */

const pagoDe = (operacion, descripcion = 'Varios', otros = {}) => ({ description: descripcion, operation_type: operacion, ...otros });
function conMovimientos(lista) {
  const mp = new MercadoPago({ movimientos: lista.map(([cuando, monto, pago, otros], i) => ({ ms: ar(cuando), id: 70000 + i, tipo: 'payment', monto, pago, ...otros })) });
  const app = conectada(mp);
  terminar(app);
  return Object.assign(app, { mp, uno: monto => movs(app).find(m => m.monto === monto) });
}

test('mover plata a la reserva no es un gasto, ni un ingreso cuando vuelve', () => {
  const app = conMovimientos([
    ['2026-12-05T10:00:00', -900000, pagoDe('partition_transfer', '')],
    ['2026-12-07T10:00:00', 400000, pagoDe('partition_transfer', '')],
  ]);
  assert.deepEqual(movs(app).map(m => [m.clase, m.titulo, m.reserva]), [['interno', 'A tu reserva', true], ['interno', 'Volvió de tu reserva', true]]);
});

test('una transferencia grande y redonda es un préstamo, y se puede corregir', () => {
  const app = conMovimientos([
    ['2026-12-05T10:00:00', -600000, pagoDe('money_transfer')],
    ['2026-12-06T10:00:00', -100000, pagoDe('money_transfer')],
    ['2026-12-07T10:00:00', -230000, pagoDe('money_transfer')],
    ['2026-12-08T10:00:00', -700000, pagoDe('regular_payment', 'Agencia de viajes')],
    ['2026-12-09T10:00:00', 600000, pagoDe('money_transfer'), { pagador: 'Ana Pérez' }],
  ]);
  assert.deepEqual([-600000, -100000, -230000, -700000, 600000].map(n => app.uno(n).clase), ['prestamo', 'gasto', 'gasto', 'gasto', 'ingreso']);
  app.llamar('apiEditar', { id: app.uno(-600000).id, categoria: 'Transferencias', nota: '' });
  app.llamar('apiEditar', { id: app.uno(600000).id, categoria: 'Préstamos a otros', nota: '' });
  assert.equal(app.uno(-600000).clase, 'gasto');
  assert.deepEqual([app.uno(600000).clase, app.uno(600000).automatica], ['prestamo', false]);
});

test('"siempre" vale para un solo sentido y sabe a quién le transferiste', () => {
  const app = conMovimientos([
    ['2026-12-01T10:00:00', 45000, pagoDe('money_transfer', 'Varios', { payer: { id: 811 }, collector_id: 1 }), { pagador: 'Ana Pérez' }],
    ['2026-12-02T10:00:00', -31000, pagoDe('money_transfer', 'Varios', { payer: { id: 1 }, collector_id: 811 })],
    ['2026-12-03T10:00:00', 46000, pagoDe('money_transfer', 'Varios', { payer: { id: 811 } }), { pagador: 'Ana Pérez' }],
    ['2026-12-04T10:00:00', -32000, pagoDe('money_transfer', 'Varios', { collector_id: 999 })],
  ]);
  assert.equal(app.uno(-31000).titulo, 'Ana Pérez');
  assert.equal(app.uno(-32000).titulo, 'Transferencia enviada');
  app.llamar('apiEditar', { id: app.uno(45000).id, categoria: 'Préstamos a otros', nota: '', siempre: true });
  assert.deepEqual([45000, 46000, -31000].map(n => app.uno(n).clase), ['prestamo', 'prestamo', 'gasto']);
  app.llamar('apiEditar', { id: app.uno(-31000).id, categoria: 'Otros gastos', nota: '', siempre: true });
  assert.deepEqual([app.uno(46000).categoria, app.uno(-31000).categoria], ['Préstamos a otros', 'Otros gastos']);
});

test('lo que te devuelven de una salida baja ese gasto', () => {
  const app = conMovimientos([
    ['2026-12-10T22:00:00', -90000, pagoDe('regular_payment', 'Parrilla El Ombú')],
    ['2026-12-10T21:59:00', 30000, pagoDe('money_transfer'), { pagador: 'Ana Pérez' }],
    ['2026-12-11T12:00:00', 29000, pagoDe('money_transfer'), { pagador: 'Beto Gómez' }],
    ['2026-12-15T12:00:00', 28000, pagoDe('money_transfer'), { pagador: 'Beto Gómez' }],
    ['2026-12-20T09:00:00', -400000, pagoDe('regular_payment', 'Universidad del Sur')],
    ['2026-12-20T10:00:00', 50000, pagoDe('money_transfer'), { pagador: 'Ana Pérez' }],
    ['2026-12-21T10:00:00', -80000.4, pagoDe('regular_payment', 'Edenor')],
    ['2026-12-22T12:00:00', 80000, pagoDe('money_transfer'), { pagador: 'Carla Ruiz' }],
  ]);
  const cena = app.uno(-90000);
  assert.deepEqual([cena.categoria, cena.devuelto], ['Comida y salidas', 59000]);
  assert.deepEqual([30000, 29000].map(n => [app.uno(n).clase, app.uno(n).rubro, app.uno(n).compra]), Array(2).fill(['gasto', 'Comida y salidas', 'Parrilla El Ombú']));
  // Días después, o junto a un gasto que no se comparte, es un ingreso como cualquiera.
  assert.deepEqual([28000, 50000].map(n => app.uno(n).clase), ['ingreso', 'ingreso']);
  assert.equal(app.uno(80000).rubro, 'Servicios y casa');
  app.llamar('apiEditar', { id: app.uno(29000).id, categoria: 'Otros ingresos', nota: '' });
  assert.deepEqual([app.uno(29000).clase, app.uno(-90000).devuelto], ['ingreso', 30000]);
  app.llamar('apiEditar', { id: app.uno(28000).id, categoria: 'Me devolvieron un gasto', nota: '' });
  assert.deepEqual([app.uno(28000).clase, app.uno(28000).rubro], ['gasto', undefined]);
});

test('también baja el gasto si la salida se pagó por transferencia', () => {
  const app = conMovimientos([
    ['2026-12-10T22:00:00', -58000, undefined, { tipo: 'payout', destino: '0170099220000067791111' }],
    ['2026-12-10T22:30:00', 14500, pagoDe('money_transfer'), { pagador: 'Ana Pérez' }],
    ['2026-12-11T12:00:00', 14000, pagoDe('money_transfer'), { pagador: 'Beto Gómez' }],
    ['2026-12-13T12:00:00', 14500.5, pagoDe('money_transfer'), { pagador: 'Carla Ruiz' }],
    ['2026-12-13T13:00:00', 9000, pagoDe('money_transfer'), { pagador: 'Carla Ruiz' }],
    ['2026-12-15T10:00:00', -40000, pagoDe('money_transfer')],
    ['2026-12-15T10:30:00', 20000, pagoDe('money_transfer'), { pagador: 'Juegos Ltd Sucursal Argentina' }],
    ['2026-12-15T18:00:00', 40000, pagoDe('money_transfer'), { pagador: 'Ana Pérez' }],
    ['2026-12-18T10:00:00', -25000, pagoDe('money_transfer')],
    ['2026-12-18T09:59:00', 25000, pagoDe('money_transfer'), { pagador: 'Ana Pérez' }],
  ]);
  assert.equal(app.uno(-58000).devuelto, 43000.5);
  assert.deepEqual([14500, 14000, 14500.5, 25000].map(n => [app.uno(n).clase, app.uno(n).rubro]), Array(4).fill(['gasto', 'Transferencias']));
  // Una empresa, u otro monto días después: no alcanza para suponerlo. El mismo monto a las horas, sí.
  assert.deepEqual([9000, 20000].map(n => app.uno(n).clase), ['ingreso', 'ingreso']);
  assert.deepEqual([app.uno(40000).clase, app.uno(-40000).devuelto], ['gasto', 40000]);
  assert.equal(app.uno(-25000).devuelto, 25000);
});

test('un pago apartado que nunca se confirmó es un gasto, y no se cuenta dos veces cuando se confirma', () => {
  const aparte = (monto, id, pago) => [monto, pago, { id, tipo: 'reserve_for_payment' }];
  const musica = pagoDe('recurring_payment', 'Spotify');
  const app = conMovimientos([
    ['2026-11-30T10:00:00', ...aparte(-7800, 501, musica)], ['2026-11-30T10:00:00', ...aparte(7800, 501, musica)],
    ['2026-11-30T10:00:00', -7800, musica, { id: 501 }],
    ['2026-12-10T10:00:00', -7800.01, undefined, { id: 502, tipo: 'reserve_for_pots' }],
    ['2026-12-12T10:00:00', ...aparte(-140000, 503)],
    ['2026-12-13T10:00:00', ...aparte(-7800, 504)],
  ]);
  const visibles = () => app.llamar('apiDatos').datos.movimientos.map(m => [m.monto, m.titulo, m.categoria, m.clase, Boolean(m.sinConfirmar), m.dudosa]);
  assert.deepEqual(visibles().sort((a, b) => a[0] - b[0] || a[4] - b[4]), [
    [-140000, 'Pago sin confirmar', 'Compras', 'gasto', true, true],
    [-7800, 'Spotify', 'Suscripciones', 'gasto', false, false],
    [-7800, 'Spotify', 'Suscripciones', 'gasto', true, false],
  ]);
  const abierto = movs(app).find(m => m.monto === -140000);
  assert.equal(app.llamar('apiEditar', { id: abierto.id, categoria: 'Servicios y casa', nota: 'La luz' }).ok, true);
  assert.deepEqual([app.uno(-140000).categoria, app.uno(-140000).dudosa], ['Servicios y casa', false]);

  app.mundo.agregarMovimientos_(app.mundo.leerMovimientos_().filter(m => m.ref === '503').flatMap(m => [
    { ...m, id: 'suelta', monto: 140000, categoria: '', nota: '' },
    { ...m, id: 'pago', tipo: 'payment', operacion: 'regular_payment', contraparte: 'Edesur', categoria: '', nota: '' }]));
  assert.deepEqual(visibles().filter(m => m[0] === -140000), [[-140000, 'Edesur', 'Servicios y casa', 'gasto', false, false]]);
});

test('busca el nombre de un pago sin confirmar una sola vez y anota en qué estado está', () => {
  const app = conMovimientos([
    ['2026-12-12T10:00:00', -9000, pagoDe('regular_payment', 'Farmacity', { status: 'in_process', status_detail: 'pending_capture' }), { tipo: 'reserve_for_payment' }],
    ['2026-12-12T11:00:00', -100, pagoDe('regular_payment', 'Feria')],
  ]);
  const v = app.uno(-9000);
  assert.deepEqual([v.titulo, v.categoria, v.sinConfirmar], ['Farmacity', 'Salud', true]);
  const renglones = () => Object.values(app.libros)[0].hojas.Registro.celdas.filter(f => /in_process, pending_capture/.test(f[1])).length;
  assert.equal(renglones(), 1);
  terminar(app);
  assert.equal(renglones(), 1);
});

test('no confunde rubros por pedacitos de palabras', () => {
  const casos = { 'Microsoft*almacenamien': 'Suscripciones', 'Almacén Don Pepe': 'Supermercado', 'Www.ejemplo.edu.ar': 'Educación', DIA_TIENDA_9: 'Supermercado', Primevideo: 'Suscripciones', 'Uber Eats': 'Comida y salidas', 'Dlo*didi': 'Transporte' };
  const app = conMovimientos(Object.keys(casos).map((n, i) => ['2026-12-05T10:00:00', -100 - i, pagoDe('regular_payment', n)]));
  assert.deepEqual(Object.fromEntries(movs(app).map(m => [m.titulo, m.categoria])), casos);
});

test('una planilla de la versión anterior se pone al día sin perder lo corregido', () => {
  const app = conMovimientos([
    ['2026-12-01T10:00:00', 45000, pagoDe('money_transfer', 'Varios', { payer: { id: 811 } }), { pagador: 'Ana Pérez' }],
    ['2026-12-02T10:00:00', -31000, pagoDe('money_transfer', 'Varios', { collector_id: 811 })],
    ['2026-12-03T10:00:00', -300000, pagoDe('money_transfer')],
    ['2026-12-04T10:00:00', -5000, pagoDe('regular_payment', 'Feria')],
  ]);
  movs(app);
  const { Movimientos, Reglas } = Object.values(app.libros)[0].hojas;
  Movimientos.celdas = Movimientos.celdas.map(f => f.slice(0, 13));
  Movimientos.celdas[3][11] = 'Entre mis cuentas'; Movimientos.celdas[3][12] = 'Préstamo';
  Reglas.celdas = [['nombre', 'categoria'], ['feria', 'Supermercado']];
  delete app.propiedades.VERSION;
  assert.equal(app.uno(-31000).titulo, 'Transferencia enviada');
  assert.equal(terminar(app).error, '');
  assert.equal(app.uno(-31000).titulo, 'Ana Pérez');
  assert.deepEqual([app.uno(-300000).categoria, app.uno(-300000).nota, app.uno(-300000).automatica], ['Préstamos a otros', '', false]);
  assert.equal(app.uno(-5000).categoria, 'Supermercado');
  assert.equal(Movimientos.celdas[0][13], 'persona');
  assert.equal(app.propiedades.VERSION, '9');
  assert.deepEqual(app.mundo.errores, []);
});

test('avisa en el registro si los movimientos no cierran con el saldo', () => {
  const { mundo } = crearApp(new MercadoPago());
  const texto = fin => ['DATE;SOURCE_ID;RECORD_TYPE;DESCRIPTION;NET_CREDIT_AMOUNT;NET_DEBIT_AMOUNT;BALANCE_AMOUNT',
    '2026-12-01T00:00:00.000-03:00;;initial_available_balance;;1000.00;0.00;', `2026-12-02T10:00:00.000-03:00;5;release;payment;0.00;200.00;${fin}`].join('\n');
  assert.equal(mundo.leerInforme_(texto('800.00'), []).diferencia, 0);
  assert.equal(mundo.leerInforme_(texto('750.00'), []).diferencia, -50);
});

test('la página no recibe lo que Mercado Pago aparta antes de cada pago', () => {
  const app = conectada(new MercadoPago({ movimientos: ejemplo() }));
  terminar(app);
  assert.equal(movs(app).filter(m => m.fijo).length, 2);
  assert.equal(app.llamar('apiDatos').datos.movimientos.length, ejemplo().length - 2);
});

const deposito = (cuenta, otros = {}) => pagoDe('account_fund', 'Bank Transfer', { payer: { id: 1, identification: { number: '20301112223' } }, point_of_interaction: { transaction_data: { bank_info: { payer: { account_id: cuenta } } } }, ...otros });

test('los depósitos de una misma cuenta siguen lo que se eligió para otros', () => {
  const mp = new MercadoPago({ movimientos: [
    ['2026-10-02T10:00:00', 300000, '444'], ['2026-10-09T10:00:00', 310000, '444'], ['2026-10-16T10:00:00', 420000, '444'], ['2026-10-17T10:00:00', 300001, '555'],
  ].map(([t, monto, cuenta], i) => ({ ms: ar(t), id: 71000 + i, tipo: 'payment', monto, pago: deposito(cuenta) })) });
  mp.documento = '30111222';
  const app = conectada(mp); terminar(app);
  const uno = n => movs(app).find(m => m.monto === n);
  assert.deepEqual([uno(300000).titulo, uno(300000).categoria, uno(300000).dudosa], ['Ingreso por transferencia', 'Transferencias recibidas', true]);
  app.llamar('apiEditar', { id: uno(300000).id, categoria: 'Sueldo' });
  assert.equal(uno(420000).categoria, 'Transferencias recibidas', 'con uno solo no alcanza');
  app.llamar('apiEditar', { id: uno(310000).id, categoria: 'Sueldo' });
  assert.deepEqual([uno(420000).categoria, uno(420000).aprendida, uno(420000).dudosa], ['Sueldo', true, false]);
  assert.equal(uno(300001).categoria, 'Transferencias recibidas', 'viene de otra cuenta');
});

test('sin ningún dato de quién manda, se guía por montos parecidos', () => {
  const app = conMovimientos([['2026-12-04T10:00:00', 300000], ['2026-12-11T10:00:00', 300002], ['2026-12-18T10:00:00', 310000], ['2026-12-19T10:00:00', 700000]]
    .map(([t, monto]) => [t, monto, pagoDe('account_fund', 'Bank Transfer')]));
  for (const n of [300000, 300002]) app.llamar('apiEditar', { id: app.uno(n).id, categoria: 'Sueldo' });
  assert.deepEqual([310000, 700000].map(n => app.uno(n).categoria), ['Sueldo', 'Transferencias recibidas']);
  const registro = Object.values(app.libros)[0].hojas.Registro.celdas.map(f => f[1]);
  assert.equal(registro.filter(t => t.startsWith('Un depósito vino sin nombre')).length, 1);
});

test('una regla vale aunque el nombre venga en otro orden, y no para otra persona', () => {
  const app = conMovimientos([
    ['2026-12-04T10:00:00', 250000, pagoDe('account_fund', 'Bank Transfer', { payer: { first_name: 'GÓMEZ BETO', last_name: 'ANDRÉS' } })],
    ['2026-12-05T10:00:00', 260000, pagoDe('money_transfer'), { pagador: 'Beto Ruiz' }],
  ]);
  app.mundo.guardarRegla_('Beto Gómez', 1, 'Sueldo');
  assert.deepEqual([250000, 260000].map(n => app.uno(n).categoria), ['Sueldo', 'Transferencias recibidas']);
});

test('si un comercio reembolsa, baja el rubro de esa compra', () => {
  const app = conMovimientos([
    ['2026-12-04T10:00:00', -50000, pagoDe('regular_payment', 'Farmacity')],
    ['2026-12-06T10:00:00', 20000, undefined, { id: 70000, tipo: 'refund' }],
    ['2026-12-07T10:00:00', -2000, pagoDe('investment', '')],
  ]);
  assert.deepEqual([app.uno(20000).clase, app.uno(20000).rubro, app.uno(-50000).devuelto], ['gasto', 'Salud', 20000]);
  assert.equal(app.uno(-2000).clase, 'interno');
});

test('lo de hoy no espera a que terminen de llegar los meses viejos', () => {
  const mp = new MercadoPago({ movimientos: ejemplo() });
  const reloj = { ahora: AHORA };
  // Los meses viejos quedan trabados; el mes en curso llega.
  mp.fallar = (m, camino) => {
    const t = mp.tareas.find(x => camino.endsWith('/task/' + x.id));
    return t && t.end_date < '2026-12-02' ? [200, { status: 'pending' }] : null;
  };
  const app = conectada(mp, reloj);
  for (let i = 0; i < 3; i++) app.llamar('apiAvanzar');
  mp.movimientos.push({ ms: ar('2026-12-27T21:00:00'), id: 90500, tipo: 'payment', monto: -4321 });
  reloj.ahora += 2 * 36e5;
  assert.equal(app.llamar('apiActualizar').datos.trabajando, true);
  for (let i = 0; i < 3; i++) app.llamar('apiAvanzar');
  assert.ok(movs(app).some(m => m.monto === -4321));
  mp.fallar = () => null;
  assert.equal(terminar(app).listos, 13);
  assert.equal(movs(app).length, ejemplo().length + 1);
});

/* -------------------------------------------------- Ganancia de un préstamo */

const PRESTAMO = 'Préstamos a otros';

test('de un préstamo solo es ganancia lo que devuelven de más', () => {
  const app = conMovimientos([
    ['2026-12-01T10:00:00', -300000, pagoDe('money_transfer')],
    ['2026-12-20T10:00:00', 450000, pagoDe('money_transfer'), { pagador: 'Ana Pérez' }],
  ]);
  app.mundo.guardarRegla_('Ana Pérez', 1, PRESTAMO);
  assert.deepEqual([app.uno(450000).clase, app.uno(450000).ganancia], ['prestamo', 150000]);
});

test('lo prestado en otro mes se descuenta antes de contar ganancia, también en partes', () => {
  const app = conMovimientos([
    ['2026-10-05T10:00:00', -500000, pagoDe('money_transfer')],
    ['2026-10-20T10:00:00', 200000.5, pagoDe('money_transfer'), { pagador: 'Ana Pérez' }],
    ['2026-11-03T10:00:00', 350000, pagoDe('money_transfer'), { pagador: 'Ana Pérez' }],
    ['2026-11-10T10:00:00', -200000, pagoDe('money_transfer')],
    ['2026-12-02T10:00:00', 260000, pagoDe('money_transfer'), { pagador: 'Ana Pérez' }],
    ['2026-12-10T10:00:00', -400000, pagoDe('money_transfer')],
  ]);
  app.mundo.guardarRegla_('Ana Pérez', 1, PRESTAMO);
  assert.deepEqual([200000.5, 350000, 260000].map(n => app.uno(n).ganancia), [0, 50000.5, 60000]);
});

test('una devolución sin préstamo anterior no se cuenta como ganancia', () => {
  const app = conMovimientos([
    ['2026-12-01T10:00:00', 450000, pagoDe('money_transfer'), { pagador: 'Ana Pérez' }],
    ['2026-12-02T10:00:00', -300000, pagoDe('money_transfer')],
  ]);
  app.mundo.guardarRegla_('Ana Pérez', 1, PRESTAMO);
  assert.deepEqual([app.uno(450000).ganancia, app.uno(450000).sinOrigen], [undefined, true]);
});

test('lo que devuelve una persona no paga lo que le prestaste a otra', () => {
  const de = (id, otros) => pagoDe('money_transfer', 'Varios', { payer: { id }, collector_id: 1, ...otros });
  const a = id => pagoDe('money_transfer', 'Varios', { payer: { id: 1 }, collector_id: id });
  const app = conMovimientos([
    ['2026-12-01T10:00:00', -300000, a(811)],
    ['2026-12-02T10:00:00', -400000, a(822)],
    ['2026-12-10T10:00:00', 500000, de(822), { pagador: 'Beto Gómez' }],
    ['2026-12-11T10:00:00', 1000, de(811), { pagador: 'Ana Pérez' }],
  ]);
  for (const n of ['Ana Pérez', 'Beto Gómez']) app.mundo.guardarRegla_(n, 1, PRESTAMO);
  assert.deepEqual([500000, 1000].map(n => app.uno(n).ganancia), [100000, 0]);
});

test('lo que vuelve de otra cuenta propia no es un ingreso', () => {
  const lista = [
    ['2026-12-05T10:00:00', -250000, undefined, { tipo: 'payout', destino: '0000003100000000000777' }],
    ['2026-12-05T10:20:00', 180000, pagoDe('account_fund', 'Bank Transfer')],
    ['2026-12-05T10:21:00', 74000, pagoDe('account_fund', 'Bank Transfer')],
    ['2026-12-05T10:22:00', 90000, pagoDe('account_fund', 'Bank Transfer')],
  ];
  const app = conMovimientos(lista);
  assert.deepEqual([180000, 74000, 90000].map(n => app.uno(n).clase), ['ingreso', 'ingreso', 'ingreso']);
  app.llamar('apiEditar', { id: app.uno(-250000).id, categoria: 'Entre mis cuentas', siempre: true });
  assert.deepEqual([180000, 74000, 90000].map(n => app.uno(n).clase), ['interno', 'interno', 'ingreso']);
  assert.deepEqual([app.uno(180000).volvio, app.uno(180000).dudosa, app.uno(74000).dudosa], [true, true, false]);
});

const de = (id, otros) => pagoDe('money_transfer', 'Varios', { payer: { id }, collector_id: 1, ...otros });
const a = id => pagoDe('money_transfer', 'Varios', { payer: { id: 1 }, collector_id: id });
const resultado = app => Math.round((suma(movs(app), 'ingreso') + suma(movs(app), 'gasto') + movs(app).reduce((s, m) => s + (m.ganancia || 0), 0)) * 100) / 100;

test('lo que va y vuelve de la misma cuenta suma y resta', () => {
  const app = conMovimientos([
    ['2026-12-01T10:00:00', -150500, a(811)],
    ['2026-12-09T10:00:00', 150000, de(811), { pagador: 'Ana Pérez' }],
    ['2026-12-10T10:00:00', -61000, a(822)],
    ['2026-12-11T10:00:00', 21000, de(822), { pagador: 'Beto Gómez' }],
    ['2026-12-12T10:00:00', 33000, de(833), { pagador: 'Carla Ruiz' }],
    ['2026-12-12T20:00:00', -33000, a(833)],
    ['2026-12-14T10:00:00', -45000, a(844)],
    ['2026-12-14T20:00:00', 45000, de(855), { pagador: 'Dora Sosa' }],
  ]);
  assert.deepEqual([150000, 21000, 33000].map(n => [app.uno(n).clase, app.uno(n).dudosa]), Array(3).fill(['gasto', false]));
  assert.deepEqual([-150500, -61000, -33000].map(n => app.uno(n).devuelto), [150000, 21000, 33000]);
  // Mandarle a una persona y recibir de otra no es ida y vuelta, aunque sea el mismo monto.
  assert.equal(app.uno(45000).clase, 'ingreso');
  assert.equal(resultado(app), -500 - 40000);
});

test('si la misma persona devuelve bastante más, solo la diferencia es ganancia', () => {
  const app = conMovimientos([
    ['2026-12-01T10:00:00', -300000, a(811)],
    ['2026-12-10T10:00:00', 200000, de(811), { pagador: 'Ana Pérez' }],
    ['2026-12-20T10:00:00', 250000, de(811), { pagador: 'Ana Pérez' }],
    ['2026-12-02T10:00:00', -130000, a(822)],
    ['2026-12-05T10:00:00', 170000, de(822), { pagador: 'Beto Gómez' }],
  ]);
  assert.deepEqual([200000, 250000, 170000].map(n => [app.uno(n).clase, app.uno(n).ganancia]), [['prestamo', 0], ['prestamo', 150000], ['prestamo', 40000]]);
  assert.equal(app.uno(-130000).clase, 'prestamo');
  assert.equal(resultado(app), 190000);
});

test('sin saber a quién fue, supone que volvió solo si es el mismo monto y llega cerca', () => {
  const app = conMovimientos([
    ['2026-12-01T10:00:00', -870000, pagoDe('money_transfer')],
    ['2026-12-02T09:00:00', 870000, pagoDe('money_transfer'), { pagador: 'Ana Pérez' }],
    ['2026-12-05T10:00:00', -52000, pagoDe('money_transfer')],
    ['2026-12-09T10:00:00', 52000, pagoDe('money_transfer'), { pagador: 'Ana Pérez' }],
    ['2026-12-12T10:00:00', -47000, pagoDe('money_transfer')],
    ['2026-12-13T10:00:00', 49000, pagoDe('money_transfer'), { pagador: 'Ana Pérez' }],
    ['2026-12-15T10:00:00', -640000, undefined, { tipo: 'payout', destino: '0000003100000000000777' }],
    ['2026-12-22T10:00:00', 625000, pagoDe('account_fund', 'Bank Transfer')],
  ]);
  assert.deepEqual([870000, 52000, 49000, 625000].map(n => app.uno(n).clase), ['gasto', 'ingreso', 'ingreso', 'interno']);
  assert.deepEqual([app.uno(-870000).devuelto, app.uno(-640000).clase, app.uno(625000).dudosa], [870000, 'interno', true]);
  app.llamar('apiEditar', { id: app.uno(870000).id, categoria: 'Otros ingresos', nota: '' });
  assert.deepEqual([app.uno(870000).clase, app.uno(-870000).devuelto], ['ingreso', undefined]);
});

test('el depósito que se repite es el sueldo, y no la vuelta de un préstamo del mismo monto', () => {
  const deposito = (dia, monto) => [dia, monto, pagoDe('account_fund', 'Bank Transfer')];
  const app = conMovimientos([
    deposito('2026-11-06T10:00:00', 210000), deposito('2026-11-13T10:00:00', 210000), deposito('2026-11-20T10:00:00', 420000),
    deposito('2026-12-04T10:00:00', 210000), deposito('2026-12-11T10:00:00', 210000), deposito('2026-12-12T10:00:00', 160000),
    ['2026-12-11T09:00:00', -210000, undefined, { tipo: 'payout', destino: '0000003100000000000777' }],
  ]);
  assert.deepEqual(movs(app).filter(m => m.monto > 0).map(m => m.categoria).sort(), [...Array(5).fill('Sueldo'), 'Transferencias recibidas']);
  assert.equal(app.uno(-210000).clase, 'gasto');
  assert.equal(app.uno(420000).dudosa, false);
});

test('la página se puede mostrar dentro de la aplicación instalada', () => {
  const { mundo } = crearApp(new MercadoPago());
  const pedido = {};
  const pagina = new Proxy({}, { get: (_, f) => (...a) => { (pedido[f] ||= []).push(a); return pagina; } });
  mundo.HtmlService = { XFrameOptionsMode: { ALLOWALL: 'todas' }, createHtmlOutputFromFile: () => pagina };
  mundo.doGet();
  assert.deepEqual(pedido.setXFrameOptionsMode, [['todas']]);
});

/* Avisos de BBVA, con datos inventados y la misma forma que los de verdad. */
const BBVA = 'BBVA <avisos@bbva.com.ar>';
const YO = '20-30111222-9', OTRA = '27-28999888-1';
const filaDeAviso = c => '<tr>' + c.map(x => `<td class="t"><p>&nbsp;<span>${x}</span></p></td>`).join('') + '</tr>';
const avisoCompleto = ({ ms, nombre = 'Juana Mu&ntilde;oz', cuil = OTRA, importe, cuando, numero, motivo = 'VARIOS' }) => ({
  ms, de: BBVA, asunto: 'Realizaste una transferencia',
  html: `<html><head><style>.a td { color: red }</style></head><body><table class="table-desktop">${filaDeAviso(['Destinatario', 'CUIL'])}${filaDeAviso([nombre, cuil])}${filaDeAviso(['CBU', 'Importe'])}${filaDeAviso(['0000003100011122233344', importe])}`
    + `${filaDeAviso(['Fecha y hora', 'N&uacute;mero de referencia'])}${filaDeAviso([cuando, numero])}</table><table class="card-style-mobile">`
    + [['Destinatario', nombre], ['CUIL', cuil], ['Importe', importe], ['Fecha y hora', cuando], ['N&uacute;mero de referencia', numero], ['Motivo', motivo]].map(([a, b]) => filaDeAviso([a]) + filaDeAviso([b])).join('') + '</table></body></html>',
});
const avisoCorto = ({ ms, importe, dia, cuit = OTRA, entra }) => ({
  ms, de: BBVA, asunto: 'Mensajes y Avisos por e-mail - AVISO TRANSFERENCIA INMEDIATA ' + (entra ? 'ACREDITADA' : 'DEBITADA'), enBase64: true,
  html: '<table>' + [['Fecha', dia], ['N&uacute;mero cuenta', '123-456789/0'], [entra ? 'CBU origen' : 'CVU destino', '0000003100011122233344'], [entra ? 'CUIT origen' : 'CUIT destino', cuit], ['Importe', importe]].map(filaDeAviso).join('') + '</table>',
});
const conAvisos = (mails, reloj = { ahora: AHORA }) => {
  const correo = new Correo(mails);
  const mp = new MercadoPago({ movimientos: ejemplo() });
  mp.documento = '30111222';
  const app = crearApp(mp, reloj, correo);
  assert.equal(app.llamar('apiGuardarClave', CLAVE).ok, true);
  terminar(app);
  return { app, correo, mp };
};
const deBbva = app => movs(app).filter(m => m.origen === 'BBVA').sort((a, b) => (a.fecha < b.fecha ? -1 : 1));

test('los avisos de BBVA se anotan una sola vez, sin lo que va a una cuenta propia', () => {
  const t1 = ar('2026-12-20T16:42:10'), t2 = ar('2026-12-21T10:00:30'), t3 = ar('2026-12-22T09:00:00'), t4 = ar('2026-12-23T12:30:00');
  const { app, correo } = conAvisos([
    avisoCorto({ ms: t1 - 5000, importe: 'ARS 640.000,00', dia: '20/12/2026' }),
    avisoCompleto({ ms: t1, importe: '$ 640.000,00', cuando: '20/12/2026 - 16:42', numero: '7001', motivo: 'Alquiler' }),
    avisoCompleto({ ms: t2, nombre: 'Yo', cuil: YO, importe: '$ 48.000,00', cuando: '21/12/2026 - 10:00', numero: '7002' }),
    avisoCorto({ ms: t2 + 9000, importe: 'ARS 48.000,00', dia: '21/12/2026', cuit: YO }),
    avisoCorto({ ms: t3, importe: 'ARS 1.234,56', dia: '22/12/2026' }),
    avisoCorto({ ms: t4, importe: 'ARS 30.000,00', dia: '23/12/2026', entra: true }),
    { ms: t4, de: BBVA, asunto: 'Tu código de seguridad', html: '<p>000000</p>' },
    { ...avisoCompleto({ ms: t4, importe: '$ 9,00', cuando: '23/12/2026 - 12:00', numero: '9' }), de: '"avisos@bbva.com.ar" <otro@ejemplo.com>' },
  ]);
  for (let i = 0; i < 3; i++) { assert.equal(app.llamar('apiActualizar').ok, true); terminar(app); app.reloj.ahora += 4 * 36e5; }
  assert.deepEqual(deBbva(app).map(m => [m.fecha, m.monto, m.clase, m.titulo]), [
    ['2026-12-20T16:42:00', -640000, 'gasto', 'Juana Muñoz'],
    ['2026-12-22T09:00:00', -1234.56, 'gasto', 'Juana Muñoz'],
    ['2026-12-23T12:30:00', 30000, 'gasto', 'Juana Muñoz'], // Volvió una parte de lo que le mandó.
  ]);
  assert.equal(correo.abiertos.some(a => /seguridad/.test(a)), false, 'no abre otros mails');
  const e = app.llamar('apiDatos').datos.estado;
  assert.equal(e.avisos.error, '');
  assert.ok(e.avisos.hasta > 0);
});

test('un aviso de BBVA que llega tarde no repite la transferencia', () => {
  const t = ar('2026-12-27T19:38:00'), reloj = { ahora: AHORA };
  const { app, correo } = conAvisos([avisoCorto({ ms: t, importe: 'ARS 5.000,00', dia: '27/12/2026' })], reloj);
  app.llamar('apiActualizar');
  assert.equal(deBbva(app).length, 0, 'espera al aviso con el nombre');
  reloj.ahora += 20 * 6e4;
  app.llamar('apiActualizar');
  assert.equal(deBbva(app).length, 1);
  correo.mails.push(avisoCompleto({ ms: reloj.ahora - 1000, importe: '$ 5.000,00', cuando: '27/12/2026 - 19:38', numero: '7005' }));
  app.llamar('apiActualizar');
  assert.equal(deBbva(app).length, 1);
  // Otra igual el mismo día sí cuenta.
  correo.mails.push(avisoCompleto({ ms: reloj.ahora - 500, importe: '$ 5.000,00', cuando: '27/12/2026 - 19:59', numero: '7006' }));
  app.llamar('apiActualizar');
  app.llamar('apiActualizar');
  assert.equal(deBbva(app).length, 2);
});

test('si no puede leer el mail avisa, y Mercado Pago sigue andando', () => {
  const { app, correo, mp } = conAvisos([avisoCompleto({ ms: AHORA - 36e5, importe: '$ 7.000,00', cuando: '27/12/2026 - 18:40', numero: '7010' })]);
  correo.fallar = () => 'Request had insufficient authentication scopes.';
  mp.movimientos.push({ ms: AHORA - 6e5, id: 99100, tipo: 'payment', monto: -321, pago: { description: 'Kiosco', operation_type: 'regular_payment' } });
  app.reloj.ahora += 4 * 36e5;
  const r = app.llamar('apiActualizar');
  assert.equal(r.ok, true);
  assert.match(r.datos.avisos.error, /permiso/);
  assert.equal(terminar(app).error, '');
  assert.ok(movs(app).some(m => m.monto === -321));
  assert.equal(deBbva(app).length, 0);
  correo.fallar = () => null;
  app.reloj.ahora += 4 * 36e5;
  app.mundo.actualizacionAutomatica();
  assert.equal(deBbva(app).length, 1, 'lo lee solo cuando vuelve el permiso');
  // Sin el servicio agregado, la app anda igual y dice que falta.
  const sin = conectada(new MercadoPago({ movimientos: ejemplo() }));
  assert.equal(sin.llamar('apiActualizar').datos.avisos, null);
});
