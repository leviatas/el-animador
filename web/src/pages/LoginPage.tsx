import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { useAuth } from "../auth/context";
import { loadGoogleIdentity } from "../auth/google";

const errorText = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

export function LoginPage() {
  const { user, login, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "/";
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [googleState, setGoogleState] = useState<"loading" | "ready" | "off">("loading");
  const googleButton = useRef<HTMLDivElement>(null);
  // El callback de Google se registra una vez: va por ref para ver lo último.
  const onGoogle = useRef<(credential: string) => void>(() => undefined);

  useEffect(() => {
    onGoogle.current = (credential: string) => {
      setBusy(true);
      setError(null);
      loginWithGoogle(credential)
        .then(() => navigate(from, { replace: true }))
        .catch((err) => setError(errorText(err, "No se pudo entrar con Google")))
        .finally(() => setBusy(false));
    };
  }, [loginWithGoogle, navigate, from]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { googleClientId } = await api.authConfig();
        if (!googleClientId) {
          if (!cancelled) setGoogleState("off");
          return;
        }
        const gis = await loadGoogleIdentity();
        if (cancelled || !googleButton.current) return;
        gis.initialize({ client_id: googleClientId, callback: (r) => onGoogle.current(r.credential) });
        gis.renderButton(googleButton.current, {
          theme: "filled_blue",
          size: "large",
          text: "continue_with",
          shape: "pill",
          width: 280,
          locale: "es",
        });
        setGoogleState("ready");
      } catch {
        if (!cancelled) setGoogleState("off");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (user) return <Navigate to={from} replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(username.trim(), password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(errorText(err, "No se pudo entrar"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-hero" aria-hidden="true">
          🎵🗿💃
        </div>
        <h1>El Animador</h1>
        <p className="text-muted">Juegos para chicos donde el celu es el animador, no el protagonista.</p>

        <div className="google-slot" hidden={googleState === "off"}>
          <div ref={googleButton} />
          {googleState === "loading" && <p className="text-muted">Cargando Google…</p>}
        </div>
        {googleState === "ready" && <div className="divider">o con usuario y contraseña</div>}

        <form className="form" onSubmit={submit}>
          <label>
            Usuario
            <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
          </label>
          <label>
            Contraseña
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </label>
          <button type="submit" className="btn" disabled={busy}>
            {busy ? "Entrando..." : "Entrar"}
          </button>
        </form>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <p className="text-muted">
          ¿No tenés cuenta? Entrá con Google o <Link to="/registro">creá una con usuario y contraseña</Link> (la
          aprueba el admin).
        </p>
      </div>
    </div>
  );
}
