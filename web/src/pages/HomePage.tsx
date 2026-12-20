import { Link } from "react-router-dom";
import { useAuth } from "../auth/context";

// Las animaciones disponibles. Las que vienen se suman acá.
const GAMES = [
  {
    to: "/estatuas",
    emoji: "🗿",
    title: "Estatuas",
    text: "Suena la música y en cualquier momento se corta: ¡todos quietos!",
  },
];

export function HomePage() {
  const { user } = useAuth();
  return (
    <>
      <h1>¡Hola, {user?.displayName.split(" ")[0]}!</h1>
      <p className="text-muted mb-16">Elegí una animación. El celu anima, los chicos juegan.</p>
      <div className="game-grid">
        {GAMES.map((g) => (
          <Link key={g.to} to={g.to} className="game-card">
            <span className="game-emoji" aria-hidden="true">
              {g.emoji}
            </span>
            <span className="game-title">{g.title}</span>
            <span className="text-muted">{g.text}</span>
          </Link>
        ))}
        <div className="game-card is-soon" aria-disabled="true">
          <span className="game-emoji" aria-hidden="true">
            🎲
          </span>
          <span className="game-title">Próximamente</span>
          <span className="text-muted">Órdenes, sonidos y desafíos para jugar con el cuerpo.</span>
        </div>
      </div>
    </>
  );
}
