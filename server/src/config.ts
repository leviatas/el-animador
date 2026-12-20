import "dotenv/config";

const trimSlash = (value: string | undefined) => (value ?? "").trim().replace(/\/+$/, "");

export const config = {
  port: Number(process.env.PORT ?? 4000),
  jwtSecret: process.env.JWT_SECRET || "dev-secret-change-me",
  // Access token corto: si el admin deshabilita a alguien, deja de andar
  // cuando vence (el refresh ya chequea el estado de la cuenta).
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "1h",
  refreshExpiresInDays: Number(process.env.REFRESH_EXPIRES_IN_DAYS ?? 30),
  // Sólo hace falta si la web se sirve desde otro origen (ej. `vite dev`).
  corsOrigins: (process.env.CORS_ORIGIN ?? "http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
  dbPath: process.env.DB_PATH ?? "./data/app.db",
  // Dirección https pública de la app (el Cloudflare Tunnel), sin barra final.
  // Spotify vuelve a <PUBLIC_URL>/api/spotify/callback.
  publicUrl: trimSlash(process.env.PUBLIC_URL),
  // El admin aprueba las cuentas con usuario y contraseña. Entra con Google
  // con este mail (o con la cuenta que crea `npm run seed`).
  adminEmail: (process.env.ADMIN_EMAIL || "leviatas@gmail.com").trim().toLowerCase(),
  google: {
    // OAuth Client ID de tipo "Web application" (Google Cloud Console).
    clientId: (process.env.GOOGLE_CLIENT_ID ?? "").trim(),
  },
  // Valor por defecto de la app de Spotify: el admin la puede cargar desde la web.
  spotify: {
    clientId: (process.env.SPOTIFY_CLIENT_ID ?? "").trim(),
    clientSecret: (process.env.SPOTIFY_CLIENT_SECRET ?? "").trim(),
  },
};
