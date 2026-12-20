import crypto from "node:crypto";
import { config } from "../config.js";
import { db } from "../db/index.js";

// El refresh token es un valor opaco aleatorio. En la base sólo queda su hash
// SHA-256, así una filtración de la DB no expone tokens usables.
function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

interface RefreshRow {
  id: number;
  user_id: number;
  expires_at: string;
  revoked_at: string | null;
}

export function issueRefreshToken(userId: number): string {
  const token = crypto.randomBytes(48).toString("hex");
  const expiresAt = new Date(Date.now() + config.refreshExpiresInDays * 86_400_000).toISOString();
  db.prepare("INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)").run(
    userId,
    hashToken(token),
    expiresAt,
  );
  return token;
}

/** Valida y rota: si sirve, lo revoca y devuelve el userId. */
export function consumeRefreshToken(token: string): { userId: number } | null {
  const row = db.prepare("SELECT * FROM refresh_tokens WHERE token_hash = ?").get(hashToken(token)) as
    | RefreshRow
    | undefined;
  if (!row || row.revoked_at) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) return null;
  db.prepare("UPDATE refresh_tokens SET revoked_at = datetime('now') WHERE id = ?").run(row.id);
  return { userId: row.user_id };
}

export function revokeRefreshToken(token: string): void {
  db.prepare("UPDATE refresh_tokens SET revoked_at = datetime('now') WHERE token_hash = ? AND revoked_at IS NULL").run(
    hashToken(token),
  );
}

/** Cierra todas las sesiones de un usuario (ej. al deshabilitarlo). */
export function revokeAllRefreshTokens(userId: number): void {
  db.prepare("UPDATE refresh_tokens SET revoked_at = datetime('now') WHERE user_id = ? AND revoked_at IS NULL").run(userId);
}

export function cleanupRefreshTokens(): void {
  db.prepare("DELETE FROM refresh_tokens WHERE expires_at < datetime('now') OR revoked_at IS NOT NULL").run();
}
