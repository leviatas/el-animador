import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";

/** Lee y limpia de la URL el resultado de la vuelta de Spotify. */
export function useSpotifyReturnNotice() {
  const [params, setParams] = useSearchParams();
  const [notice] = useState(() => ({
    connected: params.get("spotify") === "connected",
    error: params.get("spotify_error"),
  }));
  useEffect(() => {
    if (!params.has("spotify") && !params.has("spotify_error")) return;
    const next = new URLSearchParams(params);
    next.delete("spotify");
    next.delete("spotify_error");
    setParams(next, { replace: true });
  }, [params, setParams]);

  if (notice.error) return <p className="error">{notice.error}</p>;
  if (notice.connected) return <p className="notice-ok">¡Listo, Spotify quedó conectado!</p>;
  return null;
}
