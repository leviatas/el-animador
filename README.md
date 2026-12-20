# El Animador

Juegos para chicos donde el celu es el animador, no el protagonista: música que
corta, órdenes, sonidos y desafíos para jugar con el cuerpo, sin mirar la
pantalla.

Primer juego: **Estatuas**. Suena una canción en tu Spotify (celu, compu o
parlante) y en momentos al azar se corta: ¡todos quietos! La música vuelve sola
o con «Seguir».

## Cuentas

- **Con Google**: entra directo (cuenta activa al toque).
- **Con usuario y contraseña**: se piden en `/registro` y quedan **pendientes**
  hasta que el admin las aprueba en **Admin**.
- **Admin**: quien entra con Google con `ADMIN_EMAIL` (por defecto
  `leviatas@gmail.com`). Aprueba, rechaza, deshabilita o borra cuentas y es el
  único que configura la app de Spotify. Si todavía no está el login con
  Google, se puede crear un admin con usuario y contraseña:
  `docker compose exec server node dist/db/seed.js <usuario> '<contraseña>'`.
- **Spotify**: cada usuario conecta su propia cuenta en **Mi cuenta** (o desde
  el juego). Hace falta Spotify Premium para poner play/pausa.

## Arquitectura

```
server/   API Node + Express + TypeScript (ESM), SQLite (better-sqlite3)
web/      React 19 + Vite + TypeScript, react-router
```

`docker compose` levanta `server`, `web` (nginx: sirve la web y pasa `/api`
al backend) y, si hay token, `tunnel` (Cloudflare Tunnel → `http://web:80`).

## Puesta en marcha

1. **Cloudflare Tunnel**: Zero Trust → Networks → Tunnels → crear un tunnel,
   copiar el token y agregar un *public hostname* (ej.
   `animador.leviatas.com`) con servicio `http://web:80`.
2. **Google**: Google Cloud Console → APIs & Services → Credentials →
   *OAuth client ID* tipo **Web application**. En *Authorized JavaScript
   origins* cargá la URL pública (y `http://localhost:5173` para desarrollo).
   No hace falta redirect URI.
3. **`.env`** (lo crea `prod.sh` desde `.env.example`): `PUBLIC_URL`,
   `CLOUDFLARE_TUNNEL_TOKEN`, `GOOGLE_CLIENT_ID`.
4. `./prod.sh` (git pull + build + up; activa el tunnel si hay token).
5. Entrá con Google con el mail del admin → **Admin** → **App de Spotify**:
   creá la app en el [dashboard de Spotify](https://developer.spotify.com/dashboard)
   con el Redirect URI que muestra la página (`<PUBLIC_URL>/api/spotify/callback`),
   marcá *Web API* y pegá Client ID y secret.

> Mientras la app de Spotify esté en *Development Mode*, sólo pueden
> conectarse las cuentas cargadas en *User Management* (hasta 5) y el dueño de
> la app tiene que tener Premium. Para abrirla a cualquiera hay que pedirle a
> Spotify la extensión de cuota.

## Desarrollo local

```bash
cd server && cp .env.example .env && npm install
npm run seed -- admin '<contraseña>'   # admin sin Google
npm run dev                            # http://localhost:4000

cd web && npm install && npm run dev   # http://localhost:5173 (proxy de /api al 4000)
```

Para probar Spotify en local abrí la web por `http://127.0.0.1:5173` (Spotify
acepta http sólo contra 127.0.0.1) y cargá en la app de Spotify
`http://127.0.0.1:5173/api/spotify/callback`.

## Deploy automático

`.github/workflows/deploy.yml` corre `./prod.sh` en un runner **self-hosted**
registrado para este repo en el servidor, en cada push a `main`. La carpeta se
configura con la variable `DEPLOY_DIR` del repo. `ci.yml` corre lint, tests y
build en cada PR.
