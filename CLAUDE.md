@AGENTS.md

# Guía del repositorio

Comentarios y textos de UI en español rioplatense.

## Qué es

Juegos para chicos donde el celu anima (hoy: Estatuas con Spotify). Cuentas
con Google (activas al toque) o usuario y contraseña (pendientes hasta que el
admin las aprueba). Admin = `ADMIN_EMAIL` vía Google, o un admin creado con
`npm run seed`. Publicado por Cloudflare Tunnel (`tunnel` → `http://web:80`).

## Backend (`server/`)

- ESM: imports internos con extensión `.js`. Validación con **zod**, SQL
  síncrono con statements preparados de `better-sqlite3`.
- `src/db/index.ts` es la **única fuente del schema** (idempotente; columnas
  nuevas con `addColumn`). `src/db/settings.ts`: clave/valor global
  (`app_settings`, ej. la app de Spotify).
- `src/auth/`: `users.ts` (alta, aprobación, Google, roles), `google.ts`
  (verifica el ID token de Google Identity Services), `jwt.ts` (access token
  corto con `userId` + `role`), `refreshTokens.ts` (opacos, hash SHA-256,
  rotación).
- `src/middleware/`: `requireAuth`, `requireAdmin` (mira la base, no el token),
  `rateLimit` (en memoria, para login/registro).
- Rutas: `/api/auth` (config, google, login, register, refresh, logout, me),
  `/api/admin` (usuarios y configuración de Spotify, sólo admin),
  `/api/spotify` (cuenta de cada usuario, dispositivos, búsqueda, play/pausa;
  `/api/spotify/callback` es la vuelta pública de OAuth: el usuario sale del
  `state` firmado).
- La configuración de la app de Spotify sólo la edita el admin; los usuarios
  sólo conectan su cuenta.
- Tests con Vitest (`npm test`, base en memoria).

## Frontend (`web/`)

- `src/api/client.ts`: cliente HTTP central y tipos (rutas relativas `/api`;
  en dev las pasa el proxy de Vite). Ante un 401 refresca la sesión una vez.
- `src/auth/`: sesión en `localStorage` (`ea_auth`); `context.ts` separado del
  provider por el fast refresh.
- `src/hooks/useApi.ts`: patrón de carga de datos (usalo en vez de
  `useEffect` a mano).
- Páginas: `/login`, `/registro`, `/` (juegos), `/estatuas`, `/cuenta`,
  `/admin`. Para sumar un juego: página nueva, ruta en `App.tsx`, link en
  `Layout` y tarjeta en `HomePage`.
- Estilos en `src/index.css`, siempre con variables (`var(--...)`), claro y
  oscuro.
- `npm run lint` (oxlint), `npm test` (Vitest), `npm run build`.

## Checklist

1. ¿Schema en `server/src/db/index.ts` si tocaste datos?
2. ¿Tipos y llamadas en `web/src/api/client.ts` si tocaste un endpoint?
3. ¿Bump de `web/package.json`?
4. ¿`npm run lint`, `npm test`, `npm run build` en `web/` y `npm test`,
   `npm run build` en `server/`?
