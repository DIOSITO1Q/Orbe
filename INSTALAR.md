# Cómo instalar Orbe

Hay dos formas. Elegí una:

- **[En el celular](#en-el-celular-android):** una aplicación de Android, sin PC. Es la más
  fácil. Los datos quedan en el teléfono.
- **[En tu cuenta de Google](#en-tu-cuenta-de-google):** lleva más pasos y una PC. Los datos
  quedan en una planilla tuya, y también lee los avisos de BBVA.

## En el celular (Android)

1. **Solo en Samsung:** entrá a Ajustes, **Seguridad y privacidad**, **Bloqueador
   automático**, y apagalo. Si no, el teléfono no deja instalar nada que no venga de una tienda.
2. Abrí en el celular [este link](https://github.com/DIOSITO1Q/Orbe/raw/HEAD/listo/Orbe.apk).
   Baja el archivo `Orbe.apk`. Tocalo para abrirlo.
3. Android pregunta si Chrome puede instalar aplicaciones: permitilo. Si avisa que no
   conoce la aplicación, es porque no está en Google Play: elegí instalarla igual.
4. Abrí Orbe. Si ya lo usabas en la PC, tocá primero **Traer una copia** y elegí el archivo
   de tus datos: ahí está lo que ya aclaraste, y sin eso los totales pueden dar de más.
   Después tocá **Conectar**, seguí los pasos de la pantalla y pegá tu Access Token de
   Mercado Pago. No se lo mandes a nadie: con esa clave se puede operar tu cuenta.
5. Volvé a prender el **Bloqueador automático**. Orbe sigue andando igual.

La copia también se puede traer más tarde, desde Ajustes. No borra nada.

**Versiones nuevas:** Orbe avisa cuando hay una. En Ajustes, tocá **Actualizar**.

**Si cambiás de teléfono:** antes, en Ajustes, tocá **Guardar una copia**. La clave de
Mercado Pago no va en la copia, así que en el teléfono nuevo la cargás otra vez.

## En tu cuenta de Google

Se hace una sola vez. Los pasos 1 y 2 conviene hacerlos en la PC, porque el
editor de Google es incómodo en el celular. Los pasos 3 y 4 se hacen en el celular.

Algunos botones pueden tener un nombre apenas distinto en tu pantalla.

## 1. Pegar la app en tu cuenta de Google (PC)

1. Entrá a <https://script.new> con la cuenta de Google que usás en el celular.
   Se abre un proyecto nuevo.
2. En otra pestaña abrí [el código de Orbe](https://github.com/DIOSITO1Q/Orbe/blob/claude/project-thread-ie3hez/listo/Orbe.gs)
   y tocá el botón de copiar (dos cuadraditos, arriba a la derecha del código).
3. Volvé al proyecto. Borrá todo lo que haya escrito y pegá.
4. Arriba, donde dice "Proyecto sin título", poné **Orbe**. Guardá con Ctrl + S.
5. Seguí los pasos 1 a 3 de [Avisos de BBVA](#avisos-de-bbva-pc), más abajo. Si no
   usás BBVA, salteá este punto: Orbe anda igual y no te pide permiso para el mail.

## 2. Activarla y darle permiso (PC)

1. Arriba a la derecha: **Implementar** y después **Nueva implementación**.
2. Tocá la rueda dentada y elegí **Aplicación web**.
3. En "Ejecutar como" dejá **Yo**. En "Quién tiene acceso" dejá **Solo yo**.
   Así nadie más puede abrirla, aunque tenga el link.
4. Tocá **Implementar** y después **Autorizar acceso**. Elegí tu cuenta.
5. Google avisa que no verificó la app. Es normal: la app es tuya y no pasó por
   su revisión. Tocá **Configuración avanzada** y después **Ir a Orbe**.
6. Marcá todos los permisos y tocá **Continuar**. Son estos:
   - Planillas: ahí guarda tus movimientos. Google da este permiso para todas
     tus planillas, pero Orbe solo usa la que crea.
   - Conectarse a un servicio externo: es Mercado Pago.
   - Ejecutarse cuando no estás: para actualizarse sola.
   - Ver tus mails, solo si hiciste el punto 5: para los avisos de BBVA.
7. Copiá la dirección que aparece, la que termina en `/exec`, y mandátela al
   celular.

## 3. Conectar Mercado Pago (celular)

1. Abrí la dirección en Chrome y tocá **Conectar**.
2. Seguí los pasos de la pantalla: abrís tus integraciones de Mercado Pago,
   creás una aplicación, entrás a Credenciales de producción y copiás el
   **Access Token**.
3. Si para activar las credenciales te pide un sitio web, poné la dirección de Orbe.
4. Pegá el Access Token en Orbe y tocá **Guardar y conectar**.

No le mandes esa clave a nadie, tampoco por chat: con ella se puede operar tu cuenta.

## 4. Instalarla como aplicación (celular)

Así queda con su ícono y se abre sin la barra del navegador.

La primera vez hay que encender la página que hace de marco. Está en este
repositorio, en `docs/`, y no tiene ningún dato:

1. En GitHub, entrá a [Settings, Pages](https://github.com/DIOSITO1Q/Orbe/settings/pages).
2. En "Branch" elegí `claude/project-thread-ie3hez`, en la carpeta elegí `/docs`
   y tocá **Save**. Tarda unos minutos en quedar lista.

Después, en el celular:

1. Abrí Orbe en Chrome y copiá la dirección de la barra de arriba.
2. Entrá a <https://diosito1q.github.io/Orbe/>, pegala y tocá **Seguir**.
3. Tocá **Instalar Orbe**.

Si antes habías agregado Orbe a la pantalla principal, borrá ese ícono viejo.

## Avisos de BBVA (PC)

BBVA no deja conectar cuentas personales a otras apps, pero manda un mail por cada
transferencia. Orbe puede leer esos mails y anotarlas.

Google da el permiso para ver todo el correo: no tiene uno más chico. Orbe solo busca
y abre los avisos de transferencias de `avisos@bbva.com.ar`, y no puede mandar ni
borrar nada.

1. En tu proyecto **Orbe**, tocá la rueda dentada de la izquierda (Configuración del
   proyecto) y marcá **Mostrar el archivo de manifiesto "appsscript.json" en el editor**.
2. Volvé al editor (el ícono `< >`) y abrí el archivo **appsscript.json**.
3. Copiá [este texto](https://github.com/DIOSITO1Q/Orbe/blob/claude/project-thread-ie3hez/listo/appsscript.json),
   borrá todo lo que haya en ese archivo, pegá y guardá con Ctrl + S.
4. Abrí el otro archivo, el del código. Arriba, al lado de **Ejecutar**, elegí
   `actualizacionAutomatica` y tocá **Ejecutar**. Google pide el permiso nuevo: tocá
   **Revisar permisos**, elegí tu cuenta, **Configuración avanzada**, **Ir a Orbe**,
   marcá todo y **Continuar**.
5. Publicá la versión nueva: pasos 3 y 4 de [Actualizar Orbe](#actualizar-orbe-a-una-versión-nueva-pc).

Si es la primera vez que instalás Orbe, alcanza con los pasos 1 a 3.

Orbe todavía no lee los pagos con tarjeta ni la plata que sacás del cajero. Eso se carga
a mano con el botón **Cargar**.

## Si algo falla

- **"No se puede abrir el archivo" en el celular:** suele pasar si hay varias
  cuentas de Google abiertas en Chrome. Probá entrando solo con la cuenta donde
  instalaste Orbe.
- **La aplicación instalada dice "No se abrió":** tocá **Entrar con Google**, elegí
  tu cuenta y volvé a probar. Si sigue igual, falta pegar la última versión del código.
- **"Mercado Pago rechazó la clave":** copiala de nuevo y cargala en Ajustes.
- **Ajustes dice que falta el permiso de BBVA:** repetí el paso 4 de
  [Avisos de BBVA](#avisos-de-bbva-pc) y fijate de marcar todos los permisos.

## Actualizar Orbe a una versión nueva (PC)

1. Abrí tu proyecto **Orbe** en <https://script.google.com>.
2. Copiá otra vez el código (paso 1.2), borrá todo lo que hay en el proyecto, pegá
   y guardá con Ctrl + S.
3. Tocá **Implementar** y después **Gestionar implementaciones** (o "Administrar").
4. Tocá el lápiz. En "Versión" elegí **Nueva versión** y tocá **Implementar**.

La dirección, tus datos y la clave quedan igual. No crees una implementación
nueva: eso te daría otra dirección.
