import { OAuth2Client } from "google-auth-library";
import { config } from "../config.js";

// Login con Google (Google Identity Services): la web recibe un ID token
// firmado por Google y el servidor lo verifica contra el Client ID.

export interface GoogleProfile {
  sub: string;
  email: string;
  name: string;
  picture: string | null;
}

export class GoogleAuthError extends Error {}

const client = new OAuth2Client();

export async function verifyGoogleCredential(credential: string): Promise<GoogleProfile> {
  if (!config.google.clientId) throw new GoogleAuthError("El login con Google no está configurado");
  let payload;
  try {
    const ticket = await client.verifyIdToken({ idToken: credential, audience: config.google.clientId });
    payload = ticket.getPayload();
  } catch {
    throw new GoogleAuthError("Google no validó el inicio de sesión. Probá de nuevo.");
  }
  if (!payload?.sub || !payload.email) throw new GoogleAuthError("Google no devolvió el mail de la cuenta");
  if (!payload.email_verified) throw new GoogleAuthError("El mail de esa cuenta de Google no está verificado");
  return {
    sub: payload.sub,
    email: payload.email.toLowerCase(),
    name: payload.name || payload.email.split("@")[0],
    picture: payload.picture ?? null,
  };
}
