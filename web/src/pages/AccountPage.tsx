import { api, type SpotifyStatus } from "../api/client";
import { useAuth } from "../auth/context";
import { SpotifyAccountCard } from "../components/SpotifyConnect";
import { useSpotifyReturnNotice } from "../hooks/useSpotifyReturnNotice";
import { useApi } from "../hooks/useApi";

export function AccountPage() {
  const { user } = useAuth();
  const spotify = useApi<SpotifyStatus | null>((t) => api.spotifyStatus(t), null);
  const notice = useSpotifyReturnNotice();

  return (
    <>
      <h1>Mi cuenta</h1>
      <section className="card">
        <h2>Datos</h2>
        <dl className="kv">
          <dt>Nombre</dt>
          <dd>{user?.displayName}</dd>
          <dt>Entra con</dt>
          <dd>{user?.provider === "google" ? `Google (${user.email})` : `Usuario «${user?.username}»`}</dd>
          {user?.role === "admin" && (
            <>
              <dt>Rol</dt>
              <dd>Admin</dd>
            </>
          )}
        </dl>
      </section>
      <section className="card">
        <h2>Spotify</h2>
        {notice}
        {spotify.error && !spotify.data && <p className="error">{spotify.error}</p>}
        {spotify.data && <SpotifyAccountCard status={spotify.data} onStatus={spotify.setData} />}
      </section>
    </>
  );
}
