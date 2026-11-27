# Pedika

Clientes, pedidos por campaña, inventario y cuentas para consultoras independientes. TypeScript + React + Cloudflare Workers/D1 + Firebase Authentication.

## Probar localmente

Usa Node 26.12+ (o una versión LTS admitida por cf).

```sh
npm ci
npm run dev
```

Abre la dirección indicada y elige **Explorar demostración**. Usa datos ficticios en memoria; al recargar se reinician. El acceso real permanece deshabilitado hasta configurar Firebase.

```sh
npm test
npm run build
npm run worker:build
```

## Cuentas y backend

1. Crea un proyecto Firebase **Spark**, sin activar facturación. Habilita Google y correo/contraseña en Authentication y autoriza los dominios que usarás.
2. Copia `.env.example` a `.env.local` y completa los identificadores públicos de la app web. No uses claves privadas ni cuentas de servicio en variables `VITE_*`.
3. Ejecuta `npm run db:local` para aplicar el esquema únicamente a D1 local y `npm run worker:dev` para abrir la aplicación con backend en el puerto 8787. El modo `backend` usa un ID de prueba que nunca se incluye en la compilación de producción. Abre `http://localhost:8787` para usar el dominio local autorizado en Firebase.
4. Para alojar: cuenta gratuita de Cloudflare, D1 `pedika-db`, migración aplicada y proyecto Firebase coincidente en `cloudflare.config.ts`. Define `CLOUDFLARE_D1_ID` en el entorno de compilación con el ID real de D1. Compila con `npm run worker:build`; usa cf para desplegar el output precompilado solo después de autorizar la publicación.

Revisa [context.md](context.md) antes de desarrollar: contiene decisiones, Git Flow, arquitectura, validaciones y pendientes. Esta versión requiere validar OAuth, correo y persistencia con servicios reales antes de usar datos de clientes.

No hay pagos integrados ni mensajería automática. WhatsApp prepara mensajes para envío manual. Los planes gratuitos tienen cuotas; no se habilitarán servicios de pago automáticamente.
