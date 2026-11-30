# Backend de HairSaloonV2

API REST de la aplicación, implementada con Node.js 22 o superior y Express. El backend valida permisos y reglas de negocio; en desarrollo usa JSON y en producción PostgreSQL.

## Desarrollo local

1. Desde esta carpeta, instalá las dependencias con `npm install`.
2. Copiá `.env.example` como `.env` y reemplazá los valores de ejemplo por la configuración local. No compartas ni publiques `.env`.
3. Iniciá el servidor con `npm run dev` (modo de desarrollo con recarga) o `npm start`.

El servidor usa el puerto `3001` de forma predeterminada. Comprobá que esté disponible en `http://localhost:3001/api/health`. El frontend Vite usa `/api` y lo reenvía a `http://localhost:3001` mediante el proxy de desarrollo.

El perfil «Backend: administrador asignado» de VS Code carga este mismo archivo `.env`. Si no configurás `ADMIN_EMAIL` y `ADMIN_PASSWORD` en desarrollo, el servidor puede iniciar, pero no habrá una cuenta administrativa inicial configurada.

## Variables de entorno

| Variable | Requisito y uso |
|---|---|
| `NODE_ENV` | Usá `production` en producción. En desarrollo, las cookies no llevan `Secure` y usan `SameSite=Lax`. |
| `PORT` | Puerto HTTP. Predeterminado: `3001`; en un host, usá el puerto que el host asigne. |
| `ADMIN_EMAIL` | Correo reservado para el acceso de la cuenta administradora inicial. Debe acompañarse de `ADMIN_PASSWORD`; es obligatorio en producción. |
| `ADMIN_PASSWORD` | Contraseña de la cuenta inicial, de al menos 12 caracteres. Es obligatoria junto con `ADMIN_EMAIL` en producción. |
| `SESSION_SECRET` | Secreto de sesión de al menos 32 caracteres; obligatorio en producción. En desarrollo, si se omite, se genera uno nuevo al iniciar el proceso. |
| `CORS_ORIGINS` | Orígenes frontend permitidos, separados por comas y sin rutas ni barras finales. Obligatoria en producción; en desarrollo, por defecto permite `http://localhost:5173` y `http://127.0.0.1:5173`. |
| `DATABASE_URL` | URL de conexión PostgreSQL; obligatoria en producción. Usá la URL SSL/pooler que provea el servicio administrado. |
| `DATA_FILE_PATH` | Ruta opcional al JSON en desarrollo. En producción, el estado se almacena en PostgreSQL. |
| `TRUST_PROXY` | Configurá el número de saltos confiables o las IP/rangos del proxy. Para Vercel, usá `1`; no uses `true`. |

En producción, serví el frontend y la API por HTTPS. Las cookies usan `HttpOnly`, `SameSite=None` y `Secure`. Con el proxy de Netlify, el navegador solicita `/api` en el mismo origen del frontend y evita depender de cookies de terceros. Si configurás el frontend para llamar directamente a otro dominio, asegurate de que el navegador permita cookies entre esos sitios.

## Roles y autenticación

- **Cliente:** se registra públicamente en `/acceso` y entra por `/acceso`. El backend crea exclusivamente cuentas de rol `cliente`; la contraseña debe tener entre 12 y 128 caracteres.
- **Administrador inicial:** se configura con `ADMIN_EMAIL` y `ADMIN_PASSWORD` en el entorno del backend. Inicia sesión en `/admin/acceso`; no se crea mediante el registro público ni se guarda como una cuenta normal en el JSON.
- **Administradores adicionales:** se registran desde `/admin/acceso/registro` o `POST /api/auth/admin/registro` únicamente cuando ya hay una sesión administradora. El enlace de registro no habilita un alta anónima: primero se debe iniciar sesión con la cuenta administrativa inicial. La contraseña debe tener entre 12 y 128 caracteres.
- Los correos son únicos entre las cuentas registradas de ambos roles. El correo de `ADMIN_EMAIL` queda reservado para la cuenta inicial y no puede registrarse como cliente ni como administrador adicional.
- Los dos formularios usan flujos separados y no aceptan las credenciales del otro rol. El navegador mantiene una sola sesión a la vez; iniciar sesión como otro rol reemplaza la sesión vigente.

Las cuentas registradas se guardan en `usuarios` o `administradores` dentro del estado persistido, con la contraseña almacenada mediante scrypt y sal. La identidad de la cuenta inicial proviene de las variables de entorno.

La sesión se transporta en una cookie `HttpOnly` con duración de ocho horas. El token se firma con `SESSION_SECRET`; su revocación y los límites de solicitudes se almacenan en PostgreSQL cuando se usa el backend serverless.

El inicio de sesión permite hasta 10 intentos por IP cada 15 minutos. Cada tipo de registro permite hasta 3 cuentas por IP cada hora.

## Permisos de la API

Todas las rutas usan el prefijo `/api`.

| Método y ruta | Acceso | Función |
|---|---|---|
| `GET /health` | Público | Verifica que la API responde. |
| `GET /profesionales` | Público | Lista profesionales. |
| `GET /profesionales/:id` | Público | Consulta un profesional. |
| `POST /profesionales` | Administrador | Crea un profesional. |
| `PUT /profesionales/:id` | Administrador | Actualiza un profesional. |
| `DELETE /profesionales/:id` | Administrador | Elimina un profesional si no tiene turnos confirmados. |
| `GET /turnos` | Administrador | Lista la agenda global. |
| `GET /turnos/profesional/:id` | Administrador | Lista turnos de un profesional. |
| `GET /turnos/mis` | Cliente | Lista los turnos de la cuenta autenticada. |
| `POST /turnos` | Cliente | Reserva un turno para la cuenta autenticada. |
| `PUT /turnos/:id` | Administrador o cliente propietario | Modifica un turno no cancelado. |
| `PATCH /turnos/:id/cancelar` | Administrador o cliente propietario | Cancela un turno. |
| `GET /disponibilidad/profesional/:id?dia=...` | Cliente o administrador | Consulta horarios libres. |
| `POST /auth/registro` | Público | Crea una cuenta cliente. |
| `POST /auth/admin/registro` | Administrador | Crea una cuenta administradora adicional. |
| `POST /auth/sesion` | Público | Inicia sesión como cliente. |
| `POST /auth/admin/sesion` | Público | Inicia sesión como administrador. |
| `GET /auth/sesion` | Sesión autenticada | Devuelve la sesión actual. Sin sesión responde `401`. |
| `DELETE /auth/sesion` | Público | Cierra la sesión actual y borra la cookie. |

Aunque un administrador puede gestionar cualquier turno, solo un cliente puede reservar y consultar el espacio personal de turnos. Las rutas administrativas de profesionales y agenda verifican el rol en el backend; ocultar o cambiar pantallas del frontend no otorga permisos.

## Persistencia y despliegue

En desarrollo, si no configurás `DATABASE_URL`, los datos siguen guardándose en `src/data/db.json`. En producción, el backend usa PostgreSQL y mantiene el estado de la aplicación en una fila JSONB. Las escrituras bloquean esa fila dentro de una transacción, conservando las reglas actuales de reservas y evitando que dos solicitudes confirmen el mismo horario. Las revocaciones de sesión y los límites de intentos también se guardan en PostgreSQL para que funcionen entre instancias de funciones.

La primera inicialización de una base vacía carga `src/data/db.json` como datos semilla. Una vez creada la fila inicial, los siguientes despliegues no sobrescriben los datos existentes. Si la aplicación ya tiene datos en un JSON distinto, configurá `DATABASE_URL` y `DATA_FILE_PATH` en `backend/.env`, conservá una copia del JSON y ejecutá `npm start` desde `backend/` antes de desplegar; el servidor crea el estado en la base desde ese archivo. Detené luego ese servidor local. No ejecutes este paso contra una base que ya contenga el estado que querés conservar.

### Publicar el backend en Vercel

1. Creá una base PostgreSQL administrada, por ejemplo en Neon, y copiá la URL SSL de conexión.
2. Importá el repositorio en Vercel y elegí `backend/` como **Root Directory**. El handler está en `backend/api/[...ruta].js`; `backend/vercel.json` establece su tiempo máximo.
3. Configurá en Vercel las variables `DATABASE_URL`, `SESSION_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `CORS_ORIGINS` y `TRUST_PROXY=1`. Usá `NODE_ENV=production` si no lo establece el entorno. En `CORS_ORIGINS`, indicá el dominio HTTPS exacto de Netlify, sin barra final.
4. Nombrá el proyecto Vercel `hairsaloonv2-backend` para que su dominio coincida con el proxy de `netlify.toml`. Si Vercel asigna otro dominio, actualizá el destino `/api/*` en ese archivo.

Generá un secreto con `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"`. No reutilices valores del ejemplo ni publiques el secreto.

### Publicar el frontend en Netlify

1. Importá el mismo repositorio en Netlify desde la raíz. `netlify.toml` configura `npm run build`, publica `dist` y reenvía `/api/*` a Vercel.
2. Confirmá que el destino Vercel en `netlify.toml` coincide con el dominio asignado. El frontend usa `/api` como base por defecto; no necesita una URL absoluta.
3. Verificá `https://<tu-sitio>.netlify.app/api/health`. Debería responder con `{ "ok": true, "servicio": "HairSaloon API" }`.

La API conserva el JSON como respaldo de desarrollo y datos iniciales, pero el despliegue de Vercel requiere `DATABASE_URL`. No uses un archivo local como almacenamiento de producción: el sistema de archivos de las funciones no es persistente. La base PostgreSQL debe estar disponible antes de la primera petición; en esa primera inicialización se crean las tablas y se copia el JSON semilla solo si todavía no existe estado.
