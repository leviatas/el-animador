import jwt from "jsonwebtoken";
import { config } from "../config.js";

export interface AuthTokenPayload {
  userId: number;
  role: "user" | "admin";
}

export function signToken(payload: AuthTokenPayload): string {
  return jwt.sign(payload, config.jwtSecret, { expiresIn: config.jwtExpiresIn } as jwt.SignOptions);
}

export function verifyToken(token: string): AuthTokenPayload {
  const decoded = jwt.verify(token, config.jwtSecret) as Partial<AuthTokenPayload> & { purpose?: string };
  // Los `state` de OAuth también son JWT firmados con el mismo secreto: no
  // sirven como sesión.
  if (decoded.purpose || typeof decoded.userId !== "number") throw new Error("Not a session token");
  return { userId: decoded.userId, role: decoded.role === "admin" ? "admin" : "user" };
}
