import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, setAuthCallbacks, type Session } from "../api/client";
import { AuthContext, type AuthContextValue } from "./context";

const STORAGE_KEY = "ea_auth";

function loadStored(): Session | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<Session> | null;
    return parsed?.token && parsed.refreshToken && parsed.user ? (parsed as Session) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(loadStored);
  // El refresh token va en un ref para leer siempre el actual en los callbacks.
  const refreshTokenRef = useRef<string | null>(session?.refreshToken ?? null);

  const applySession = useCallback((next: Session) => {
    refreshTokenRef.current = next.refreshToken;
    setSession(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }, []);

  const clearSession = useCallback(() => {
    refreshTokenRef.current = null;
    setSession(null);
    localStorage.removeItem(STORAGE_KEY);
  }, []);

  useEffect(() => {
    setAuthCallbacks({
      refresh: async () => {
        const refreshToken = refreshTokenRef.current;
        if (!refreshToken) return null;
        try {
          const next = await api.refresh(refreshToken);
          applySession(next);
          return next.token;
        } catch {
          return null;
        }
      },
      onUnauthorized: clearSession,
    });
    return () => setAuthCallbacks({ refresh: null, onUnauthorized: null });
  }, [applySession, clearSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      token: session?.token ?? null,
      user: session?.user ?? null,
      isAdmin: session?.user.role === "admin",
      loginWithGoogle: async (credential) => applySession(await api.loginGoogle(credential)),
      login: async (username, password) => applySession(await api.login(username, password)),
      logout: () => {
        const refreshToken = refreshTokenRef.current;
        if (refreshToken) api.logout(refreshToken).catch(() => undefined);
        window.google?.accounts.id.disableAutoSelect();
        clearSession();
      },
    }),
    [session, applySession, clearSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
