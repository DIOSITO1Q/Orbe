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
