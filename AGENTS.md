# Reglas para agentes de IA

## Autoría de los commits

Todo va **a nombre del dueño del repo**. Antes de commitear (cada sesión
remota arranca con un clon nuevo):

```bash
git config --local user.name "Eduardo Peluffo"
git config --local user.email "leviatas@gmail.com"
git config --local commit.gpgsign false
```

Nada de trailers `Co-Authored-By: Claude` ni `Claude-Session:` en los commits,
ni el pie "Generated with Claude Code" en las descripciones de PR.

## Versionado

Cada cambio al código **debe** actualizar `"version"` en `web/package.json`
(semver). El Dockerfile de la web lo inyecta como `VITE_APP_VERSION` y se ve
en el pie de la app.

| Tipo de cambio | Bump |
|---|---|
| Bug fix, ajuste menor | PATCH |
| Feature nueva, mejora visible | MINOR |
| Rompe compatibilidad (API, schema, auth) | MAJOR |

Después de bumpear, decile al usuario a qué versión quedó.

## Despliegue local

Después de cada cambio: `docker compose up -d --build` (web en
`http://localhost:8090`).
