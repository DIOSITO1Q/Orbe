/* Conecta la página con el motor. En Google, esto lo hace google.script.run. */
(function () {
  window.ORBE_CELULAR = { version: '@VERSION@' };
  var motor = new Worker('motor.js'), esperando = {}, numero = 0;
  motor.onmessage = function (m) {
    var e = esperando[m.data.numero];
    delete esperando[m.data.numero];
    if (e) e.bien(m.data.texto);
  };
  motor.onerror = function () { Object.keys(esperando).forEach(function (n) { var e = esperando[n]; delete esperando[n]; e.mal(); }); };
  function cadena(bien, mal) {
    return new Proxy({}, { get: function (_, f) {
      if (f === 'withSuccessHandler') return function (g) { return cadena(g, mal); };
      if (f === 'withFailureHandler') return function (g) { return cadena(bien, g); };
      return function (a) { esperando[++numero] = { bien: bien, mal: mal }; motor.postMessage({ numero: numero, funcion: f, argumento: a }); };
    } });
  }
  window.google = { script: { run: cadena() } };

  /** Lo que solo puede hacer la aplicación: 'copia', 'novedades', 'actualizar', 'lista'. */
  window.ORBE_CELULAR.pedir = function (que) {
    return fetch('aplicacion/' + que, { method: 'POST' }).then(function (r) {
      return r.json().then(function (d) { if (!r.ok) throw new Error(d.mensaje); return d; });
    });
  };
})();
