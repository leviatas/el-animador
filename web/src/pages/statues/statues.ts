// Lógica pura del juego de las estatuas (sin React ni Spotify), para poder
// testearla.

/** Entero al azar entre min y max (incluidos); acepta los extremos al revés. */
export function randomBetween(min: number, max: number, random: () => number = Math.random): number {
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  return lo + Math.floor(random() * (hi - lo + 1));
}

export interface StatuesSettings {
  /** Segundos de música antes de cada pausa (al azar entre min y max). */
  danceMin: number;
  danceMax: number;
  /** Si es false, la música vuelve recién cuando se toca "Seguir". */
  autoResume: boolean;
  /** Segundos quietos antes de que la música vuelva sola. */
  freezeMin: number;
  freezeMax: number;
}

export const DEFAULT_SETTINGS: StatuesSettings = {
  danceMin: 8,
  danceMax: 25,
  autoResume: true,
  freezeMin: 4,
  freezeMax: 8,
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number.isFinite(n) ? n : lo)));

/** Corrige valores fuera de rango (ej. lo que quedó guardado de antes). */
export function normalizeSettings(s: Partial<StatuesSettings>): StatuesSettings {
  const d = { ...DEFAULT_SETTINGS, ...s };
  return {
    danceMin: clamp(d.danceMin, 2, 300),
    danceMax: clamp(d.danceMax, 2, 300),
    autoResume: Boolean(d.autoResume),
    freezeMin: clamp(d.freezeMin, 1, 120),
    freezeMax: clamp(d.freezeMax, 1, 120),
  };
}
