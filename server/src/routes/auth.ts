import { Router, type Response } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { GoogleAuthError, verifyGoogleCredential } from "../auth/google.js";
import { signToken } from "../auth/jwt.js";
import { consumeRefreshToken, issueRefreshToken, revokeRefreshToken } from "../auth/refreshTokens.js";
import {
  AccountError,
  USERNAME_RE,
  blockedReason,
  checkPassword,
  findByUsername,
  findUser,
  registerPasswordUser,
  toPublicUser,
  touchLogin,
  upsertGoogleUser,
  type UserRow,
} from "../auth/users.js";
import { logError, logInfo } from "../logger.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { requireAuth } from "../middleware/requireAuth.js";

const router = Router();

const authLimit = rateLimit({ windowMs: 15 * 60_000, max: 30 });

function issueSession(user: UserRow) {
  touchLogin(user.id);
  return {
    token: signToken({ userId: user.id, role: user.role }),
    refreshToken: issueRefreshToken(user.id),
    user: toPublicUser(findUser(user.id)!),
  };
}

function fail(res: Response, err: unknown) {
  if (err instanceof AccountError) {
    res.status(err.status).json({ error: err.message, code: err.code });
    return;
  }
  if (err instanceof GoogleAuthError) {
    res.status(401).json({ error: err.message });
    return;
  }
  console.error("[auth]", err);
  res.status(500).json({ error: "No se pudo iniciar sesión" });
}

// Lo que la pantalla de login necesita saber antes de entrar.
router.get("/config", (_req, res) => {
  res.json({ googleClientId: config.google.clientId || null });
});

const googleSchema = z.object({ credential: z.string().min(10).max(5000) });

router.post("/google", authLimit, async (req, res) => {
  const parsed = googleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Falta la credencial de Google" });
    return;
  }
  try {
    const profile = await verifyGoogleCredential(parsed.data.credential);
    const user = upsertGoogleUser(profile);
    const blocked = blockedReason(user);
    if (blocked) throw blocked;
    logInfo("login_google", `${user.email} (id ${user.id})`);
    res.json(issueSession(user));
  } catch (err) {
    fail(res, err);
  }
});

const loginSchema = z.object({
  username: z.string().trim().min(1, "Escribí tu usuario").max(64),
  password: z.string().min(1, "Escribí tu contraseña").max(200),
});

router.post("/login", authLimit, (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Datos inválidos" });
    return;
  }
  const user = findByUsername(parsed.data.username);
  if (!user || !checkPassword(user, parsed.data.password)) {
    logError("login_failed", parsed.data.username);
    res.status(401).json({ error: "Usuario o contraseña incorrectos" });
    return;
  }
  const blocked = blockedReason(user);
  if (blocked) {
    fail(res, blocked);
    return;
  }
  logInfo("login", `${user.username} (id ${user.id})`);
  res.json(issueSession(user));
});

const registerSchema = z.object({
  username: z
    .string()
    .trim()
    .regex(USERNAME_RE, "El usuario va de 3 a 32 caracteres: letras, números, punto, guion o guion bajo"),
  password: z.string().min(8, "La contraseña tiene que tener al menos 8 caracteres").max(200),
  displayName: z.string().trim().min(1, "Decinos tu nombre").max(80),
});

const registerLimit = rateLimit({ windowMs: 60 * 60_000, max: 10 });

router.post("/register", registerLimit, (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Datos inválidos" });
    return;
  }
  try {
    const user = registerPasswordUser(parsed.data);
    logInfo("register", `${user.username} (id ${user.id}) queda pendiente de aprobación`);
    res.status(201).json({ status: user.status });
  } catch (err) {
    fail(res, err);
  }
});

const refreshSchema = z.object({ refreshToken: z.string().min(1) });

router.post("/refresh", (req, res) => {
  const parsed = refreshSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Falta el refresh token" });
    return;
  }
  const result = consumeRefreshToken(parsed.data.refreshToken);
  const user = result ? findUser(result.userId) : undefined;
  if (!user || blockedReason(user)) {
    res.status(401).json({ error: "La sesión venció" });
    return;
  }
  res.json(issueSession(user));
});

router.post("/logout", (req, res) => {
  const refreshToken = (req.body as { refreshToken?: unknown } | undefined)?.refreshToken;
  if (typeof refreshToken === "string" && refreshToken) revokeRefreshToken(refreshToken);
  res.json({ ok: true });
});

router.get("/me", requireAuth, (req, res) => {
  const user = findUser(req.user!.userId);
  if (!user || blockedReason(user)) {
    res.status(401).json({ error: "La sesión venció" });
    return;
  }
  res.json({ user: toPublicUser(user) });
});

export default router;
