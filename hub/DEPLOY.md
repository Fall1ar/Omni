# Deploying Omni Hub

Omni Hub is a read-only HTTP registry for Omni plugins. This guide takes it from
`localhost:8000` to a public HTTPS address with a real database, and turns `/mcp`
into an MCP endpoint that any AI client can connect to.

## What you need

- **A PostgreSQL database.** [Neon](https://neon.tech) has a free tier, no card, and gives
  you a pooled connection string in about two minutes.
- **A host that builds a Dockerfile and gives you a public domain.** [Render](https://render.com)
  works on a free tier without a credit card; Hugging Face Spaces, Railway, Fly.io and
  Cloud Run work as well. (Koyeb is no longer the recommendation: Mistral AI bought the
  company in February 2026, so the platform is being folded into Mistral Compute.)

## 1. Database (Neon)

1. Sign up at <https://console.neon.tech> and create a project named `omni-hub`
   (free plan, region near your users).
2. Copy the **pooled** connection string and append `?sslmode=require`:

   ```
   postgresql+psycopg://USER:PASSWORD@HOST/omni_hub?sslmode=require
   ```

   The driver name matters: the app uses `psycopg` (v3), not `psycopg2`.

## 2. Deploy the image

The image runs `alembic upgrade head` before starting uvicorn, so the schema is created
on the first boot. No separate migration job is needed.

### Render

1. Sign up at <https://render.com> — no credit card needed for the free tier.
2. **New → Web Service** → connect the public repository `Fall1ar/Omni` → branch `main`.
3. Runtime: **Docker**. Dockerfile path: `./Dockerfile`, context: `./`.
4. Health check path: `/health`. Instance type: **Free** (512 MB).
5. Environment: `DATABASE_URL` = the Neon string from step 1.
6. **Deploy.** You get `https://<service>.onrender.com`.

The free instance sleeps after 15 minutes without traffic and wakes in about a minute,
so the first MCP request after a pause is slow. For an always-on instance use a paid
plan.

Same thing through the API (what the deployment script does):

```bash
curl -s -X POST https://api.render.com/v1/services \
  -H "Authorization: Bearer $RENDER_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "type": "web_service",
    "name": "omni-hub",
    "ownerId": "<workspace id>",
    "repo": "https://github.com/Fall1ar/Omni",
    "branch": "main",
    "autoDeployTrigger": "commit",
    "envVars": [{"key": "DATABASE_URL", "value": "postgresql+psycopg://..."}],
    "serviceDetails": {
      "plan": "free",
      "region": "oregon",
      "healthCheckPath": "/health",
      "runtime": "docker",
      "envSpecificDetails": {"dockerfilePath": "./Dockerfile", "dockerContext": "./"}
    }
  }'
```

Check it: `curl https://<domain>/health` → `{"status":"ok"}`, and `/docs` opens the API reference.

### Hugging Face Spaces

1. Create a Space: <https://huggingface.co/new-space> → SDK **Docker**, hardware CPU basic (free).
2. Point it at `Fall1ar/Omni`.
3. Spaces expects YAML front matter at the top of the repository `README.md`:

   ```yaml
   ---
   title: Omni Hub
   emoji: 🧭
   colorFrom: indigo
   colorTo: gray
   sdk: docker
   app_port: 8000
   pinned: false
   ---
   ```

4. Add `DATABASE_URL` as a Space **secret**, not a variable.
5. The root `Dockerfile` is the one Spaces builds; `hub/Dockerfile` is the same image with
   the `hub` folder as the build context.

### Railway, Fly.io, Render

Same image, same environment variable. Point the build at `hub/Dockerfile`
(or the root `Dockerfile`), set `DATABASE_URL`, expose port `8000`.

## 3. Fill the registry

The registry starts empty. Import the plugins from this repository:

```bash
python -m app.importer --plugins-dir plugins
```

Run it locally against the same database (put `DATABASE_URL` in `hub/.env` first), or as a
one-off job on the host.

## 4. MCP endpoint

The Hub speaks MCP over streamable HTTP on the same domain, at `/mcp`:

```bash
claude mcp add --transport http omni-hub https://<domain>/mcp
```

| Tool | What it does |
|---|---|
| `search_plugins` | Search the registry by name or description, filter by type |
| `get_plugin` | Full plugin card: author, license, permissions, versions, entrypoints |
| `hub_stats` | Plugin, version and collection counters |
| `list_collections` | Curated plugin bundles |

### Required security migration

MCP Host validation is now enabled by default. With no configuration, `/mcp` accepts only
`localhost`, `127.0.0.1`, and `[::1]`, with or without the configured `PORT`. A remote
deployment must set `MCP_ALLOWED_HOSTS` to the exact Host values the application receives,
for example:

```text
MCP_ALLOWED_HOSTS=omni-hub.example.com
```

If the reverse proxy forwards a port in the `Host` header, include that exact value too,
such as `omni-hub.example.com:8443`. A bare hostname does not match a Host value with a
port. Do not configure `*`, wildcard ports, or broad hostname patterns. Do not rely on
`X-Forwarded-Host` for this check: the MCP transport validates the actual `Host` header.
Configure the proxy to overwrite/forward a known canonical Host and allow only that exact
host in the application. For direct Uvicorn use, `PORT` determines the default local
host-and-port entries; if Uvicorn is launched on another port without changing `PORT`,
set the exact `MCP_ALLOWED_HOSTS` values yourself.

Browser-based MCP clients that send an `Origin` header also need an exact optional
allowlist, for example `MCP_ALLOWED_ORIGINS=https://client.example`. Include the scheme
and any non-default port, with no path or trailing slash. Empty means no cross-origin
browser Origins are accepted; MCP clients that omit Origin continue to work. This Origin
check is separate from Host validation and neither check authenticates a caller.

`HUB_CORS_ORIGINS` is a separate optional, exact comma-separated list for browser access
to `/api/*` REST routes only. It does not configure MCP Origins, and MCP allowlisting does
not enable REST CORS. CORS is not authentication; no credentials are enabled or reflected.

### Deployment checklist

1. Before deploying this version remotely, set `MCP_ALLOWED_HOSTS` to the exact canonical
   Host values including any port received by the app. Older deployments that omitted it
   will intentionally stop accepting remote `/mcp` requests.
2. If browser MCP clients send Origin, set only their exact origins in
   `MCP_ALLOWED_ORIGINS`; leave it empty for non-browser clients that omit Origin.
3. If browser REST clients need cross-origin access, set their exact origins separately in
   `HUB_CORS_ORIGINS`; verify no wildcard values are present.
4. Configure the reverse proxy to preserve/overwrite `Host` predictably, do not trust a
   client-provided forwarded-host header, and verify both accepted and rejected requests
   after deployment.

## 5. Landing page

`site/index.html` is a single-file landing page for the project. It reads the live registry,
so set the Hub address at the top of the file:

```js
const HUB_URL = "https://omni-hub.example.com";
```

Publish it as a static site (GitHub Pages, Cloudflare Pages, or the same host).
