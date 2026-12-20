import cors from "cors";
import express from "express";
import { config } from "./config.js";
import "./db/index.js"; // inicializa la base (side effect)
import { cleanupRefreshTokens } from "./auth/refreshTokens.js";
import adminRouter from "./routes/admin.js";
import authRouter from "./routes/auth.js";
import spotifyRouter, { spotifyCallbackRouter } from "./routes/spotify.js";

const app = express();
// Detrás de nginx (y del Cloudflare Tunnel): la IP real viene en X-Forwarded-For.
app.set("trust proxy", true);
app.disable("x-powered-by");
app.use(cors({ origin: config.corsOrigins }));
app.use(express.json({ limit: "100kb" }));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});
app.use("/api/auth", authRouter);
app.use("/api/admin", adminRouter);
// La vuelta de Spotify va antes que el router con sesión (no lleva token).
app.use("/api/spotify", spotifyCallbackRouter);
app.use("/api/spotify", spotifyRouter);

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "No existe" });
});

cleanupRefreshTokens();
setInterval(cleanupRefreshTokens, 24 * 3600 * 1000).unref();

app.listen(config.port, () => {
  console.log(`El Animador API escuchando en el puerto ${config.port}`);
  if (!config.google.clientId) console.warn("GOOGLE_CLIENT_ID vacío: el login con Google queda deshabilitado.");
  if (!config.publicUrl) console.warn("PUBLIC_URL vacío: Spotify sólo va a poder volver a la web si se abre por https o 127.0.0.1.");
  if (config.jwtSecret === "dev-secret-change-me") console.warn("JWT_SECRET no configurado: usando uno de desarrollo.");
});
