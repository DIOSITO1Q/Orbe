import test from 'node:test';
import assert from 'node:assert/strict';
import { CLAVE, MercadoPago, crearApp, terminar } from './google-simulado.mjs';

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
const movs = app => app.llamar('apiDatos').datos.movimientos;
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
