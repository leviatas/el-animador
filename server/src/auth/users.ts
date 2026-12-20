import bcrypt from "bcryptjs";
import { config } from "../config.js";
import { db } from "../db/index.js";
import type { GoogleProfile } from "./google.js";

export type UserStatus = "pending" | "active" | "rejected" | "disabled";
export type UserRole = "user" | "admin";

export interface UserRow {
  id: number;
  email: string | null;
  username: string | null;
  password_hash: string | null;
  google_sub: string | null;
  display_name: string;
  avatar_url: string | null;
  role: UserRole;
  status: UserStatus;
  created_at: string;
  approved_at: string | null;
  last_login_at: string | null;
}

/** Lo que ve la web de un usuario (nunca el hash ni el sub de Google). */
export interface PublicUser {
  id: number;
  displayName: string;
  email: string | null;
  username: string | null;
  avatarUrl: string | null;
  role: UserRole;
  status: UserStatus;
  provider: "google" | "password";
  createdAt: string;
  approvedAt: string | null;
  lastLoginAt: string | null;
}

export function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    displayName: row.display_name,
    email: row.email,
    username: row.username,
    avatarUrl: row.avatar_url,
    role: row.role,
    status: row.status,
    provider: row.google_sub ? "google" : "password",
    createdAt: row.created_at,
    approvedAt: row.approved_at,
    lastLoginAt: row.last_login_at,
  };
}

export function findUser(id: number): UserRow | undefined {
  return db.prepare("SELECT * FROM users WHERE id = ?").get(id) as UserRow | undefined;
}

export function findByUsername(username: string): UserRow | undefined {
  return db.prepare("SELECT * FROM users WHERE username = ?").get(username) as UserRow | undefined;
}

export function isAdminEmail(email: string | null | undefined): boolean {
  return Boolean(email) && email!.toLowerCase() === config.adminEmail;
}

export function touchLogin(id: number): void {
  db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(id);
}

export class AccountError extends Error {
  constructor(
    message: string,
    public status = 400,
    public code?: string,
  ) {
    super(message);
  }
}

/** Por qué una cuenta no puede entrar (o null si puede). */
export function blockedReason(user: UserRow): AccountError | null {
  if (user.status === "pending") {
    return new AccountError("Tu cuenta todavía no fue aprobada. Te avisamos cuando el admin la habilite.", 403, "pending");
  }
  if (user.status === "rejected") return new AccountError("El admin no aprobó esta cuenta.", 403, "rejected");
  if (user.status === "disabled") return new AccountError("Esta cuenta está deshabilitada.", 403, "disabled");
  return null;
}

/**
 * Entrada con Google: busca por el `sub` de Google; si no, por mail (así se
 * vincula a una cuenta que ya existía) y si no, crea una activa. Las cuentas
 * de Google no necesitan aprobación. El mail del admin queda como admin.
 */
export function upsertGoogleUser(profile: GoogleProfile): UserRow {
  const bySub = db.prepare("SELECT * FROM users WHERE google_sub = ?").get(profile.sub) as UserRow | undefined;
  const existing = bySub ?? (db.prepare("SELECT * FROM users WHERE email = ?").get(profile.email) as UserRow | undefined);
  const role: UserRole = isAdminEmail(profile.email) ? "admin" : (existing?.role ?? "user");

  if (existing) {
    db.prepare(
      `UPDATE users SET google_sub = ?, email = ?, avatar_url = ?, role = ?,
         display_name = CASE WHEN google_sub IS NULL AND username IS NOT NULL THEN display_name ELSE ? END
       WHERE id = ?`,
    ).run(profile.sub, profile.email, profile.picture, role, profile.name, existing.id);
    // Una cuenta pendiente que después entra con Google (mismo mail
    // verificado) queda aprobada: Google ya confirmó quién es.
    if (existing.status === "pending") {
      db.prepare("UPDATE users SET status = 'active', approved_at = datetime('now') WHERE id = ?").run(existing.id);
    }
    return findUser(existing.id)!;
  }

  const result = db
    .prepare(
      `INSERT INTO users (email, google_sub, display_name, avatar_url, role, status, approved_at)
       VALUES (?, ?, ?, ?, ?, 'active', datetime('now'))`,
    )
    .run(profile.email, profile.sub, profile.name, profile.picture, role);
  return findUser(Number(result.lastInsertRowid))!;
}

export const USERNAME_RE = /^[a-z0-9._-]{3,32}$/i;

/** Alta con usuario y contraseña: queda pendiente hasta que el admin la apruebe. */
export function registerPasswordUser(input: { username: string; password: string; displayName: string }): UserRow {
  if (findByUsername(input.username)) throw new AccountError("Ese usuario ya existe: elegí otro.", 409);
  const result = db
    .prepare(
      `INSERT INTO users (username, password_hash, display_name, role, status)
       VALUES (?, ?, ?, 'user', 'pending')`,
    )
    .run(input.username, bcrypt.hashSync(input.password, 10), input.displayName);
  return findUser(Number(result.lastInsertRowid))!;
}

export function checkPassword(user: UserRow, password: string): boolean {
  return Boolean(user.password_hash) && bcrypt.compareSync(password, user.password_hash!);
}

/** Crea o resetea una cuenta admin con usuario y contraseña (seed). */
export function upsertAdminPasswordUser(username: string, password: string): UserRow {
  const hash = bcrypt.hashSync(password, 10);
  const existing = findByUsername(username);
  if (existing) {
    db.prepare("UPDATE users SET password_hash = ?, role = 'admin', status = 'active' WHERE id = ?").run(hash, existing.id);
    return findUser(existing.id)!;
  }
  const email = username.includes("@") ? username.toLowerCase() : null;
  const result = db
    .prepare(
      `INSERT INTO users (username, email, password_hash, display_name, role, status, approved_at)
       VALUES (?, ?, ?, ?, 'admin', 'active', datetime('now'))`,
    )
    .run(username, email, hash, username.split("@")[0]);
  return findUser(Number(result.lastInsertRowid))!;
}

export function listUsers(): PublicUser[] {
  const rows = db
    .prepare(
      `SELECT * FROM users
       ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, created_at DESC`,
    )
    .all() as UserRow[];
  return rows.map(toPublicUser);
}

export function setStatus(id: number, status: UserStatus): UserRow | undefined {
  db.prepare(
    `UPDATE users SET status = ?,
       approved_at = CASE WHEN ? = 'active' THEN COALESCE(approved_at, datetime('now')) ELSE approved_at END
     WHERE id = ?`,
  ).run(status, status, id);
  return findUser(id);
}

export function deleteUser(id: number): void {
  db.prepare("DELETE FROM users WHERE id = ?").run(id);
}
