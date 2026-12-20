// Spotify para las animaciones (ej. el juego de las estatuas). No reproduce
// nada acá: controla el Spotify que el usuario tiene abierto (celu, compu, parlante) con la Web API
// (Spotify Connect). Hace falta Premium para poner play/pausa.
//
// Desde febrero de 2026 las apps en "Development Mode" exigen que el dueño
// tenga Premium, admiten hasta 5 usuarios y la búsqueda devuelve hasta 10
// resultados por tipo.

import { config } from "../config.js";
import { getSetting, setSetting } from "../db/settings.js";
import { db } from "../db/index.js";

const API = "https://api.spotify.com/v1";
const ACCOUNTS = "https://accounts.spotify.com";

export const SPOTIFY_SCOPES = [
  "user-read-private",
  "user-read-playback-state",
  "user-modify-playback-state",
  "user-read-currently-playing",
  "playlist-read-private",
  "playlist-read-collaborative",
];

export class SpotifyError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

// --- Configuración de la app ------------------------------------------------
//
// Una sola app de Spotify para todo el sitio: la carga el admin (o vienen de
// SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET). Cada usuario conecta su cuenta.

export interface SpotifySettings {
  clientId: string;
  clientSecret: string;
}

export function getSpotifySettings(): SpotifySettings & { fromEnv: boolean } {
  const clientId = getSetting("spotify_client_id");
  const clientSecret = getSetting("spotify_client_secret");
  return {
    clientId: clientId || config.spotify.clientId,
    clientSecret: clientSecret || config.spotify.clientSecret,
    fromEnv: !clientId && Boolean(config.spotify.clientId),
  };
}

/** `clientSecret` undefined = dejar el que ya estaba guardado. */
export function saveSpotifySettings(input: { clientId: string; clientSecret?: string }): void {
  setSetting("spotify_client_id", input.clientId);
  if (input.clientSecret) setSetting("spotify_client_secret", input.clientSecret);
}

export function isSpotifyConfigured(s: SpotifySettings = getSpotifySettings()): boolean {
  return Boolean(s.clientId && s.clientSecret);
}

export function buildAuthorizeUrl(s: SpotifySettings, redirectUri: string, state: string): string {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: s.clientId,
    scope: SPOTIFY_SCOPES.join(" "),
    redirect_uri: redirectUri,
    state,
  });
  return `${ACCOUNTS}/authorize?${params}`;
}

// --- Cuenta conectada -------------------------------------------------------

interface AccountRow {
  user_id: number;
  spotify_id: string;
  display_name: string | null;
  product: string | null;
  access_token: string;
  refresh_token: string;
  expires_at: number;
  connected_at: string;
}

export interface SpotifyAccountInfo {
  spotifyId: string;
  displayName: string | null;
  // null = no se sabe: desde febrero de 2026 GET /me ya no trae `product`
  // para las apps en Development Mode. Si no es Premium, el play/pausa falla
  // con PREMIUM_REQUIRED y ahí se avisa.
  premium: boolean | null;
  connectedAt: string;
}

function findAccount(userId: number): AccountRow | undefined {
  return db.prepare("SELECT * FROM spotify_accounts WHERE user_id = ?").get(userId) as AccountRow | undefined;
}

export function getSpotifyAccount(userId: number): SpotifyAccountInfo | null {
  const row = findAccount(userId);
  if (!row) return null;
  return {
    spotifyId: row.spotify_id,
    displayName: row.display_name,
    premium: row.product ? row.product === "premium" : null,
    connectedAt: row.connected_at,
  };
}

export function disconnectSpotify(userId: number): void {
  db.prepare("DELETE FROM spotify_accounts WHERE user_id = ?").run(userId);
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}

async function tokenRequest(s: SpotifySettings, body: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(`${ACCOUNTS}/api/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${Buffer.from(`${s.clientId}:${s.clientSecret}`).toString("base64")}`,
    },
    body: new URLSearchParams(body),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<TokenResponse> & {
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !data.access_token) {
    if (data.error === "invalid_client") {
      throw new SpotifyError("Spotify rechazó la configuración de la app: avisale al admin.", 502);
    }
    if (data.error === "invalid_grant") {
      throw new SpotifyError(
        body.grant_type === "refresh_token"
          ? "La conexión con Spotify venció o se revocó: conectá la cuenta de nuevo."
          : "La autorización de Spotify venció o el Redirect URI no coincide. Probá de nuevo.",
        409,
      );
    }
    throw new SpotifyError(`Spotify no devolvió un token (${data.error_description ?? data.error ?? res.status})`, 502);
  }
  return data as TokenResponse;
}

/** Cambia el code de la vuelta de OAuth por tokens y guarda la cuenta. */
export async function connectSpotify(userId: number, code: string, redirectUri: string): Promise<SpotifyAccountInfo> {
  const token = await tokenRequest(getSpotifySettings(), {
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
  });
  if (!token.refresh_token) throw new SpotifyError("Spotify no devolvió un refresh token", 502);
  const me = await rawApi<{ id: string; display_name?: string | null; product?: string }>(
    token.access_token,
    "GET",
    "/me",
  );
  db.prepare(
    `INSERT INTO spotify_accounts (user_id, spotify_id, display_name, product, access_token, refresh_token, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (user_id) DO UPDATE SET
       spotify_id = excluded.spotify_id,
       display_name = excluded.display_name,
       product = excluded.product,
       access_token = excluded.access_token,
       refresh_token = excluded.refresh_token,
       expires_at = excluded.expires_at,
       connected_at = CURRENT_TIMESTAMP`,
  ).run(
    userId,
    me.id,
    me.display_name ?? null,
    me.product ?? null,
    token.access_token,
    token.refresh_token,
    Date.now() + token.expires_in * 1000,
  );
  return getSpotifyAccount(userId)!;
}

// Refresh concurrentes del mismo usuario comparten la misma promesa.
const refreshing = new Map<number, Promise<string>>();

async function accessToken(userId: number, force = false): Promise<string> {
  const row = findAccount(userId);
  if (!row) throw new SpotifyError("Conectá tu cuenta de Spotify primero.", 409);
  if (!force && row.expires_at - 60_000 > Date.now()) return row.access_token;
  let pending = refreshing.get(userId);
  if (!pending) {
    pending = (async () => {
      try {
        const token = await tokenRequest(getSpotifySettings(), {
          grant_type: "refresh_token",
          refresh_token: row.refresh_token,
        });
        db.prepare(
          `UPDATE spotify_accounts
           SET access_token = ?, refresh_token = COALESCE(?, refresh_token), expires_at = ?
           WHERE user_id = ?`,
        ).run(token.access_token, token.refresh_token ?? null, Date.now() + token.expires_in * 1000, userId);
        return token.access_token;
      } catch (err) {
        // Un refresh token revocado no sirve más: hay que volver a conectar.
        if (err instanceof SpotifyError && err.status === 409) disconnectSpotify(userId);
        throw err;
      } finally {
        refreshing.delete(userId);
      }
    })();
    refreshing.set(userId, pending);
  }
  return pending;
}

// --- Llamadas a la Web API --------------------------------------------------

class SpotifyApiError extends Error {
  constructor(
    public httpStatus: number,
    public reason: string | undefined,
    message: string,
  ) {
    super(message);
  }
}

async function rawApi<T>(token: string, method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = undefined;
  }
  if (!res.ok) {
    const err = (data as { error?: { message?: string; reason?: string } } | undefined)?.error;
    throw new SpotifyApiError(res.status, err?.reason, err?.message ?? text.slice(0, 200));
  }
  return data as T;
}

/** Traduce los errores de Spotify a algo que se entienda en la pantalla. */
function friendly(err: SpotifyApiError): SpotifyError {
  if (err.reason === "NO_ACTIVE_DEVICE" || (err.httpStatus === 404 && /device/i.test(err.message))) {
    return new SpotifyError(
      "No encuentro un Spotify abierto: abrilo en el celu, la compu o el parlante, poné play una vez y tocá «Actualizar».",
      409,
    );
  }
  if (err.reason === "PREMIUM_REQUIRED") {
    return new SpotifyError("Para controlar la reproducción, Spotify pide una cuenta Premium.", 403);
  }
  if (err.httpStatus === 403) {
    return new SpotifyError(
      "Spotify no deja usar la app con esta cuenta: pedile al admin que la agregue en «User Management» de la app de Spotify (mientras la app esté en Development Mode, hasta 5 cuentas).",
      403,
    );
  }
  if (err.httpStatus === 429) {
    return new SpotifyError("Spotify pidió esperar un momento (demasiados pedidos). Probá en unos segundos.", 429);
  }
  return new SpotifyError(`Spotify respondió un error (${err.httpStatus}): ${err.message}`, 502);
}

// `ignore` permite tolerar errores esperables (ej. pausar algo ya pausado).
async function spotifyApi<T>(
  userId: number,
  method: string,
  path: string,
  body?: unknown,
  ignore?: (err: SpotifyApiError) => boolean,
): Promise<T> {
  const attempt = async (token: string): Promise<T> => {
    try {
      return await rawApi<T>(token, method, path, body);
    } catch (err) {
      if (!(err instanceof SpotifyApiError)) throw new SpotifyError("No se pudo hablar con Spotify", 502);
      if (ignore?.(err)) return undefined as T;
      throw err;
    }
  };
  try {
    return await attempt(await accessToken(userId));
  } catch (err) {
    if (!(err instanceof SpotifyApiError)) throw err;
    if (err.httpStatus !== 401) throw friendly(err);
  }
  // 401: el token se venció antes de lo previsto; se renueva una vez.
  try {
    return await attempt(await accessToken(userId, true));
  } catch (err) {
    throw err instanceof SpotifyApiError ? friendly(err) : err;
  }
}

// --- Dispositivos, búsqueda y playlists ------------------------------------

export interface SpotifyDevice {
  id: string;
  name: string;
  type: string;
  isActive: boolean;
  isRestricted: boolean;
}

export async function listDevices(userId: number): Promise<SpotifyDevice[]> {
  const data = await spotifyApi<{
    devices?: { id: string | null; name: string; type: string; is_active: boolean; is_restricted: boolean }[];
  }>(userId, "GET", "/me/player/devices");
  return (data?.devices ?? [])
    .filter((d) => d.id)
    .map((d) => ({ id: d.id!, name: d.name, type: d.type, isActive: d.is_active, isRestricted: d.is_restricted }));
}

export interface SpotifyItem {
  uri: string;
  kind: "track" | "playlist" | "album";
  title: string;
  subtitle: string;
  image: string | null;
  durationMs: number | null;
  trackCount: number | null;
}

interface ImageObj {
  url: string;
  width?: number | null;
}

// La más chica que tenga al menos 64px (las listas vienen de mayor a menor).
function pickImage(images: ImageObj[] | null | undefined): string | null {
  if (!images?.length) return null;
  const ok = images.filter((i) => (i.width ?? 300) >= 64);
  return (ok.at(-1) ?? images[0]).url;
}

interface TrackObj {
  uri: string;
  name: string;
  duration_ms: number;
  artists?: { name: string }[];
  album?: { images?: ImageObj[] };
}

interface PlaylistObj {
  uri: string;
  name: string;
  owner?: { display_name?: string | null };
  images?: ImageObj[] | null;
  // En 2026 Spotify renombró "tracks" a "items" en las playlists.
  tracks?: { total?: number };
  items?: { total?: number };
}

export function mapTrack(t: TrackObj): SpotifyItem {
  return {
    uri: t.uri,
    kind: "track",
    title: t.name,
    subtitle: (t.artists ?? []).map((a) => a.name).join(", "),
    image: pickImage(t.album?.images),
    durationMs: t.duration_ms ?? null,
    trackCount: null,
  };
}

export function mapPlaylist(p: PlaylistObj): SpotifyItem {
  return {
    uri: p.uri,
    kind: "playlist",
    title: p.name,
    subtitle: p.owner?.display_name ? `Playlist de ${p.owner.display_name}` : "Playlist",
    image: pickImage(p.images),
    durationMs: null,
    trackCount: p.items?.total ?? p.tracks?.total ?? null,
  };
}

export async function searchSpotify(userId: number, q: string): Promise<SpotifyItem[]> {
  const params = new URLSearchParams({ q, type: "track,playlist", limit: "10" });
  const data = await spotifyApi<{
    tracks?: { items?: (TrackObj | null)[] };
    playlists?: { items?: (PlaylistObj | null)[] };
  }>(userId, "GET", `/search?${params}`);
  // Spotify a veces devuelve playlists null en la lista: se descartan.
  const tracks = (data?.tracks?.items ?? []).filter((t): t is TrackObj => Boolean(t?.uri)).map(mapTrack);
  const playlists = (data?.playlists?.items ?? []).filter((p): p is PlaylistObj => Boolean(p?.uri)).map(mapPlaylist);
  return [...tracks, ...playlists];
}

export async function myPlaylists(userId: number): Promise<SpotifyItem[]> {
  const data = await spotifyApi<{ items?: (PlaylistObj | null)[] }>(userId, "GET", "/me/playlists?limit=50");
  return (data?.items ?? []).filter((p): p is PlaylistObj => Boolean(p?.uri)).map(mapPlaylist);
}

// --- Reproducción -----------------------------------------------------------

const URI_RE = /^spotify:(track|playlist|album):[0-9A-Za-z]{22}$/;

export function isSpotifyUri(uri: string): boolean {
  return URI_RE.test(uri);
}

/**
 * Sin `uri`, retoma lo que estaba sonando. Con `uri`, arranca esa canción o
 * playlist desde el principio y la deja en repetición (como hace el juego con
 * YouTube cuando un video termina).
 */
export async function play(userId: number, opts: { deviceId?: string; uri?: string }): Promise<void> {
  const qs = opts.deviceId ? `?device_id=${encodeURIComponent(opts.deviceId)}` : "";
  let body: unknown;
  if (opts.uri) {
    if (!isSpotifyUri(opts.uri)) throw new SpotifyError("Ese no es un link de Spotify válido", 400);
    body = opts.uri.startsWith("spotify:track:") ? { uris: [opts.uri] } : { context_uri: opts.uri };
  }
  await spotifyApi(userId, "PUT", `/me/player/play${qs}`, body);
  if (opts.uri) {
    const state = opts.uri.startsWith("spotify:track:") ? "track" : "context";
    // Que no se corte sola al terminar. Si falla, el juego sigue igual.
    await spotifyApi(userId, "PUT", `/me/player/repeat?state=${state}${qs ? `&${qs.slice(1)}` : ""}`).catch(
      () => undefined,
    );
  }
}

export async function pause(userId: number, deviceId?: string): Promise<void> {
  const qs = deviceId ? `?device_id=${encodeURIComponent(deviceId)}` : "";
  // Pausar algo que ya está en pausa da 403 "Restriction violated": da igual.
  await spotifyApi(
    userId,
    "PUT",
    `/me/player/pause${qs}`,
    undefined,
    (err) => err.httpStatus === 403 && err.reason !== "PREMIUM_REQUIRED",
  );
}
