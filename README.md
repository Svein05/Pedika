<p align="center">
  <a href="https://pedika.pages.dev/">
    <img src="assets/preview/pedika-card.png" alt="Pedika — Tu negocio, en orden. Clientes, campañas y cobros." width="100%" />
  </a>
</p>

# Pedika

Clientes, pedidos y cuentas en un solo lugar. Una aplicación para consultoras
independientes que venden por catálogo y también tienen productos disponibles en casa.

**[Abrir Pedika](https://pedika.pages.dev/)** · [Ayuda](https://pedika.pages.dev/#help) ·
[Reportar un problema](https://github.com/Svein05/Pedika/issues)

## Qué puedes hacer

- **Editar en planilla:** trabajar con hojas de clientes, pedidos, productos, campañas
  y finanzas; copiar y pegar bloques desde Excel y revisar varios cambios antes
  de guardarlos juntos. Consulta [la guía de la planilla](docs/planilla.md).
- **Organizar clientes:** mantener datos de contacto, notas e historial de pedidos.
- **Trabajar por campaña:** agrupar pedidos por marca y campaña, finalizarla y consultar
  sus registros archivados sin perder deudas ni pagos pendientes.
- **Vender productos de casa:** registrar pedidos extras fuera de las campañas y
  controlar las unidades disponibles de cada producto y variante.
- **Cobrar por pedido:** registrar pagos completos, abonos parciales o cuotas con fecha.
  Cada pago se aplica al pedido elegido y conserva su historial.
- **Seguir las entregas:** distinguir pedidos solicitados, recibidos y entregados,
  independientemente de su estado de pago.
- **Revisar tus cuentas:** consultar saldos de clientes, facturas de campañas y pagos
  pendientes a las marcas, además del margen estimado con los costos registrados.
- **Corregir y consultar:** revertir pagos conservando el movimiento original y
  exportar los registros del negocio en JSON.
- **Preparar recordatorios:** abrir WhatsApp con un mensaje para revisarlo y enviarlo
  manualmente.

La interfaz está en español, usa pesos chilenos sin decimales y se adapta a celular
y computador. Pedika no está afiliada a Ésika, Avon ni otras marcas de catálogo.

## Empezar a usarla

1. Abre [pedika.pages.dev](https://pedika.pages.dev/).
2. Inicia sesión con Google o regístrate con correo y contraseña.
3. Agrega tus clientes y productos; crea una campaña para los pedidos de catálogo.
4. Registra cada pedido y, desde su misma tarjeta, sus pagos y entrega.

Cada cuenta guarda su negocio en la base de datos del servicio; sus registros
no se sustituyen por datos ficticios si ocurre un error.

## Cuentas y datos

Firebase Authentication gestiona Google, correo y contraseña, verificación de correo
y recuperación de acceso. El backend verifica la sesión y determina a quién pertenece
cada registro; no acepta un propietario elegido desde el navegador.

Google ya fue probado en producción con apertura del panel y lectura de los datos.
El registro con contraseña solicita el envío de la verificación de Firebase;
la entrega de esos correos y los de recuperación aún requiere una prueba real.
La activación propia de Pedika para todas las cuentas y el correo de bienvenida
están pendientes.

Los datos de clientes, pedidos y pagos se guardan en **Cloudflare D1**, fuera del
repositorio GitHub. Publicar una nueva versión del código no reemplaza la base de
datos. Los cambios de esquema requieren migraciones revisadas y un respaldo previo
cuando corresponda. La exportación JSON no equivale a un respaldo automático ni
incluye, por ahora, una herramienta de restauración.

## Cómo está construido

| Capa | Tecnología | Responsabilidad |
| --- | --- | --- |
| Interfaz | TypeScript, React y Vite | Formularios, navegación y vistas del negocio |
| Alojamiento web | Cloudflare Pages | Publicar la interfaz y dirigir `/api` al backend mediante un enlace interno |
| API | Cloudflare Workers | Verificar sesiones, validar comandos y aplicar las reglas de negocio |
| Datos | Cloudflare D1 | Guardar registros por cuenta, revisiones e historial de movimientos |
| Acceso | Firebase Authentication | Gestionar los métodos de inicio de sesión |

Las reglas de negocio se comparten entre interfaz y API en `src/domain.ts`.
Las escrituras se aplican de forma atómica, con revisión de cambios concurrentes
e identificadores de operación para evitar repetir un mismo comando.
Los importes CLP se almacenan como enteros.

## Producción y desarrollo

| Entorno | Rama | Dirección |
| --- | --- | --- |
| Producción | `main` | [pedika.pages.dev](https://pedika.pages.dev/) |
| Pruebas | `develop` | [develop.pedika.pages.dev](https://develop.pedika.pages.dev/) |

Cada entorno tiene su propio backend y base D1. Las identidades de Firebase se
comparten actualmente; los datos del negocio están separados. Las ramas de trabajo
no generan publicaciones de Pages.

Los cambios se preparan en una rama de trabajo, se integran y prueban en `develop`
y se publican en `main` solo con autorización. La configuración de los proveedores
y los comandos de despliegue están en [la guía de publicación](docs/deployment.md).
Se utilizan planes gratuitos con sus cuotas; no se habilita facturación automáticamente.

## Ejecutar el proyecto

Requiere Node.js **24.22+** o **26.12+**, compatible con la versión de `cf` utilizada.

```sh
npm ci
npm run dev
```

Esto permite revisar la interfaz. Para el acceso real, copia
`.env.example` a `.env.local` y completa la configuración pública de tu app Firebase.
Nunca coloques cuentas de servicio, claves privadas o credenciales de envío de correo
en variables `VITE_*`.

Para ejecutar también el backend con D1 local:

```sh
npm run db:local
npm run worker:dev
```

Abre `http://localhost:8787` y autoriza ese host en tu proyecto Firebase.
La validación de aceptación del proyecto se realiza en el entorno remoto de pruebas.

## Comprobaciones

```sh
npm test
npm run pages:build
npm run worker:build
```

Los tests cubren reglas de stock, campañas, cobros por pedido, cuotas, reversiones,
aislamiento entre cuentas, validación de sesiones y persistencia transaccional.
Las pruebas de correo, proveedores y dispositivos reales se revisan por separado.

## Alcance actual

Pedika registra operaciones del negocio; no procesa cobros bancarios ni envía
mensajes de WhatsApp automáticamente. El margen es una estimación basada en los
precios y costos registrados, no un cálculo contable completo.

Todavía no incluye importación de catálogos, devoluciones parciales, trabajo sin
conexión, cuentas de equipo ni restauración de respaldos.

## Colaborar

Para informar un problema, abre un [issue](https://github.com/Svein05/Pedika/issues)
con los pasos para reproducirlo, el dispositivo y el resultado esperado.
No adjuntes contraseñas ni datos personales de clientes. Las mejoras se trabajan
en ramas separadas y se revisan antes de integrarse.
