// Cliente HTTP central y contrato de tipos con el backend. Todas las llamadas
// son relativas (/api/...): en producción nginx las pasa al backend y en dev
// lo hace el proxy de Vite.

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// La capa de auth registra cómo renovar la sesión y qué hacer cuando ya no se puede.
type RefreshHandler = () => Promise<string | null>;
let refreshHandler: RefreshHandler | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setAuthCallbacks(callbacks: { refresh: RefreshHandler | null; onUnauthorized: (() => void) | null }) {
  refreshHandler = callbacks.refresh;
  unauthorizedHandler = callbacks.onUnauthorized;
}

// Varias requests con 401 a la vez comparten un solo refresh.
let refreshInFlight: Promise<string | null> | null = null;

function refreshSession(): Promise<string | null> {
  if (!refreshHandler) return Promise.resolve(null);
  refreshInFlight ??= refreshHandler().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

function doFetch(path: string, options: RequestInit, token?: string | null): Promise<Response> {
  return fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers ?? {}),
    },
  });
}

async function request<T>(path: string, options: RequestInit = {}, token?: string | null): Promise<T> {
  let res = await doFetch(path, options, token);
  // Access token vencido: se renueva una vez y se reintenta.
  if (res.status === 401 && token) {
    const newToken = await refreshSession();
    if (newToken) res = await doFetch(path, options, newToken);
    if (res.status === 401) unauthorizedHandler?.();
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
    throw new ApiError(res.status, body.error ?? "No se pudo completar el pedido", body.code);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
});

// --- Tipos ---------------------------------------------------------------------

export type UserRole = "user" | "admin";
export type UserStatus = "pending" | "active" | "rejected" | "disabled";

export interface User {
  id: number;
  displayName: string;
  email: string | null;
  username: string | null;
  avatarUrl: string | null;
  role: UserRole;
  status: UserStatus;
  provider: "google" | "password";
  createdAt: string;
  approvedAt: string | null;
  lastLoginAt: string | null;
}

export interface Session {
  token: string;
  refreshToken: string;
  user: User;
}

export interface SpotifyAccount {
  spotifyId: string;
  displayName: string | null;
  premium: boolean | null;
  connectedAt: string;
}

export interface SpotifyStatus {
  configured: boolean;
  account: SpotifyAccount | null;
}

export interface SpotifyDevice {
  id: string;
  name: string;
  type: string;
  isActive: boolean;
  isRestricted: boolean;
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

export interface AdminSettings {
  publicUrl: string | null;
  googleConfigured: boolean;
  spotify: {
    clientId: string | null;
    hasSecret: boolean;
    fromEnv: boolean;
    redirectUri: string | null;
    connectedAccounts: number;
  };
}

// --- Llamadas ------------------------------------------------------------------

export const api = {
  authConfig: () => request<{ googleClientId: string | null }>("/api/auth/config"),
  loginGoogle: (credential: string) => request<Session>("/api/auth/google", json("POST", { credential })),
  login: (username: string, password: string) => request<Session>("/api/auth/login", json("POST", { username, password })),
  register: (body: { username: string; password: string; displayName: string }) =>
    request<{ status: UserStatus }>("/api/auth/register", json("POST", body)),
  refresh: (refreshToken: string) => request<Session>("/api/auth/refresh", json("POST", { refreshToken })),
  logout: (refreshToken: string) => request<{ ok: true }>("/api/auth/logout", json("POST", { refreshToken })),
  me: (token: string) => request<{ user: User }>("/api/auth/me", {}, token),

  spotifyStatus: (token: string) => request<SpotifyStatus>("/api/spotify", {}, token),
  spotifyOAuthUrl: (token: string, returnTo: string) =>
    request<{ url: string }>(`/api/spotify/oauth/url?${new URLSearchParams({ returnTo })}`, {}, token),
  disconnectSpotify: (token: string) => request<SpotifyStatus>("/api/spotify/account", json("DELETE"), token),
  spotifyDevices: (token: string) => request<{ devices: SpotifyDevice[] }>("/api/spotify/devices", {}, token),
  spotifyPlaylists: (token: string) => request<{ items: SpotifyItem[] }>("/api/spotify/playlists", {}, token),
  searchSpotify: (token: string, q: string) =>
    request<{ items: SpotifyItem[] }>(`/api/spotify/search?${new URLSearchParams({ q })}`, {}, token),
  spotifyPlay: (token: string, body: { deviceId?: string; uri?: string }) =>
    request<{ ok: true }>("/api/spotify/play", json("POST", body), token),
  spotifyPause: (token: string, deviceId?: string) =>
    request<{ ok: true }>("/api/spotify/pause", json("POST", { deviceId }), token),

  adminUsers: (token: string) => request<{ users: User[] }>("/api/admin/users", {}, token),
  setUserStatus: (token: string, id: number, status: "active" | "rejected" | "disabled") =>
    request<{ user: User }>(`/api/admin/users/${id}/status`, json("POST", { status }), token),
  deleteUser: (token: string, id: number) => request<{ ok: true }>(`/api/admin/users/${id}`, json("DELETE"), token),
  adminSettings: (token: string) => request<AdminSettings>("/api/admin/settings", {}, token),
  saveSpotifySettings: (token: string, body: { clientId: string; clientSecret?: string }) =>
    request<AdminSettings>("/api/admin/settings/spotify", json("PUT", body), token),
};
