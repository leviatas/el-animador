import { Router, type Request } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { revokeAllRefreshTokens } from "../auth/refreshTokens.js";
import { deleteUser, findUser, listUsers, setStatus, toPublicUser, type UserStatus } from "../auth/users.js";
import { disconnectSpotify, getSpotifySettings, saveSpotifySettings } from "../games/spotify.js";
import { logInfo } from "../logger.js";
import { requireAdmin, requireAuth } from "../middleware/requireAuth.js";
import { spotifyRedirectUri } from "./spotify.js";
import { db } from "../db/index.js";

// Panel del admin: aprobar cuentas y configurar la app de Spotify.
const router = Router();
router.use(requireAuth, requireAdmin);

router.get("/users", (_req, res) => {
  res.json({ users: listUsers() });
});

const idParam = z.coerce.number().int().positive();

function targetUser(req: Request) {
  const id = idParam.safeParse(req.params.id);
  return id.success ? findUser(id.data) : undefined;
}

const statusSchema = z.object({ status: z.enum(["active", "rejected", "disabled"]) });

router.post("/users/:id/status", (req, res) => {
  const user = targetUser(req);
  const parsed = statusSchema.safeParse(req.body);
  if (!user || !parsed.success) {
    res.status(user ? 400 : 404).json({ error: user ? "Estado inválido" : "No existe ese usuario" });
    return;
  }
  if (user.id === req.user!.userId) {
    res.status(400).json({ error: "No podés cambiar tu propia cuenta" });
    return;
  }
  const status: UserStatus = parsed.data.status;
  const updated = setStatus(user.id, status);
  if (status !== "active") revokeAllRefreshTokens(user.id);
  logInfo("user_status", `${user.username ?? user.email} (id ${user.id}) → ${status}`);
  res.json({ user: toPublicUser(updated!) });
});

router.delete("/users/:id", (req, res) => {
  const user = targetUser(req);
  if (!user) {
    res.status(404).json({ error: "No existe ese usuario" });
    return;
  }
  if (user.id === req.user!.userId || user.role === "admin") {
    res.status(400).json({ error: "No se puede borrar una cuenta de admin" });
    return;
  }
  deleteUser(user.id);
  logInfo("user_deleted", `${user.username ?? user.email} (id ${user.id})`);
  res.json({ ok: true });
});

// --- Configuración ---------------------------------------------------------

function settingsResponse() {
  const spotify = getSpotifySettings();
  return {
    publicUrl: config.publicUrl || null,
    googleConfigured: Boolean(config.google.clientId),
    spotify: {
      clientId: spotify.clientId || null,
      hasSecret: Boolean(spotify.clientSecret),
      fromEnv: spotify.fromEnv,
      // Lo que hay que cargar en "Redirect URIs" de la app de Spotify.
      redirectUri: config.publicUrl ? spotifyRedirectUri(config.publicUrl) : null,
      connectedAccounts: (db.prepare("SELECT COUNT(*) AS n FROM spotify_accounts").get() as { n: number }).n,
    },
  };
}

router.get("/settings", (_req, res) => {
  res.json(settingsResponse());
});

const spotifySchema = z.object({
  clientId: z
    .string()
    .trim()
    .regex(/^[0-9a-f]{32}$/i, "El Client ID son 32 caracteres (letras y números)"),
  // Vacío = dejar el que ya estaba guardado.
  clientSecret: z
    .string()
    .trim()
    .regex(/^([0-9a-f]{32})?$/i, "El Client secret son 32 caracteres (letras y números)")
    .optional(),
});

router.put("/settings/spotify", (req, res) => {
  const parsed = spotifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Datos inválidos" });
    return;
  }
  const before = getSpotifySettings();
  if (!parsed.data.clientSecret && !before.clientSecret) {
    res.status(400).json({ error: "Falta el Client secret" });
    return;
  }
  saveSpotifySettings(parsed.data);
  // Con otra app de Spotify los tokens de todos dejan de servir.
  if (before.clientId && before.clientId !== parsed.data.clientId) {
    const ids = db.prepare("SELECT user_id FROM spotify_accounts").all() as { user_id: number }[];
    for (const { user_id } of ids) disconnectSpotify(user_id);
  }
  logInfo("settings", "configuración de Spotify guardada");
  res.json(settingsResponse());
});

export default router;
