import { useState } from "react";
import { api, ApiError, type SpotifyStatus } from "../api/client";
import { useAuth } from "../auth/context";

const errorText = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

/** Botón para conectar la cuenta de Spotify del usuario (OAuth). */
export function ConnectSpotifyButton({ label = "Conectar Spotify" }: { label?: string }) {
  const { token } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function connect() {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      // Spotify vuelve al backend, que después manda de nuevo a esta página.
      const { url } = await api.spotifyOAuthUrl(token, window.location.origin + window.location.pathname);
      window.location.href = url;
    } catch (err) {
      setError(errorText(err, "No se pudo empezar la conexión"));
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="btn btn-spotify" onClick={connect} disabled={busy}>
        {busy ? "Abriendo Spotify..." : label}
      </button>
      {error && <p className="error">{error}</p>}
    </>
  );
}

/** Estado de la conexión: conectar, ver la cuenta y desconectar. */
export function SpotifyAccountCard({
  status,
  onStatus,
}: {
  status: SpotifyStatus;
  onStatus: (s: SpotifyStatus) => void;
}) {
  const { token } = useAuth();
  const [error, setError] = useState<string | null>(null);

  if (!status.configured) {
    return <p className="text-muted">El admin todavía no configuró Spotify. Volvé a probar más tarde.</p>;
  }
  if (!status.account) {
    return (
      <div className="stack">
        <p>
          Conectá tu cuenta de Spotify (una sola vez). La música suena en tu Spotify —celu, compu o parlante— y El
          Animador le pone pausa y play. Hace falta <b>Spotify Premium</b>.
        </p>
        <div>
          <ConnectSpotifyButton />
        </div>
      </div>
    );
  }

  async function disconnect() {
    if (!token) return;
    try {
      onStatus(await api.disconnectSpotify(token));
    } catch (err) {
      setError(errorText(err, "No se pudo desconectar"));
    }
  }

  return (
    <div className="stack">
      <div className="row-between">
        <span>
          Conectado como <b>{status.account.displayName ?? status.account.spotifyId}</b>
        </span>
        <button type="button" className="chip" onClick={disconnect}>
          Desconectar
        </button>
      </div>
      {status.account.premium === false && (
        <p className="error">Tu cuenta no figura como Premium: Spotify no va a dejar poner play/pausa.</p>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
