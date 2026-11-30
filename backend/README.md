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
| `CORS_ORIGINS` | Lista opcional de orígenes frontend externos, separados por comas y sin rutas ni barras finales. La aplicación permite solicitudes del mismo origen automáticamente. |
| `DATABASE_URL` | URL de conexión PostgreSQL; obligatoria en producción. Usá la URL SSL/pooler que provea el servicio administrado. |
| `DATA_FILE_PATH` | Ruta opcional al JSON en desarrollo. En producción, el estado se almacena en PostgreSQL. |
| `TRUST_PROXY` | Número de saltos confiables del proxy inverso. En Render usá `1`; no uses `true`. |

En producción, serví la aplicación por HTTPS. Las cookies usan `HttpOnly`, `SameSite=None` y `Secure`. El frontend y la API se publican desde el mismo servicio y origen de Render, por lo que la sesión no depende de cookies de terceros ni de CORS entre dominios.

## Roles y autenticación

- **Cliente:** se registra públicamente en `/acceso` y entra por `/acceso`. El backend crea exclusivamente cuentas de rol `cliente`; la contraseña debe tener entre 12 y 128 caracteres.
- **Administrador inicial:** se configura con `ADMIN_EMAIL` y `ADMIN_PASSWORD` en el entorno del backend. Inicia sesión en `/admin/acceso`; no se crea mediante el registro público ni se guarda como una cuenta normal en el JSON.
- **Administradores adicionales:** se registran desde `/admin/acceso/registro` o `POST /api/auth/admin/registro` únicamente cuando ya hay una sesión administradora. El enlace de registro no habilita un alta anónima: primero se debe iniciar sesión con la cuenta administrativa inicial. La contraseña debe tener entre 12 y 128 caracteres.
- Los correos son únicos entre las cuentas registradas de ambos roles. El correo de `ADMIN_EMAIL` queda reservado para la cuenta inicial y no puede registrarse como cliente ni como administrador adicional.
- Los dos formularios usan flujos separados y no aceptan las credenciales del otro rol. El navegador mantiene una sola sesión a la vez; iniciar sesión como otro rol reemplaza la sesión vigente.

Las cuentas registradas se guardan en `usuarios` o `administradores` dentro del estado persistido, con la contraseña almacenada mediante scrypt y sal. La identidad de la cuenta inicial proviene de las variables de entorno.

La sesión se transporta en una cookie `HttpOnly` con duración de ocho horas. El token se firma con `SESSION_SECRET`; su revocación y los límites de solicitudes se guardan en PostgreSQL.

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

En desarrollo, si no configurás `DATABASE_URL`, los datos siguen guardándose en `src/data/db.json`. En producción, el backend usa PostgreSQL y mantiene el estado de la aplicación en una fila JSONB. Las escrituras bloquean esa fila dentro de una transacción, conservando las reglas actuales de reservas y evitando que dos solicitudes confirmen el mismo horario. Las revocaciones de sesión y los límites de intentos también se guardan en PostgreSQL.

La primera inicialización de una base vacía carga `src/data/db.json` como datos semilla. Una vez creada la fila inicial, los siguientes despliegues no sobrescriben los datos existentes. Si la aplicación ya tiene datos en un JSON distinto, configurá `DATABASE_URL` y `DATA_FILE_PATH` en `backend/.env`, conservá una copia del JSON y ejecutá `npm start` desde `backend/` antes de desplegar; el servidor crea el estado en la base desde ese archivo. Detené luego ese servidor local. No ejecutes este paso contra una base que ya contenga el estado que querés conservar.

### Publicar la aplicación completa en Render

1. Subí el repositorio a GitHub y en Render elegí **New → Blueprint**, conectando ese repositorio. Render detecta el archivo `render.yaml` de la raíz.
2. Revisá los recursos que propone: el Web Service `hairsaloon` y PostgreSQL `hairsaloon-db`. El blueprint selecciona planes gratuitos para facilitar la primera publicación.
3. Al sincronizar el Blueprint, ingresá `ADMIN_EMAIL` y `ADMIN_PASSWORD` en el formulario privado de Render. No pongas esos valores en `render.yaml`, en GitHub ni en el chat. Render genera `SESSION_SECRET` y conecta automáticamente `DATABASE_URL` con la base.
4. El build instala las dependencias de ambas partes, compila Vite y arranca Express con el `PORT` que Render inyecta. Express sirve tanto `dist/` como las rutas `/api`; el health check configurado es `/api/health`.
5. Esperá que el deploy aparezca como **Live** y verificá `https://<servicio>.onrender.com/api/health` y `https://<servicio>.onrender.com/api/profesionales`.

El plan gratuito de Render puede suspender el Web Service cuando queda inactivo y su PostgreSQL gratuito expira a los 30 días. Es adecuado para validar el deploy, pero **no para conservar datos de producción**. Antes de usar datos reales de forma continua, elegí planes pagos compatibles para el Web Service y PostgreSQL desde Render y verificá sus límites y costos.
