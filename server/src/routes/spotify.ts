import { Router, type Request, type Response } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { config } from "../config.js";
import {
  SpotifyError,
  buildAuthorizeUrl,
  connectSpotify,
  disconnectSpotify,
  getSpotifyAccount,
  getSpotifySettings,
  isSpotifyConfigured,
  isSpotifyUri,
  listDevices,
  myPlaylists,
  pause as spotifyPause,
  play as spotifyPlay,
  searchSpotify,
} from "../games/spotify.js";
import { logError, logInfo } from "../logger.js";
import { requireAuth } from "../middleware/requireAuth.js";

// Spotify de cada usuario: conectar/desconectar la cuenta y controlar la
// reproducción (Spotify Connect) desde las animaciones.

export const SPOTIFY_CALLBACK_PATH = "/api/spotify/callback";

function handle(res: Response, err: unknown) {
  if (err instanceof SpotifyError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  console.error("[spotify]", err);
  res.status(502).json({ error: "No se pudo completar el pedido a Spotify" });
}

/** Sólo el origen (esquema + host + puerto) de una URL http(s). */
function originOf(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 300) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
}

/**
 * Base pública de la app: PUBLIC_URL o, si no está, el origen desde el que se
 * abrió la web (sirve en dev con http://127.0.0.1, que Spotify acepta).
 */
function publicBase(req: Request): string | null {
  return config.publicUrl || originOf(req.query.returnTo);
}

export function spotifyRedirectUri(base: string): string {
  return `${base}${SPOTIFY_CALLBACK_PATH}`;
}

// El `state` de OAuth es un JWT corto atado al usuario (anti-CSRF). Lleva el
// redirect usado (tiene que ser el mismo al cambiar el code) y a qué web volver.
const STATE_PURPOSE = "spotify_oauth";

interface SpotifyState {
  userId: number;
  purpose: string;
  redirectUri: string;
  returnTo: string;
}

function verifyState(state: string): SpotifyState | null {
  try {
    const decoded = jwt.verify(state, config.jwtSecret) as Partial<SpotifyState>;
    return decoded.purpose === STATE_PURPOSE &&
      typeof decoded.userId === "number" &&
      typeof decoded.redirectUri === "string" &&
      typeof decoded.returnTo === "string"
      ? (decoded as SpotifyState)
      : null;
  } catch {
    return null;
  }
}

function status(userId: number) {
  return { configured: isSpotifyConfigured(), account: getSpotifyAccount(userId) };
}

// --- Vuelta de Spotify (pública: el usuario sale del `state` firmado) --------

export const spotifyCallbackRouter = Router();

spotifyCallbackRouter.get("/callback", async (req, res) => {
  res.set("Cache-Control", "no-store").set("Referrer-Policy", "no-referrer");
  const state = typeof req.query.state === "string" ? verifyState(req.query.state) : null;
  if (!state) {
    res.redirect(303, `${config.publicUrl}/cuenta?${new URLSearchParams({ spotify_error: "La autorización venció. Probá de nuevo." })}`);
    return;
  }
  const back = (params: Record<string, string>) => res.redirect(303, `${state.returnTo}?${new URLSearchParams(params)}`);
  const code = typeof req.query.code === "string" && req.query.code.length <= 2000 ? req.query.code : null;
  if (!code) {
    back({
      spotify_error:
        req.query.error === "access_denied" ? "Cancelaste la autorización en Spotify." : "Spotify no devolvió una autorización.",
    });
    return;
  }
  try {
    const account = await connectSpotify(state.userId, code, state.redirectUri);
    logInfo("spotify_connected", `usuario ${state.userId}: ${account.displayName ?? account.spotifyId}`);
    back({ spotify: "connected" });
  } catch (err) {
    logError("spotify_connect_failed", `usuario ${state.userId}: ${(err as Error).message}`);
    back({ spotify_error: err instanceof SpotifyError ? err.message : "No se pudo conectar Spotify" });
  }
});

// --- Rutas con sesión ----------------------------------------------------------

const router = Router();
router.use(requireAuth);

router.get("/", (req, res) => {
  res.json(status(req.user!.userId));
});

// Páginas de la web a las que se puede volver después de autorizar.
const RETURN_PATHS = ["/cuenta", "/estatuas"];

router.get("/oauth/url", (req, res) => {
  const settings = getSpotifySettings();
  if (!isSpotifyConfigured(settings)) {
    res.status(400).json({ error: "El admin todavía no configuró la app de Spotify." });
    return;
  }
  const base = publicBase(req);
  const origin = originOf(req.query.returnTo);
  if (!base || !origin) {
    res.status(400).json({ error: "Falta configurar PUBLIC_URL en el servidor" });
    return;
  }
  const path = new URL(req.query.returnTo as string).pathname;
  const returnTo = `${origin}${RETURN_PATHS.includes(path) ? path : RETURN_PATHS[0]}`;
  const redirectUri = spotifyRedirectUri(base);
  const state = jwt.sign(
    { userId: req.user!.userId, purpose: STATE_PURPOSE, redirectUri, returnTo },
    config.jwtSecret,
    { expiresIn: "10m" },
  );
  res.json({ url: buildAuthorizeUrl(settings, redirectUri, state) });
});

router.delete("/account", (req, res) => {
  disconnectSpotify(req.user!.userId);
  logInfo("spotify_disconnected", `usuario ${req.user!.userId}`);
  res.json(status(req.user!.userId));
});

router.get("/devices", async (req, res) => {
  try {
    res.json({ devices: await listDevices(req.user!.userId) });
  } catch (err) {
    handle(res, err);
  }
});

router.get("/playlists", async (req, res) => {
  try {
    res.json({ items: await myPlaylists(req.user!.userId) });
  } catch (err) {
    handle(res, err);
  }
});

const searchSchema = z.object({ q: z.string().trim().min(1, "Escribí qué buscar").max(200) });

router.get("/search", async (req, res) => {
  const parsed = searchSchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Datos inválidos" });
    return;
  }
  try {
    res.json({ items: await searchSpotify(req.user!.userId, parsed.data.q) });
  } catch (err) {
    handle(res, err);
  }
});

const deviceIdSchema = z.string().trim().min(1).max(200).optional();

const playSchema = z.object({
  deviceId: deviceIdSchema,
  uri: z.string().refine(isSpotifyUri, "Ese no es un link de Spotify válido").optional(),
});

router.post("/play", async (req, res) => {
  const parsed = playSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Datos inválidos" });
    return;
  }
  try {
    await spotifyPlay(req.user!.userId, parsed.data);
    res.json({ ok: true });
  } catch (err) {
    handle(res, err);
  }
});

router.post("/pause", async (req, res) => {
  const parsed = z.object({ deviceId: deviceIdSchema }).safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Datos inválidos" });
    return;
  }
  try {
    await spotifyPause(req.user!.userId, parsed.data.deviceId);
    res.json({ ok: true });
  } catch (err) {
    handle(res, err);
  }
});

export default router;
