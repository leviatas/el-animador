import type { NextFunction, Request, Response } from "express";
import { verifyToken, type AuthTokenPayload } from "../auth/jwt.js";
import { findUser } from "../auth/users.js";

declare module "express-serve-static-core" {
  interface Request {
    user?: AuthTokenPayload;
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7) : undefined;
  if (!token) {
    res.status(401).json({ error: "Falta iniciar sesión" });
    return;
  }
  try {
    req.user = verifyToken(token);
    next();
  } catch {
    res.status(401).json({ error: "La sesión venció" });
  }
}

/** Sólo el admin. Se mira la base (no el token) por si le cambió el rol. */
export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const user = req.user ? findUser(req.user.userId) : undefined;
  if (!user || user.role !== "admin" || user.status !== "active") {
    res.status(403).json({ error: "Sólo el admin puede hacer esto" });
    return;
  }
  next();
}
