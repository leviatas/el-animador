import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../auth/context";

const APP_VERSION = import.meta.env.VITE_APP_VERSION ?? "0.1.0";

export function Layout() {
  const { user, isAdmin, logout } = useAuth();
  return (
    <div className="shell">
      <header className="topbar">
        <NavLink to="/" className="brand">
          <span aria-hidden="true">🎵</span> El Animador
        </NavLink>
        <nav className="topnav" aria-label="Secciones">
          <NavLink to="/estatuas">Estatuas</NavLink>
          <NavLink to="/cuenta">Mi cuenta</NavLink>
          {isAdmin && <NavLink to="/admin">Admin</NavLink>}
        </nav>
        <div className="topbar-user">
          {user?.avatarUrl ? (
            <img src={user.avatarUrl} alt="" className="avatar" referrerPolicy="no-referrer" />
          ) : (
            <span className="avatar avatar-letter" aria-hidden="true">
              {user?.displayName.slice(0, 1).toUpperCase()}
            </span>
          )}
          <span className="topbar-name">{user?.displayName}</span>
          <button type="button" className="btn-ghost" onClick={logout}>
            Salir
          </button>
        </div>
      </header>
      <main className="page">
        <Outlet />
      </main>
      <footer className="footer text-muted">El Animador · v{APP_VERSION}</footer>
    </div>
  );
}
