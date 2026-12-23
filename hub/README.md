# Omni Hub

FastAPI + PostgreSQL backend for Omni.

## Environment Variables

Copy `hub/.env.example` to `hub/.env` and adjust as needed:

```bash
cp hub/.env.example hub/.env
```

| Variable | Default in `hub/.env.example` | Description |
| :--- | :--- | :--- |
| `DATABASE_URL` | `postgresql+psycopg://omni:change-me@localhost:5432/omni_hub` | SQLAlchemy / Alembic PostgreSQL connection string used by the API, migrations, and importer. |
| `POSTGRES_USER` | `omni` | PostgreSQL user created by `docker-compose.yml`. |
| `POSTGRES_PASSWORD` | `change-me` | PostgreSQL password created by `docker-compose.yml`. |
| `POSTGRES_DB` | `omni_hub` | PostgreSQL database name created by `docker-compose.yml`. |

## Run Locally (Python + PostgreSQL)

Ensure PostgreSQL is running and `DATABASE_URL` points to it, then run from the repository root:

```bash
# 1. Install hub with dev dependencies
python -m pip install -e "hub[dev]"

# 2. Apply database migrations
alembic -c hub/alembic.ini upgrade head

# 3. Import plugin metadata into the database
python -m app.importer --plugins-dir plugins

# Or import metadata for one plugin from a direct HTTP(S) manifest URL
python -m app.importer --manifest-url https://example.org/plugins/example/manifest.json

# 4. Start the development server
uvicorn app.main:app --app-dir hub --reload
```

`--plugins-dir` keeps its existing behavior. `--manifest-url` accepts one UTF-8 JSON manifest over HTTP(S),
uses a 10-second request timeout, and limits the response to 1 MiB. Redirects are rejected; use the final
manifest URL. URL import stores metadata only: it does not download or extract plugin ZIP packages, and it
does not write the response to disk.

Verify the server is up:

```bash
curl -fsS http://localhost:8000/health
```

## Run with Docker Compose

Alternatively, start both PostgreSQL and the API container from `hub/`:

```bash
cd hub
docker compose up --build
```

This runs `alembic upgrade head` and starts `uvicorn app.main:app` on port `8000`.

## MCP endpoint

The Hub also speaks the Model Context Protocol over streamable HTTP on `/mcp`, so AI clients
can query the registry directly:

```bash
claude mcp add --transport http omni-hub https://<domain>/mcp
```

Tools: `search_plugins`, `get_plugin`, `hub_stats`, `list_collections`. Set
`MCP_ALLOWED_HOSTS` (comma separated) to restrict which Host headers are served.

The REST endpoint `GET /api/plugins/{name}/download` returns a metadata-only ZIP containing only
`manifest.json`. If several versions are stored, it selects the `PluginVersion` row with the greatest
`id` (the last version inserted into the database). This is not necessarily the greatest semver, the most
recently updated record, or the latest upstream release. The Hub stores manifests and metadata, not plugin
source files, so this archive is not a complete executable plugin package.

## Deploy

See [DEPLOY.md](DEPLOY.md) for a step-by-step guide: hosted PostgreSQL, a public URL, and
importing the repository plugins into the registry.

## Checks & Tests

```bash
ruff check hub
mypy hub/app
pytest hub/tests -q --cov=hub/app --cov-report=term-missing --cov-fail-under=80
```
