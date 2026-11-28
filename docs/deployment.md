# Entornos de Pedika

| Rama | Dirección pública | Backend | Base D1 |
| --- | --- | --- | --- |
| `develop` | `develop.pedika.pages.dev` | `pedika-development` | `pedika-development-db` |
| `main` | `pedika.pages.dev` | `pedika` | `pedika-production-db` |

Las tareas continúan en `feature/pedika-platform`. Solo se integran y publican con autorización explícita. Las pruebas de aceptación se realizan en Cloudflare desarrollo; los tests automatizados y la compilación también se ejecutan antes de publicar. Las bases son independientes y no se copian entre entornos. Ambos usan por ahora el proyecto de autenticación Firebase `gestion-a7fb7`: las identidades de acceso son compartidas, los datos de negocio no.

## Publicación desde GitHub

El proyecto Pages `pedika` está conectado a `Svein05/Pedika`. Producción está asignada a `main` y sus despliegues automáticos están deshabilitados hasta autorizar su primer lanzamiento. Las previews están limitadas a `develop`; las ramas feature no despliegan. Pages ejecuta `npm test && npm run pages:build`, usa `dist` y tiene configurados los identificadores públicos de Firebase en preview.

`pages/worker.ts` se compila a `dist/_worker.js`; `_routes.json` limita su ejecución a `/api/*`. Envía el Request original al servicio BACKEND, sin cambiar Origin, URL ni credenciales. El backend sigue verificando Firebase y cada comando. No se usa una URL arbitraria proporcionada por el navegador. Preview BACKEND apunta a `pedika-development`; producción permanece sin binding hasta desplegar su Worker. Sin binding responde 503, sin fallback a demo ni datos del otro entorno.

El workflow `deploy.yml` queda como herramienta **manual** de publicación del backend, para no duplicar los despliegues nativos de Pages. Para usarlo, configurar:

1. Los entornos GitHub `development` y `production`. Restringir `production` a `main` y habilitar revisión obligatoria si el plan de GitHub lo permite.
2. El secreto `CLOUDFLARE_API_TOKEN`, limitado a esta cuenta, edición de Workers y D1. Nunca colocarlo en código ni en variables `VITE_*`.
3. Variables públicas `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID` y `VITE_FIREBASE_APP_ID` con la configuración web de Firebase. No son credenciales administrativas.
4. Autorizar los hosts concretos de desarrollo y producción en Firebase Authentication antes de usar Google. No agregar comodines ni dominios de preview variables.

No se ha configurado ningún secreto de GitHub para ese workflow manual. Sin esos valores, se detiene indicando qué falta. Pages sí está conectado al repositorio y no necesita ese secreto. Los cambios de backend se publican con cf después de integrarlos en la rama correspondiente, antes de publicar el frontend que los necesite.

## Publicación manual con cf

Con la rama correspondiente ya integrada y autorizada, ejecutar `npx cf auth login` y luego `npm run deploy:development` o `npm run deploy:production`. Los comandos recompilan para el destino, aplican migraciones y despliegan el artefacto resultante. No reutilizar artefactos de otro entorno. `.env.local` solo aporta la configuración pública de Firebase al compilar en esta computadora.

La dirección pública de desarrollo es `develop.pedika.pages.dev`; la dirección final es `pedika.pages.dev`. El antiguo host workers.dev queda como dirección técnica del backend; la aplicación usa `/api` en Pages, sin mostrar ese host. La base de producción conserva su nombre interno `pedika-production-db`. Antes de lanzar producción: desplegar su backend, configurar BACKEND en Pages producción, aportar la configuración pública Firebase, autorizar el host exacto en Firebase y habilitar/publicar main solo con autorización expresa.

## Estado de cuentas y correo

Flujo solicitado: cuenta nueva (Google o contraseña) → activación propia de Pedika por enlace → bienvenida; cuenta ya activa → inicio normal sin reenviar activación. Una cuenta pendiente no debe acceder a datos de negocio; volver a iniciar sesión no evita la activación.

Esto está pendiente de implementación y de configurar un remitente transaccional real. El código actual utiliza la verificación de Firebase para correo/contraseña y acepta la verificación de Google; todavía no implementa activación propia ni bienvenida. No confundir `email_verified` de Google con el enlace de activación de Pedika.

Cloudflare Email Sending gratuito solo envía a destinatarios previamente verificados en la cuenta; no cubre registros abiertos. No activar Workers Paid. Brevo ofrece correo transaccional con 300 envíos/día gratuitos; requiere una cuenta, un remitente autorizado y una clave API guardada como secreto de Worker. Antes de implementar el envío se debe confirmar el proveedor/remitente. No registrar enlaces ni tokens de activación en logs, no exponer claves de envío al navegador y no enviar correo a cuentas de prueba ficticias.
