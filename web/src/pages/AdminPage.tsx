import { useState, type FormEvent } from "react";
import { api, ApiError, type AdminSettings, type User, type UserStatus } from "../api/client";
import { useAuth } from "../auth/context";
import { useApi } from "../hooks/useApi";

const errorText = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

const STATUS_LABEL: Record<UserStatus, string> = {
  pending: "Pendiente",
  active: "Activa",
  rejected: "Rechazada",
  disabled: "Deshabilitada",
};

// Las fechas vienen de SQLite en UTC ("YYYY-MM-DD HH:MM:SS").
const formatDate = (value: string | null) =>
  value ? new Date(`${value.replace(" ", "T")}${value.endsWith("Z") ? "" : "Z"}`).toLocaleString("es-AR") : "—";

export function AdminPage() {
  return (
    <>
      <h1>Admin</h1>
      <UsersSection />
      <SpotifySettingsSection />
    </>
  );
}

function UsersSection() {
  const { token, user: me } = useAuth();
  const users = useApi<User[]>((t) => api.adminUsers(t).then((r) => r.users), []);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"pending" | "all">("pending");

  const pending = users.data.filter((u) => u.status === "pending");
  const shown = filter === "pending" ? pending : users.data;

  async function act(fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
      await users.reload();
    } catch (err) {
      setError(errorText(err, "No se pudo completar"));
    }
  }

  const setStatus = (u: User, status: "active" | "rejected" | "disabled") =>
    act(() => api.setUserStatus(token!, u.id, status));

  return (
    <section className="card">
      <div className="row-between">
        <h2>Cuentas</h2>
        <div className="chips" role="radiogroup" aria-label="Qué cuentas mostrar">
          <button
            type="button"
            role="radio"
            aria-checked={filter === "pending"}
            className={`chip${filter === "pending" ? " is-active" : ""}`}
            onClick={() => setFilter("pending")}
          >
            Pendientes ({pending.length})
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={filter === "all"}
            className={`chip${filter === "all" ? " is-active" : ""}`}
            onClick={() => setFilter("all")}
          >
            Todas ({users.data.length})
          </button>
        </div>
      </div>
      {users.error && <p className="error">{users.error}</p>}
      {error && <p className="error">{error}</p>}
      {users.loaded && shown.length === 0 && (
        <p className="text-muted">{filter === "pending" ? "No hay cuentas esperando aprobación." : "No hay cuentas."}</p>
      )}
      <ul className="user-list">
        {shown.map((u) => (
          <li key={u.id} className="user-row">
            <div className="user-main">
              <b>{u.displayName}</b>
              <span className="text-muted">
                {u.provider === "google" ? `Google · ${u.email}` : `Usuario «${u.username}»`}
                {u.role === "admin" ? " · admin" : ""}
              </span>
              <span className="text-muted text-sm">
                Alta {formatDate(u.createdAt)} · Último ingreso {formatDate(u.lastLoginAt)}
              </span>
            </div>
            <span className={`badge badge-${u.status}`}>{STATUS_LABEL[u.status]}</span>
            {u.id !== me?.id && u.role !== "admin" && (
              <div className="chips">
                {u.status !== "active" && (
                  <button type="button" className="chip chip-ok" onClick={() => setStatus(u, "active")}>
                    {u.status === "pending" ? "Aprobar" : "Habilitar"}
                  </button>
                )}
                {u.status === "pending" && (
                  <button type="button" className="chip" onClick={() => setStatus(u, "rejected")}>
                    Rechazar
                  </button>
                )}
                {u.status === "active" && (
                  <button type="button" className="chip" onClick={() => setStatus(u, "disabled")}>
                    Deshabilitar
                  </button>
                )}
                <button
                  type="button"
                  className="chip chip-danger"
                  onClick={() => {
                    if (window.confirm(`¿Borrar la cuenta de ${u.displayName}? No se puede deshacer.`)) {
                      void act(() => api.deleteUser(token!, u.id));
                    }
                  }}
                >
                  Borrar
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function SpotifySettingsSection() {
  const { token } = useAuth();
  const settings = useApi<AdminSettings | null>((t) => api.adminSettings(t), null);
  const [clientId, setClientId] = useState<string | null>(null);
  const [clientSecret, setClientSecret] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const data = settings.data;
  if (!data) return settings.error ? <p className="error">{settings.error}</p> : null;
  const currentId = clientId ?? data.spotify.clientId ?? "";

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!token) return;
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      settings.setData(
        await api.saveSpotifySettings(token, {
          clientId: currentId.trim(),
          ...(clientSecret.trim() ? { clientSecret: clientSecret.trim() } : {}),
        }),
      );
      setClientSecret("");
      setSaved(true);
    } catch (err) {
      setError(errorText(err, "No se pudo guardar"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card">
      <h2>App de Spotify</h2>
      <p className="text-muted">
        Una sola app para todo el sitio; cada usuario después conecta su propia cuenta.{" "}
        {data.spotify.connectedAccounts} {data.spotify.connectedAccounts === 1 ? "cuenta conectada" : "cuentas conectadas"}.
      </p>
      <ol className="steps text-muted">
        <li>
          Entrá al{" "}
          <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noreferrer">
            dashboard de Spotify for Developers
          </a>{" "}
          y tocá <b>Create app</b>.
        </li>
        <li>
          En <b>Redirect URIs</b> pegá exactamente{" "}
          {data.spotify.redirectUri ? (
            <code>{data.spotify.redirectUri}</code>
          ) : (
            <span className="error">(falta configurar PUBLIC_URL en el servidor)</span>
          )}
          , marcá <b>Web API</b> y guardá.
        </li>
        <li>
          En <b>Settings</b> copiá el <b>Client ID</b> y el <b>Client secret</b>.
        </li>
        <li>
          Mientras la app esté en <b>Development Mode</b>, Spotify sólo deja entrar a las cuentas cargadas en{" "}
          <b>User Management</b> (hasta 5) y el dueño de la app tiene que tener Premium. Para abrirla a todos hay que
          pedir la extensión de cuota a Spotify.
        </li>
      </ol>
      <form className="form" onSubmit={save}>
        <label>
          Client ID
          <input value={currentId} onChange={(e) => setClientId(e.target.value)} autoComplete="off" required />
        </label>
        <label>
          Client secret
          <input
            type="password"
            value={clientSecret}
            onChange={(e) => setClientSecret(e.target.value)}
            placeholder={data.spotify.hasSecret ? "Guardado (dejalo vacío para no cambiarlo)" : ""}
            autoComplete="off"
            required={!data.spotify.hasSecret}
          />
        </label>
        <div>
          <button type="submit" className="btn" disabled={saving}>
            {saving ? "Guardando..." : "Guardar"}
          </button>
        </div>
      </form>
      {data.spotify.fromEnv && (
        <p className="text-muted">Ahora se usan SPOTIFY_CLIENT_ID/SECRET del servidor; lo que guardes acá los reemplaza.</p>
      )}
      {saved && <p className="notice-ok">Guardado.</p>}
      {error && <p className="error">{error}</p>}
      {!data.googleConfigured && (
        <p className="error">Ojo: GOOGLE_CLIENT_ID está vacío, así que el login con Google no aparece.</p>
      )}
    </section>
  );
}
