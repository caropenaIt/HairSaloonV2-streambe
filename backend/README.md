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
| `DATABASE_URL` | URL de conexión PostgreSQL; obligatoria en producción. En Render usá **Internal Database URL** del PostgreSQL vinculado. No copies el ejemplo de `.env.example`. |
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

El backend no se publica como un servicio aparte. Un único Web Service (raíz del repositorio) instala frontend y backend, compila Vite y arranca Express. Express sirve `dist/` y `/api` en el mismo origen.

#### Opción A: Blueprint (`render.yaml`)

1. Subí el repositorio a GitHub y en Render elegí **New → Blueprint**. Render lee `render.yaml` en la raíz.
2. Confirmá los recursos: Web Service `HairSaloonV2-streambe` y PostgreSQL `hairsaloon-db`. Si el servicio ya existe con ese nombre, el Blueprint actualiza ese servicio (no crees un segundo Web Service).
3. Al sincronizar, ingresá `ADMIN_EMAIL` y `ADMIN_PASSWORD` en el formulario privado de Render. La contraseña debe tener al menos 12 caracteres. No pongas esos valores en `render.yaml`, en GitHub ni en el chat.
4. Render genera `SESSION_SECRET`, fija `NODE_ENV=production`, `TRUST_PROXY=1`, `NODE_VERSION=22.12.0` y conecta `DATABASE_URL` con la base. **No definas `PORT`**: Render lo inyecta solo.
5. Esperá **Live** y comprobá `https://<servicio>.onrender.com/api/health` y `https://<servicio>.onrender.com/api/profesionales`.

#### Opción B: Web Service creado a mano

Si el servicio ya está en el panel, alinealo con esto (Root Directory vacío / raíz del repo):

| Campo | Valor |
|---|---|
| Runtime | Node |
| Node version | `22.12.0` o superior (`NODE_VERSION`) |
| Build Command | `npm ci --include=dev && npm --prefix backend ci --omit=dev && npm run build` |
| Start Command | `npm start` |
| Health Check Path | `/api/health` |

Variables del servicio:

| Variable | Valor |
|---|---|
| `NODE_ENV` | `production` |
| `TRUST_PROXY` | `1` (nunca `true`: el proceso no arranca) |
| `SESSION_SECRET` | al menos 32 caracteres; podés generar uno en Render |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | cuenta administradora inicial |
| `DATABASE_URL` | Internal Database URL de Postgres (conectá el servicio a la base desde el panel). Si usás la URL externa, agregá `?sslmode=no-verify` |
| `PORT` | no la cargues; Render la asigna |

No uses `npm run dev` como Start Command: eso levanta Vite, no Express, y el health check `/api/health` falla. `npm start` en la raíz ahora arranca el backend.

#### Qué hace el proceso en Render

1. **Build:** instala dependencias de la raíz (incluye Vite, que está en `devDependencies`) y de `backend/`, y corre `npm run build` para generar `dist/`.
2. **Start:** `npm start` en la raíz ejecuta Express (`backend/src/server.js`). Con `NODE_ENV=production` exige `DATABASE_URL`, `SESSION_SECRET`, `ADMIN_EMAIL` y `ADMIN_PASSWORD`. Escucha en `0.0.0.0` y en el `PORT` de Render.
3. **Health check:** `GET /api/health` pasa por la inicialización de PostgreSQL. Si la base no conecta, el deploy no queda Live.

#### Fallos habituales del backend en Render

| Síntoma | Causa probable | Qué revisar |
|---|---|---|
| `Cannot find package 'cors'` (u `express` / `pg`) | El build solo instaló la raíz y no `backend/` | El `postinstall` de la raíz instala el backend; volvé a desplegar. Start: `npm start` |
| Health check 404 o timeout | Start Command es `npm run dev` o el Root Directory es `backend/` | Start: `npm start`; Root Directory vacío |
| Crash al iniciar: `DATABASE_URL es obligatoria` | Falta Postgres o `NODE_ENV=production` sin URL | Vinculá la base y `DATABASE_URL` |
| Crash: `SESSION_SECRET` / `ADMIN_*` | Secretos no cargados o contraseña < 12 | Environment del servicio |
| Crash: `TRUST_PROXY no admite "true"` | `TRUST_PROXY=true` | Cambiá a `1` |
| `connect ENOENT .../.s.PGSQL.5432` | `DATABASE_URL` es el ejemplo (`usuario:contrasena@host/base`), no la base de Render | PostgreSQL → Connections → **Internal Database URL**. Misma región que el Web Service |
| Crash de `pg` / certificado SSL | URL externa sin SSL compatible | Internal URL, o `sslmode=no-verify` en la externa |
| Build falla por Vite / `vite: not found` | `npm ci` omitió `devDependencies` | Usá el Build Command del Blueprint (`--include=dev`) |
| Build o start por versión de Node | Runtime menor a 22.12 | `NODE_VERSION=22.12.0` |
| Sitio caído tras inactividad | Plan gratuito del Web Service | El primer request puede tardar en despertar el servicio |

El plan gratuito puede suspender el Web Service cuando queda inactivo y su PostgreSQL gratuito expira a los 30 días. Sirve para validar el deploy, no para conservar datos reales. Antes de usar datos continuos, pasá el Web Service y PostgreSQL a planes pagos y verificá límites y costos.
