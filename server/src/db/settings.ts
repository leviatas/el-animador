import { db } from "./index.js";

// Clave/valor de la configuración global (la carga el admin desde la web).

export function getSetting(key: string): string | null {
  const row = db.prepare("SELECT value FROM app_settings WHERE key = ?").get(key) as { value: string | null } | undefined;
  return row?.value || null;
}

export function setSetting(key: string, value: string | null): void {
  db.prepare(
    `INSERT INTO app_settings (key, value) VALUES (?, ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
  ).run(key, value || null);
}
