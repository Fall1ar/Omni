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
| `PORT` | `8000` | Local MCP Host default port; the hosting platform may override it. |
| `MCP_ALLOWED_HOSTS` | Localhost and loopback on `PORT` | Exact comma-separated Host values accepted by `/mcp`; remote deployments must set this explicitly. |
| `MCP_ALLOWED_ORIGINS` | Empty | Optional exact browser Origin allowlist for `/mcp`. A request without an Origin remains valid. |
| `HUB_CORS_ORIGINS` | Empty | Optional exact Origin allowlist for `/api/*` REST routes only. |

Settings are loaded from the process environment, `hub/.env`, and the working-directory
`.env` (the process environment takes precedence). Restart the Hub after changing them.

MCP Host validation is always enabled. Without `MCP_ALLOWED_HOSTS`, only `localhost`,
`127.0.0.1`, and `[::1]`, with or without the configured `PORT`, are accepted. Set exact
hosts for remote access; do not use `*` or wildcard ports. If the MCP client sends an
`Origin`, it must match an entry in `MCP_ALLOWED_ORIGINS`. These checks are transport
protections, **not authentication**. REST CORS is independent and does not grant access
to MCP or authenticate REST requests.

## Run Locally (Python + PostgreSQL)

Ensure PostgreSQL is running and `DATABASE_URL` points to it, then run from the repository root:

```bash
# 1. Install hub with dev dependencies
python -m pip install -e "hub[dev]"

# 2. Apply database migrations
alembic -c hub/alembic.ini upgrade head

# 3. Import plugin metadata into the database
python -m app.importer --plugins-dir plugins

# 4. Start the development server
uvicorn app.main:app --app-dir hub --reload
```

Local directory imports reject symlinked plugin directories and `manifest.json` files.
The selected `--plugins-dir` itself may be a symlink; its resolved target is the trusted
root. Plugin names must be a single safe ASCII path component, excluding Windows device
names (`CON`, `PRN`, `AUX`, `NUL`, `COM1`–`COM9`, and `LPT1`–`LPT9`), and `entrypoint`
must use relative `/`-separated paths without parent components, colons, or backslashes.
For local imports the entrypoint must resolve to an existing regular file inside that
plugin's directory. Manifest-only parsing checks path syntax but cannot verify file
existence.

Manifest reads fail closed unless the platform supports `O_NOFOLLOW`; directory imports
also require `O_DIRECTORY` and descriptor-relative `os.open` (`dir_fd`). Platforms without
these primitives (including standard Windows Python builds) cannot import local plugin
trees until a safe platform-specific open is available.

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

Tools: `search_plugins`, `get_plugin`, `hub_stats`, `list_collections`. For a remote
deployment, configure `MCP_ALLOWED_HOSTS` before enabling `/mcp`; see
[DEPLOY.md](DEPLOY.md#4-mcp-endpoint) for the required migration and reverse-proxy details.

## Deploy

See [DEPLOY.md](DEPLOY.md) for a step-by-step guide: hosted PostgreSQL, a public URL, and
importing the repository plugins into the registry.

## Checks & Tests

```bash
ruff check hub
mypy hub/app
pytest hub/tests -q --cov=hub/app --cov-report=term-missing --cov-fail-under=80
```
