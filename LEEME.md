# Orbe

App personal de gastos para el celular. Trae sola los movimientos de Mercado Pago,
lee los avisos de transferencias de BBVA y muestra cuánto entró, cuánto se gastó y
cuánto quedó cada mes.

Se puede usar de dos formas, con el mismo código:

- Como aplicación de Android. Todo queda en el teléfono.
- En Google Apps Script, dentro de la cuenta de Google de su dueño. Los movimientos
  se guardan en una planilla privada de esa misma cuenta.

No usa ningún otro servidor.

Para instalarla, seguí [INSTALAR.md](INSTALAR.md).

## Qué hay

| Lugar | Para qué |
|---|---|
| `src/Codigo.gs` | Conexión con Mercado Pago, avisos de BBVA, planilla y clasificación |
| `src/Index.html` | La pantalla |
| `src/appsscript.json` | Permisos, y acceso solo para el dueño |
| `listo/` | El código en un solo archivo, y los permisos, para copiar y pegar |
| `android/` | La aplicación de Android: la pantalla, el servidor interno y el motor |
| `listo/Orbe.apk` | La aplicación, para instalar |
| `listo/celular*` | Lo que bajan las aplicaciones ya instaladas para actualizarse, con su firma |
| `docs/` | El marco con ícono que se instala en el celular. No tiene datos |
| `pruebas/` | Pruebas con un Google, un Gmail y un Mercado Pago simulados |

## Probar sin cuentas reales

```
node --test "pruebas/*.test.mjs"
node herramientas/demo.mjs            # con datos inventados
node herramientas/demo.mjs --vacia    # como la primera vez
node herramientas/armar.mjs           # rehace la carpeta listo/
```

## La aplicación de Android

Muestra la misma página, y corre el mismo `Codigo.gs`, pero adentro del teléfono. Un
servidor interno, que solo atiende a la propia aplicación, le da a `Codigo.gs` lo que en
Google serían la planilla y los pedidos a internet. Hacia afuera habla solo con Mercado
Pago y, para buscar versiones nuevas, con GitHub. El único permiso que pide es internet.

Las versiones nuevas de la página y del motor se instalan desde Ajustes. La aplicación
solo acepta las firmadas con una llave que no está en este repositorio.

```
node herramientas/armar-android.mjs <llaves> <herramientas>    # arma listo/Orbe.apk
JSON_JAR=<json.jar> NODE_PATH=$(npm root -g) node --test pruebas/android/*.test.mjs
```

Para publicar una versión: subir `VERSION` en `src/Codigo.gs`, armar las dos (`armar.mjs`
y `armar-android.mjs`) y subir los cambios. Si la página nueva necesita algo que la
aplicación instalada no tiene, subir también `APLICACION` en `Novedades.java`: entonces
pide bajar `Orbe.apk` de nuevo. Siempre con las mismas llaves, o no se puede instalar encima.

## La clave de Mercado Pago

Se carga desde la app, en Ajustes. Queda en las propiedades privadas del usuario
en Google o, en la aplicación de Android, cifrada en el teléfono. No va en este repositorio, que es público, ni en la planilla.

## Los avisos de BBVA

BBVA no ofrece conexión para cuentas personales, pero avisa por mail cada transferencia.
Con el permiso `gmail.readonly`, Orbe busca solo los avisos de transferencias de
`avisos@bbva.com.ar` y anota las que van a otra persona o vienen de otra persona. Las que
van o vienen de una cuenta propia, según el documento, no se anotan: ya figuran del lado
de Mercado Pago. De cada transferencia suelen llegar dos mails y se cuenta una sola vez.

Los pagos con tarjeta y los retiros del cajero todavía no los lee. BBVA puede avisar los
pagos con tarjeta por mail, pero hay que activarlo en su Banca Online. Sin el permiso, o si Gmail falla, lo demás sigue andando y Ajustes lo dice.

## Cómo cuenta la plata

- Una devolución de una compra baja el gasto: no suma como ingreso.
- Las transferencias enviadas cuentan como gasto. Si fueron a otra cuenta propia,
  se marcan "Entre mis cuentas" y dejan de contar.
- Mover plata a la reserva de Mercado Pago, o sacarla, no cuenta.
- Una transferencia enviada de 200.000 o más, en múltiplos de 100.000, se toma como
  préstamo: no es gasto. De lo que devuelven se descuenta primero lo prestado, aunque
  haya sido en otro mes, y solo lo que sobra cuenta como ganancia.
- Si se le manda plata a una cuenta y esa misma cuenta la devuelve, o al revés, suma y
  resta: no es gasto ni ingreso. Si vuelve una parte, baja lo que se mandó. Si vuelve
  bastante más, se toma como préstamo y solo la diferencia es ganancia.
- Mercado Pago no siempre dice a quién se le mandó. En ese caso se supone que volvió solo
  si es el mismo monto, de 20.000 o más, y vuelve dentro de los tres días.
- Un depósito sin nombre que se repite cuatro veces o más, de 100.000 o más, se toma como
  sueldo, también si llegan dos juntos.
- Un depósito sin nombre que llega poco después de mandar plata a otra cuenta propia,
  y no la supera, se toma como esa plata que vuelve.
- Si alguien transfiere su parte poco después de una compra, baja ese gasto.
- Los depósitos de un banco pueden venir sin nombre: siguen la categoría que ya se
  eligió para otros de la misma cuenta o, si no se sabe la cuenta, de un monto parecido.
- Las transferencias grandes que no se explican solas aparecen como preguntas en el
  Resumen, para contestar con un toque.
- Lo que se elige a mano siempre manda sobre lo automático.
- Pesos y dólares van por separado, sin convertir.
- Antes de cada pago Mercado Pago aparta la plata, la suelta y anota el pago: cuenta una
  sola vez. Si la apartó y nunca anotó el pago, esa plata ya salió del saldo: aparece como
  gasto sin confirmar y se corrige solo cuando el pago se confirma o la plata vuelve.

## La aplicación del celular

Google muestra las apps de Apps Script dentro de su propia página, y Chrome no deja
instalar esa página sin su barra. Por eso `docs/` tiene un marco instalable, publicado
con GitHub Pages, que abre la Orbe de cada uno adentro. El marco solo guarda la
dirección, en el celular. Los datos no pasan por ahí: siguen en la cuenta de Google.
Orbe permite que la muestre ese marco y se niega si la muestra cualquier otra página.
