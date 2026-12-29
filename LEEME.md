# Orbe

App personal de gastos para el celular. Trae sola los movimientos de Mercado Pago
y muestra cuánto entró, cuánto se gastó y cuánto quedó cada mes.

Corre en Google Apps Script, dentro de la cuenta de Google de su dueño. Los
movimientos se guardan en una planilla privada de esa misma cuenta. No usa
ningún otro servidor.

Para instalarla, seguí [INSTALAR.md](INSTALAR.md).

## Qué hay

| Lugar | Para qué |
|---|---|
| `src/Codigo.gs` | Conexión con Mercado Pago, planilla y clasificación |
| `src/Index.html` | La pantalla |
| `src/appsscript.json` | Permisos, y acceso solo para el dueño |
| `listo/Orbe.gs` | Todo junto en un archivo, para copiar y pegar |
| `pruebas/` | Pruebas con un Google y un Mercado Pago simulados |

## Probar sin cuentas reales

```
node --test "pruebas/*.test.mjs"
node herramientas/demo.mjs            # con datos inventados
node herramientas/demo.mjs --vacia    # como la primera vez
node herramientas/armar.mjs           # rehace la carpeta listo/
```

## La clave de Mercado Pago

Se carga desde la app, en Ajustes. Queda en las propiedades privadas del usuario
en Google. No va en este repositorio, que es público, ni en la planilla.

## Cómo cuenta la plata

- Una devolución de una compra baja el gasto: no suma como ingreso.
- Las transferencias enviadas cuentan como gasto. Si fueron a otra cuenta propia,
  se marcan "Entre mis cuentas" y dejan de contar.
- Mover plata a la reserva de Mercado Pago, o sacarla, no cuenta.
- Una transferencia enviada de 200.000 o más, en múltiplos de 100.000, se toma como
  préstamo: no es gasto, y lo que vuelve no es ingreso.
- Si alguien transfiere su parte poco después de una compra, baja ese gasto.
- Los depósitos de un banco pueden venir sin nombre: siguen la categoría que ya se
  eligió para otros de la misma cuenta o, si no se sabe la cuenta, de un monto parecido.
- Las transferencias grandes que no se explican solas aparecen como preguntas en el
  Resumen, para contestar con un toque.
- Lo que se elige a mano siempre manda sobre lo automático.
- Pesos y dólares van por separado, sin convertir.
- El dinero apartado por Mercado Pago no cuenta hasta que se cobra.
