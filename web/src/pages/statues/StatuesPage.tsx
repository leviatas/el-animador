import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "../../api/client";
import { useAuth } from "../../auth/context";
import { SpotifyPanel } from "./SpotifyPanel";
import { readSpotifySelection, saveSpotifySelection, type SpotifySelection } from "./spotifySelection";
import { normalizeSettings, randomBetween, type StatuesSettings } from "./statues";

// Juego de las estatuas: suena una canción en el Spotify que esté abierto y
// en momentos al azar se corta; todos se quedan quietos hasta que vuelve
// (sola o con "Seguir").

type Phase = "idle" | "dancing" | "frozen" | "paused";

const SETTINGS_KEY = "ea_statues_settings";

function readSettings(): StatuesSettings {
  try {
    return normalizeSettings(JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}") as Partial<StatuesSettings>);
  } catch {
    return normalizeSettings({});
  }
}

export function StatuesPage() {
  const { token } = useAuth();
  const [spotify, setSpotify] = useState<SpotifySelection | null>(readSpotifySelection);
  const [settings, setSettings] = useState<StatuesSettings>(readSettings);
  const [phase, setPhase] = useState<Phase>("idle");
  const [round, setRound] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const gameRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number | null>(null);
  // Para los timers, que no ven el estado nuevo.
  const phaseRef = useRef<Phase>("idle");
  const settingsRef = useRef(settings);
  const spotifyRef = useRef(spotify);
  const tokenRef = useRef(token);
  // El primer play arranca la canción elegida; los demás la retoman.
  const started = useRef(false);
  // dance y freeze se llaman entre sí desde los timers: freeze va por ref.
  const freezeRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    settingsRef.current = settings;
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    spotifyRef.current = spotify;
    saveSpotifySelection(spotify);
  }, [spotify]);

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  const clearTimer = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };

  const setPhaseBoth = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  // Si Spotify falla (se cerró la app, sin Premium...) el juego se corta.
  const fail = useCallback((err: unknown) => {
    clearTimer();
    setPhaseBoth("idle");
    setRound(0);
    setError(err instanceof ApiError ? err.message : "No se pudo controlar Spotify");
  }, []);

  const musicPlay = useCallback(() => {
    const sel = spotifyRef.current;
    const t = tokenRef.current;
    if (!sel || !t) return;
    const uri = started.current ? undefined : sel.item.uri;
    started.current = true;
    api.spotifyPlay(t, { deviceId: sel.deviceId ?? undefined, uri }).catch((err) => {
      started.current = false;
      fail(err);
    });
  }, [fail]);

  const musicPause = useCallback(() => {
    const sel = spotifyRef.current;
    const t = tokenRef.current;
    if (!sel || !t) return;
    api.spotifyPause(t, sel.deviceId ?? undefined).catch(fail);
  }, [fail]);

  // dance → (tiempo al azar) → freeze → (tiempo al azar o "Seguir") → dance...
  const dance = useCallback(() => {
    clearTimer();
    setError(null);
    setPhaseBoth("dancing");
    musicPlay();
    const s = settingsRef.current;
    timer.current = window.setTimeout(() => freezeRef.current(), randomBetween(s.danceMin, s.danceMax) * 1000);
  }, [musicPlay]);

  const freeze = useCallback(() => {
    clearTimer();
    musicPause();
    setPhaseBoth("frozen");
    setRound((r) => r + 1);
    const s = settingsRef.current;
    if (s.autoResume) timer.current = window.setTimeout(dance, randomBetween(s.freezeMin, s.freezeMax) * 1000);
  }, [dance, musicPause]);

  useEffect(() => {
    freezeRef.current = freeze;
  }, [freeze]);

  const stopGame = useCallback(() => {
    clearTimer();
    if (phaseRef.current === "dancing") musicPause();
    setPhaseBoth("idle");
    setRound(0);
  }, [musicPause]);

  const pauseGame = () => {
    clearTimer();
    if (phaseRef.current === "dancing") musicPause();
    setPhaseBoth("paused");
  };

  // Al salir de la página no queda la música sonando ni timers colgados.
  const stopRef = useRef(stopGame);
  useEffect(() => {
    stopRef.current = stopGame;
  }, [stopGame]);
  useEffect(() => () => stopRef.current(), []);

  function pickSpotify(next: SpotifySelection | null) {
    // Otra canción u otro dispositivo: el próximo play arranca de cero ahí.
    if (next?.item.uri !== spotify?.item.uri || next?.deviceId !== spotify?.deviceId) {
      stopGame();
      started.current = false;
    }
    setError(null);
    setSpotify(next);
  }

  const canPlay = Boolean(spotify && token);
  const songTitle = spotify ? `${spotify.item.title} · ${spotify.item.subtitle}` : null;

  function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void gameRef.current?.requestFullscreen?.();
  }

  // Teclado: espacio = empezar / seguir / estatua ya.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.code !== "Space" || !canPlay) return;
      const el = e.target as HTMLElement | null;
      if (el && ["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(el.tagName)) return;
      e.preventDefault();
      if (phaseRef.current === "dancing") freeze();
      else dance();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canPlay, dance, freeze]);

  const num = (key: keyof StatuesSettings) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setSettings((s) => normalizeSettings({ ...s, [key]: Number(e.target.value) }));

  return (
    <div className="statues">
      <h1>Estatuas</h1>

      <div ref={gameRef} className={`statues-game statues-${phase}`}>
        <div className="statues-stage" aria-live="assertive">
          {phase === "idle" && (
            <>
              <span className="statues-emoji" aria-hidden="true">
                🎵
              </span>
              <span className="statues-big">{canPlay ? "¿Listos?" : "Elegí una canción"}</span>
              {canPlay && songTitle && <span className="statues-sub">{songTitle}</span>}
            </>
          )}
          {phase === "dancing" && (
            <>
              <span className="statues-emoji statues-bounce" aria-hidden="true">
                💃
              </span>
              <span className="statues-big">¡A bailar!</span>
            </>
          )}
          {phase === "frozen" && (
            <>
              <span className="statues-emoji" aria-hidden="true">
                🗿
              </span>
              <span className="statues-big">¡ESTATUAS!</span>
              <span className="statues-sub">
                {settings.autoResume ? "Nadie se mueve…" : "Nadie se mueve hasta que suene de nuevo"}
              </span>
            </>
          )}
          {phase === "paused" && <span className="statues-big">Juego en pausa</span>}
          {round > 0 && phase !== "idle" && <span className="statues-round">Ronda {round}</span>}
        </div>

        <div className="statues-controls">
          {phase === "idle" && (
            <button type="button" className="statues-btn" onClick={dance} disabled={!canPlay}>
              ▶ Empezar
            </button>
          )}
          {phase === "dancing" && (
            <button type="button" className="statues-btn" onClick={freeze}>
              ✋ ¡Estatua ya!
            </button>
          )}
          {(phase === "frozen" || phase === "paused") && (
            <button type="button" className="statues-btn" onClick={dance}>
              ▶ Seguir
            </button>
          )}
          {phase !== "idle" && phase !== "paused" && (
            <button type="button" className="statues-btn statues-btn-secondary" onClick={pauseGame}>
              ⏸ Pausar juego
            </button>
          )}
          {phase !== "idle" && (
            <button type="button" className="statues-btn statues-btn-secondary" onClick={stopGame}>
              ■ Terminar
            </button>
          )}
          <button type="button" className="statues-btn statues-btn-secondary" onClick={toggleFullscreen}>
            ⛶ Pantalla completa
          </button>
        </div>
        {error && <p className="error">{error}</p>}
      </div>

      <section className="card">
        <h2>Canción</h2>
        <SpotifyPanel selection={spotify} onSelect={pickSpotify} />
      </section>

      <section className="card">
        <h2>Tiempos</h2>
        <p className="text-muted">
          Cada vez se elige un tiempo al azar dentro del rango, así nadie adivina cuándo se corta. Tecla espacio: empezar,
          seguir o cortar ya.
        </p>
        <div className="statues-ranges">
          <label>
            Música entre
            <input type="number" min={2} max={300} value={settings.danceMin} onChange={num("danceMin")} />y
            <input type="number" min={2} max={300} value={settings.danceMax} onChange={num("danceMax")} />
            segundos
          </label>
          <label>
            <input
              type="checkbox"
              checked={settings.autoResume}
              onChange={(e) => setSettings((s) => ({ ...s, autoResume: e.target.checked }))}
            />
            Que la música vuelva sola
          </label>
          {settings.autoResume && (
            <label>
              Quietos entre
              <input type="number" min={1} max={120} value={settings.freezeMin} onChange={num("freezeMin")} />y
              <input type="number" min={1} max={120} value={settings.freezeMax} onChange={num("freezeMax")} />
              segundos
            </label>
          )}
        </div>
      </section>
    </div>
  );
}
