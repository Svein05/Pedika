# Planilla

La entrada **Planilla** de la barra izquierda ofrece otra forma de trabajar con
los mismos datos del negocio. Las vistas de clientes, pedidos e inventario siguen
disponibles y reflejan lo que se guarde desde la planilla.

## Edición rápida

Elige una hoja: Clientes, Pedidos, Productos, Campañas o Finanzas. Finanzas contiene
Cobros, Facturas y Pagos a marcas. Usa los encabezados para ordenar, la búsqueda
para encontrar registros y las casillas para seleccionar varias filas.

Doble clic o Enter abre una celda editable. Tab y las flechas permiten avanzar;
Escape cancela la edición actual. Con Shift y las flechas puedes seleccionar un
bloque para copiar. Puedes pegar bloques tabulados desde Excel: si una celda no
admite edición o una referencia es ambigua, se rechaza ese pegado completo.

**Abrir** muestra el detalle de la fila. En celular también puedes tocar una celda
editable o trabajar desde ese panel. Las tablas se desplazan horizontalmente.
Los pedidos tienen una fila por pedido, ordenados inicialmente por cliente; sus
productos y cuotas se editan dentro del detalle.

**Añadir fila** crea un borrador. Puedes cambiar de hoja sin perderlo: por ejemplo,
crear un cliente en Clientes y luego elegirlo en el pedido que estás preparando.

## Guardar o descartar

Las ediciones permanecen en memoria hasta pulsar **Guardar cambios** y confirmar
la revisión. Ahí se muestran las operaciones y su efecto sobre saldos y stock.
El guardado es conjunto: si alguna validación falla, no se guarda ninguna operación.
Cada solicitud admite hasta 20 operaciones, 40 registros afectados y 64 KiB. Un
pedido puede generar más de una operación; guarda lotes pequeños.

**Descartar** elimina los borradores de todas las hojas, sin alterar lo guardado.
Al intentar salir se ofrece guardar, descartar o continuar. Recargar o cerrar el
navegador puede perder borradores; no existe almacenamiento local de estos datos.

Si la conexión se interrumpe durante un guardado, usa **Reintentar guardado**. Se
reutiliza el identificador del lote para evitar duplicar pagos. No se permite
descartar ni modificar un lote cuyo resultado todavía no se haya confirmado.

Si otra ventana modificó los datos, **Recargar y revisar** conserva tus borradores
y muestra las celdas en conflicto. Elige entre el valor actual y tu cambio antes
de volver a guardar. Los cambios que no editaste se conservan automáticamente.

## Estados y correcciones

- **Entrega:** Solicitado, Recibido o Entregado. Solo avanza; elegir Entregado desde
  Solicitado aplica también el paso intermedio.
- **Pago:** Pendiente, Parcial o Pagado, calculado con los cobros vigentes.
- **Completado:** se calcula cuando el pedido está entregado y totalmente pagado.
- **Cobrar saldo:** prepara un pago por el saldo del pedido seleccionado. No mueve
  dinero; registra lo que recibiste. Revisa fecha y método antes de guardar.
- **Abono a registrar:** permite preparar un pago parcial desde la misma fila.

Solo puedes modificar productos, cantidades y precios de pedidos sin pagos vigentes
y todavía no entregados. Una campaña archivada debe reabrirse antes de editar sus
pedidos. Los cambios de stock requieren un motivo y quedan en el historial.
Cambiar la ficha de un producto no cambia pedidos anteriores.

Las facturas con pagos vigentes no admiten cambios de importe ni campaña. Los pagos
no se sobrescriben: se revierten con motivo. Una reversión no realiza una devolución
bancaria. Cancelar pedidos requiere revertir primero sus pagos y gestionar cualquier
devolución por separado.

No se incluyen fórmulas libres, hojas personalizadas ni importación/exportación de
archivos `.xlsx`.

## Integración técnica

El endpoint adicional `POST /api/commands/batch` recibe
`{ revision, mutationId, commands }` y devuelve el mismo snapshot que el endpoint
individual. Ambos verifican Firebase, el propietario y el origen. Los errores
por operación incluyen `operationIndex` (índice desde cero). El endpoint individual
continúa siendo compatible.

No se necesita una migración SQL para esta funcionalidad. Al publicarla, desplegar
primero el backend del entorno autorizado y después el frontend. No copiar bases
ni datos entre testing y producción. El editor usa TanStack Table v8 y Virtual v3,
cargados bajo demanda; los registros reales siguen persistiendo en D1.
