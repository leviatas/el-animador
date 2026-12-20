import { createContext, useContext } from "react";
import type { User } from "../api/client";

// Contexto y hook de la sesión (el provider vive en AuthContext.tsx, separado
// para que ande el fast refresh de Vite).
export interface AuthContextValue {
  token: string | null;
  user: User | null;
  isAdmin: boolean;
  loginWithGoogle: (credential: string) => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
