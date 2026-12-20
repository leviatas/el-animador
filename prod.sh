#!/usr/bin/env bash
# Despliegue en el servidor: actualiza el código, prepara .env y levanta los
# contenedores (con el Cloudflare Tunnel si hay token).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  branch="$(git rev-parse --abbrev-ref HEAD)"
  git pull --ff-only origin "$branch" || echo "No se pudo hacer git pull; sigo con el código actual." >&2
fi

ENV_FILE=".env"
if [[ ! -f "$ENV_FILE" ]]; then
  cp .env.example "$ENV_FILE"
  echo "Creado $ENV_FILE a partir de .env.example."
fi

if ! grep -q '^JWT_SECRET=.\+' "$ENV_FILE" || grep -q '^JWT_SECRET=change-this-to-a-long-random-string$' "$ENV_FILE"; then
  secret="$(openssl rand -hex 32 2>/dev/null || head -c 48 /dev/urandom | base64 | tr -dc 'a-zA-Z0-9' | head -c 64)"
  if grep -q '^JWT_SECRET=' "$ENV_FILE"; then
    sed -i.bak "s|^JWT_SECRET=.*|JWT_SECRET=${secret}|" "$ENV_FILE" && rm -f "${ENV_FILE}.bak"
  else
    echo "JWT_SECRET=${secret}" >> "$ENV_FILE"
  fi
  echo "Generado un JWT_SECRET nuevo en $ENV_FILE."
fi

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

if [[ -n "${CLOUDFLARE_TUNNEL_TOKEN:-}" ]]; then
  export COMPOSE_PROFILES="tunnel"
else
  # Si se sacó el token, se baja el tunnel que pudiera haber quedado corriendo.
  docker compose --profile tunnel rm -sf tunnel >/dev/null 2>&1 || true
fi

docker compose up -d --build
docker compose ps

echo
echo "Web local: http://localhost:${WEB_PORT:-8090}"
[[ -n "${PUBLIC_URL:-}" ]] && echo "Web pública: ${PUBLIC_URL}"
[[ -z "${GOOGLE_CLIENT_ID:-}" ]] && echo "Ojo: GOOGLE_CLIENT_ID vacío, el login con Google no aparece. Para entrar igual como admin:
  docker compose exec server node dist/db/seed.js <usuario> '<contraseña>'"
exit 0
