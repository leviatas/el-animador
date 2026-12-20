import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { api, ApiError, type SpotifyDevice, type SpotifyItem, type SpotifyStatus } from "../../api/client";
import { useAuth } from "../../auth/context";
import { SpotifyAccountCard } from "../../components/SpotifyConnect";
import { useSpotifyReturnNotice } from "../../hooks/useSpotifyReturnNotice";
import { useApi } from "../../hooks/useApi";
import type { SpotifySelection } from "./spotifySelection";

// Spotify para las estatuas: no suena en la página, sino en el Spotify que
// esté abierto (celu, compu, parlante). Desde acá sólo se elige qué poner y
// en qué dispositivo; el juego manda play y pausa.

const errorText = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

const formatMs = (ms: number) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

const DEVICE_ICONS: Record<string, string> = {
  Smartphone: "📱",
  Computer: "💻",
  Speaker: "🔊",
  TV: "📺",
};

export function SpotifyPanel({
  selection,
  onSelect,
}: {
  selection: SpotifySelection | null;
  onSelect: (s: SpotifySelection | null) => void;
}) {
  const status = useApi<SpotifyStatus | null>((t) => api.spotifyStatus(t), null);
  const notice = useSpotifyReturnNotice();

  if (!status.loaded) return status.error ? <p className="error">{status.error}</p> : null;
  const data = status.data!;
  if (!data.configured || !data.account) {
    return (
      <>
        {notice}
        <SpotifyAccountCard status={data} onStatus={status.setData} />
      </>
    );
  }
  return (
    <>
      {notice}
      <SpotifyPicker status={data} selection={selection} onSelect={onSelect} onStatus={status.setData} />
    </>
  );
}

function SpotifyPicker({
  status,
  selection,
  onSelect,
  onStatus,
}: {
  status: SpotifyStatus;
  selection: SpotifySelection | null;
  onSelect: (s: SpotifySelection | null) => void;
  onStatus: (s: SpotifyStatus) => void;
}) {
  const { token } = useAuth();
  const [devices, setDevices] = useState<SpotifyDevice[] | null>(null);
  const [devicesError, setDevicesError] = useState<string | null>(null);
  const [loadingDevices, setLoadingDevices] = useState(false);
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<SpotifyItem[] | null>(null);
  const [listLabel, setListLabel] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // La selección más nueva, para elegir dispositivo sin pisar la canción.
  const selectionRef = useRef(selection);
  // onSelect cambia en cada render del padre: va por ref para no recargar.
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    selectionRef.current = selection;
    onSelectRef.current = onSelect;
  }, [selection, onSelect]);

  const loadDevices = useCallback(async () => {
    if (!token) return;
    setLoadingDevices(true);
    setDevicesError(null);
    try {
      const { devices: list } = await api.spotifyDevices(token);
      setDevices(list);
      // Si el elegido ya no está, se usa el activo (o el primero).
      const current = selectionRef.current;
      if (current && !list.some((d) => d.id === current.deviceId)) {
        const fallback = list.find((d) => d.isActive && !d.isRestricted) ?? list.find((d) => !d.isRestricted);
        onSelectRef.current({ ...current, deviceId: fallback?.id ?? null });
      }
    } catch (err) {
      setDevicesError(errorText(err, "No se pudieron leer los dispositivos"));
    } finally {
      setLoadingDevices(false);
    }
  }, [token]);

  // Fuera del render del efecto (y una sola vez aunque StrictMode lo monte dos).
  useEffect(() => {
    const id = window.setTimeout(() => void loadDevices(), 0);
    return () => window.clearTimeout(id);
  }, [loadDevices]);

  async function run(label: string, loader: () => Promise<{ items: SpotifyItem[] }>) {
    setLoading(true);
    setError(null);
    try {
      const res = await loader();
      setItems(res.items);
      setListLabel(label);
    } catch (err) {
      setError(errorText(err, "No se pudo leer Spotify"));
    } finally {
      setLoading(false);
    }
  }

  function search(e: FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!token || !q) return;
    void run(`Resultados para «${q}»`, () => api.searchSpotify(token, q));
  }

  function pick(item: SpotifyItem) {
    const usable = devices?.filter((d) => !d.isRestricted) ?? [];
    const deviceId =
      selection?.deviceId && usable.some((d) => d.id === selection.deviceId)
        ? selection.deviceId
        : ((usable.find((d) => d.isActive) ?? usable[0])?.id ?? null);
    onSelect({ item, deviceId });
  }

  async function disconnect() {
    if (!token) return;
    try {
      onSelect(null);
      onStatus(await api.disconnectSpotify(token));
    } catch (err) {
      setError(errorText(err, "No se pudo desconectar"));
    }
  }

  const usableDevices = devices?.filter((d) => !d.isRestricted) ?? [];

  return (
    <div className="songsearch">
      <div className="spotify-account">
        <span>
          Conectado como <b>{status.account!.displayName ?? status.account!.spotifyId}</b>
        </span>
        {status.account!.premium === false && (
          <span className="error">Tu cuenta no figura como Premium: Spotify no va a dejar poner play/pausa.</span>
        )}
        <button type="button" className="chip" onClick={disconnect}>
          Desconectar
        </button>
      </div>

      <div className="spotify-devices">
        <label htmlFor="spotify-device">Suena en</label>
        <div className="hstack">
          <select
            id="spotify-device"
            value={selection?.deviceId ?? ""}
            disabled={usableDevices.length === 0}
            onChange={(e) => selection && onSelect({ ...selection, deviceId: e.target.value || null })}
          >
            {usableDevices.length === 0 && <option value="">No hay ningún Spotify abierto</option>}
            {usableDevices.length > 0 && !selection && <option value="">Elegí primero una canción</option>}
            {usableDevices.map((d) => (
              <option key={d.id} value={d.id}>
                {DEVICE_ICONS[d.type] ?? "🎧"} {d.name}
                {d.isActive ? " (activo)" : ""}
              </option>
            ))}
          </select>
          <button type="button" className="chip" onClick={loadDevices} disabled={loadingDevices}>
            {loadingDevices ? "Buscando..." : "Actualizar"}
          </button>
        </div>
        {devices && usableDevices.length === 0 && !devicesError && (
          <p className="text-muted m-0">
            Abrí Spotify en el celu, la compu o el parlante (si no aparece, poné play un segundo) y tocá «Actualizar».
          </p>
        )}
        {devicesError && <p className="error m-0">{devicesError}</p>}
      </div>

      <form className="hstack" onSubmit={search} role="search">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar canción, artista o playlist en Spotify"
          aria-label="Buscar en Spotify"
          autoComplete="off"
        />
        <button type="submit" className="w-auto" disabled={loading || !query.trim()}>
          Buscar
        </button>
      </form>
      <div className="songsearch-footer">
        <button
          type="button"
          className="chip"
          disabled={loading}
          onClick={() => token && run("Tus playlists", () => api.spotifyPlaylists(token))}
        >
          Mis playlists
        </button>
      </div>
      {loading && <p className="text-muted m-0">Cargando...</p>}
      {error && <p className="error m-0">{error}</p>}
      {items && !loading && (
        <>
          <p className="text-muted m-0">{listLabel}</p>
          {items.length === 0 ? (
            <p className="text-muted m-0">No encontré nada.</p>
          ) : (
            <ul className="songsearch-results">
              {items.map((item) => (
                <li key={item.uri}>
                  <button
                    type="button"
                    className={`songsearch-item${selection?.item.uri === item.uri ? " is-selected" : ""}`}
                    aria-pressed={selection?.item.uri === item.uri}
                    onClick={() => pick(item)}
                  >
                    {item.image ? (
                      <img src={item.image} alt="" loading="lazy" className="spotify-cover" />
                    ) : (
                      <span className="songsearch-noimg spotify-cover" aria-hidden="true">
                        {item.kind === "track" ? "🎵" : "📃"}
                      </span>
                    )}
                    <span className="songsearch-text">
                      <span className="songsearch-title">{item.title}</span>
                      <span className="text-muted">
                        {item.kind === "track" ? "Canción" : "Playlist"} · {item.subtitle}
                        {item.durationMs ? ` · ${formatMs(item.durationMs)}` : ""}
                        {item.trackCount != null ? ` · ${item.trackCount} canciones` : ""}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
