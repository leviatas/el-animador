import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api/client";

export function RegisterPage() {
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password !== password2) {
      setError("Las contraseñas no coinciden");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.register({ username: username.trim(), password, displayName: displayName.trim() });
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo crear la cuenta");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-hero" aria-hidden="true">
          {done ? "⏳" : "✨"}
        </div>
        {done ? (
          <>
            <h1>¡Listo!</h1>
            <p>
              Tu cuenta <b>{username}</b> quedó pendiente. Cuando el admin la apruebe vas a poder entrar con tu usuario y
              contraseña.
            </p>
            <Link to="/login" className="btn btn-link">
              Volver al inicio
            </Link>
          </>
        ) : (
          <>
            <h1>Crear cuenta</h1>
            <p className="text-muted">
              Las cuentas con usuario y contraseña las aprueba el admin. Si tenés Google, es más rápido{" "}
              <Link to="/login">entrar con Google</Link>.
            </p>
            <form className="form" onSubmit={submit}>
              <label>
                Tu nombre
                <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={80} required />
              </label>
              <label>
                Usuario
                <input
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  pattern="[A-Za-z0-9._\-]{3,32}"
                  title="De 3 a 32 caracteres: letras, números, punto, guion o guion bajo"
                  required
                />
              </label>
              <label>
                Contraseña (mínimo 8)
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
              </label>
              <label>
                Repetí la contraseña
                <input
                  type="password"
                  value={password2}
                  onChange={(e) => setPassword2(e.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
              </label>
              <button type="submit" className="btn" disabled={busy}>
                {busy ? "Creando..." : "Pedir cuenta"}
              </button>
            </form>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <p className="text-muted">
              ¿Ya tenés cuenta? <Link to="/login">Entrá</Link>.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
