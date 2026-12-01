## Project
- Web-app para crear, editar y borrar turnos y base de datos de peluqueros.
- CSS como hoja de estilos.
- React con Vite como framework de trabajo

## Commands
- En local: `npm install` y `npm run dev` en la raíz (frontend), y `npm install` más `npm run dev` en `backend/`.
- No ejecutar `npm run build` en local. Ese comando lo usa Render en el Web Service.
- El arranque en Render es `npm --prefix backend start` (Express). Nunca `npm run dev` en producción.

## Deploy (Render)
- Un solo Web Service sirve frontend (`dist/`) y API (`/api`). Root Directory = raíz del repo.
- Producción usa PostgreSQL (`DATABASE_URL`). Desarrollo local sin `DATABASE_URL` sigue en JSON.
- Variables obligatorias en el servicio: `NODE_ENV=production`, `NODE_VERSION=22.12.0`, `TRUST_PROXY=1`, `SESSION_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `DATABASE_URL`.
- No pongas secretos en `render.yaml`. Detalle en `backend/README.md`.

## Code style
- El código debe estar en español de forma fácil de leer y comprender.
- Hojas de CSS para cada componente.
- Nombres claros.
- Componentes: PascalCase.
- Variables: camelCase.
- Clases: camelCase.
- No usar `any`.
- No usar `!important`.
- No usar comando `npm run build` en el entorno local del agente.
- Código lo más limpio posible.
- No modificar código legacy sin autorización.
- Uso de Hooks y Router.
- Persistencia local: JSON. Persistencia en Render: PostgreSQL. No cambiar el esquema ni las reglas de negocio sin autorización.
- Antes de tocar endpoints, acceso a datos o configuración de producción, consultar `.github/agents/revisor.md`.


## Agent behavior
- Primero, planear el plan.
- Segundo, ejecutar en modo agente en cuanto se es solicitado.
- No hacer cambios importantes en base de datos y funciones importantes sin previa autorización.