# Cómo instalar Orbe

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

## 2. Activarla y darle permiso (PC)

1. Arriba a la derecha: **Implementar** y después **Nueva implementación**.
2. Tocá la rueda dentada y elegí **Aplicación web**.
3. En "Ejecutar como" dejá **Yo**. En "Quién tiene acceso" dejá **Solo yo**.
   Así nadie más puede abrirla, aunque tenga el link.
4. Tocá **Implementar** y después **Autorizar acceso**. Elegí tu cuenta.
5. Google avisa que no verificó la app. Es normal: la app es tuya y no pasó por
   su revisión. Tocá **Configuración avanzada** y después **Ir a Orbe**.
6. Marcá todos los permisos y tocá **Continuar**. Son tres:
   - Planillas: ahí guarda tus movimientos. Google da este permiso para todas
     tus planillas, pero Orbe solo usa la que crea.
   - Conectarse a un servicio externo: es Mercado Pago.
   - Ejecutarse cuando no estás: para actualizarse sola.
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

## Si algo falla

- **"No se puede abrir el archivo" en el celular:** suele pasar si hay varias
  cuentas de Google abiertas en Chrome. Probá entrando solo con la cuenta donde
  instalaste Orbe.
- **La aplicación instalada dice "No se abrió":** tocá **Entrar con Google**, elegí
  tu cuenta y volvé a probar. Si sigue igual, falta pegar la última versión del código.
- **"Mercado Pago rechazó la clave":** copiala de nuevo y cargala en Ajustes.

## Actualizar Orbe a una versión nueva (PC)

1. Abrí tu proyecto **Orbe** en <https://script.google.com>.
2. Copiá otra vez el código (paso 1.2), borrá todo lo que hay en el proyecto, pegá
   y guardá con Ctrl + S.
3. Tocá **Implementar** y después **Gestionar implementaciones** (o "Administrar").
4. Tocá el lápiz. En "Versión" elegí **Nueva versión** y tocá **Implementar**.

La dirección, tus datos y la clave quedan igual. No crees una implementación
nueva: eso te daría otra dirección.
