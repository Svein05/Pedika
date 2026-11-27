# Entornos de Pedika

| Rama | Worker | Base D1 | Compilación |
| --- | --- | --- | --- |
| `develop` | `pedika-development` | `pedika-development-db` | `staging` |
| `main` | `pedika-production` | `pedika-production-db` | `worker` |

Las tareas continúan en `feature/pedika-platform`. Solo se integran y publican con autorización explícita. Las pruebas de aceptación se realizan en Cloudflare desarrollo; los tests automatizados y la compilación también se ejecutan antes de publicar. Las bases son independientes y no se copian entre entornos. Ambos usan por ahora el proyecto de autenticación Firebase `gestion-a7fb7`: las identidades de acceso son compartidas, los datos de negocio no.

## Publicación desde GitHub

El workflow `deploy.yml` publica únicamente las ramas `develop` y `main`, después de ejecutar los tests y compilar. Las ramas feature no despliegan. Antes del primer push, configurar:

1. Los entornos GitHub `development` y `production`. Restringir `production` a `main` y habilitar revisión obligatoria si el plan de GitHub lo permite.
2. El secreto `CLOUDFLARE_API_TOKEN`, limitado a esta cuenta, edición de Workers y D1. Nunca colocarlo en código ni en variables `VITE_*`.
3. Variables públicas `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID` y `VITE_FIREBASE_APP_ID` con la configuración web de Firebase. No son credenciales administrativas.
4. Autorizar los hosts concretos de desarrollo y producción en Firebase Authentication antes de usar Google. No agregar comodines ni dominios de preview variables.

No se ha configurado ningún secreto de GitHub ni se ha conectado el workflow al proveedor automáticamente. Sin estos valores, el workflow se detiene indicando qué falta; nunca despliega una app sin configuración.

## Publicación manual con cf

Con la rama correspondiente ya integrada y autorizada, ejecutar `npx cf auth login` y luego `npm run deploy:development` o `npm run deploy:production`. Los comandos recompilan para el destino, aplican migraciones y despliegan el artefacto resultante. No reutilizar artefactos de otro entorno. `.env.local` solo aporta la configuración pública de Firebase al compilar en esta computadora.

Los hosts previstos, pendientes de comprobar tras el despliegue, son `pedika-development.elias-manriquez-2005.workers.dev` y `pedika-production.elias-manriquez-2005.workers.dev`.

## Estado de cuentas y correo

Flujo solicitado: cuenta nueva (Google o contraseña) → activación propia de Pedika por enlace → bienvenida; cuenta ya activa → inicio normal sin reenviar activación. Una cuenta pendiente no debe acceder a datos de negocio; volver a iniciar sesión no evita la activación.

Esto está pendiente de implementación y de configurar un remitente transaccional real. El código actual utiliza la verificación de Firebase para correo/contraseña y acepta la verificación de Google; todavía no implementa activación propia ni bienvenida. No confundir `email_verified` de Google con el enlace de activación de Pedika.

Cloudflare Email Sending gratuito solo envía a destinatarios previamente verificados en la cuenta; no cubre registros abiertos. No activar Workers Paid. Brevo ofrece correo transaccional con 300 envíos/día gratuitos; requiere una cuenta, un remitente autorizado y una clave API guardada como secreto de Worker. Antes de implementar el envío se debe confirmar el proveedor/remitente. No registrar enlaces ni tokens de activación en logs, no exponer claves de envío al navegador y no enviar correo a cuentas de prueba ficticias.
