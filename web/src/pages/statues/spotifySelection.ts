import type { SpotifyItem } from "../../api/client";

// Lo que se eligió para sonar en Spotify: queda guardado para la próxima vez.
export interface SpotifySelection {
  item: SpotifyItem;
  deviceId: string | null;
}

const SELECTION_KEY = "ea_statues_spotify";

export function readSpotifySelection(): SpotifySelection | null {
  try {
    const raw = localStorage.getItem(SELECTION_KEY);
    return raw ? (JSON.parse(raw) as SpotifySelection) : null;
  } catch {
    return null;
  }
}

export function saveSpotifySelection(s: SpotifySelection | null) {
  if (s) localStorage.setItem(SELECTION_KEY, JSON.stringify(s));
  else localStorage.removeItem(SELECTION_KEY);
}
