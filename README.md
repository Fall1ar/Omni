[![CI](https://github.com/Fall1ar/Omni/actions/workflows/ci.yml/badge.svg)](https://github.com/Fall1ar/Omni/actions/workflows/ci.yml)

[English](README.md) | [Русский](README.ru.md)

# Omni

Omni is a local desktop plugin manager built with Tauri v2, Rust, vanilla HTML/CSS/JS, and Python worker plugins.

The core app discovers plugins from `plugins/`, starts them as child Python processes, talks to them through JSON-lines over stdin/stdout, and shows their state in the UI.

## What is inside

- Plugin Hub: import, export, collections, marketplace-style installed plugin view, and plugin template export.
- Task Manager: process table with status, PID, type, uptime, path, search, sorting, start, end task, and restart.
- Themes: switch between Classic, Workbench, and Studio interface layouts; selection persists between launches, and complete themes can be imported/exported as validated JSON. Each layout has its own HTML, CSS, and JavaScript under `src/themes/`; shared plugin operations stay in the application core.
- Script Runner plugin: runs one selected `.py` file and keeps recent files for reuse.
- Python SDK: `shared/omni_sdk/bridge.py` gives plugins a small request/response bridge.
- [JSON Lines protocol](docs/PROTOCOL.md) - message shapes, plugin lifecycle states, and where the IPC is implemented.

## Requirements

- Windows or Linux for the desktop build (see platform status below)
- Node.js 18+
- Rust stable
- Python 3.10+ available as `python` in PATH

### Platform status

- **Windows:** the desktop core is the primary target. CI is configured to run
  `cargo check --all-targets` and the Rust tests on Windows. Plugin processes use the
  Windows-only `CREATE_NO_WINDOW` flag.
- **Linux:** CI is configured to check and test the Rust core with the Tauri Linux system dependencies.
  The Linux desktop runtime and plugin process integration are **not yet confirmed by runtime
  testing**, so this does not claim a fully working Linux release.
- **macOS and mobile targets:** not validated by this project CI.

On Linux, install the Tauri prerequisites before building:

```bash
sudo apt-get install build-essential curl wget file libssl-dev libxdo-dev \
  libayatana-appindicator3-dev librsvg2-dev libwebkit2gtk-4.1-dev
```

## Install

```powershell
npm install
```

## Run

```powershell
npm run dev
```

Direct Tauri command:

```powershell
npm run tauri -- dev
```

## Check

From the project root:

```powershell
npm run check
```

Or directly:

```powershell
cargo check --manifest-path src-tauri\Cargo.toml
```

For the same all-targets Rust check used by CI, run from the project root:

```bash
cargo check --manifest-path src-tauri/Cargo.toml --all-targets
```

Do not run plain `cargo check` from the root folder, because `Cargo.toml` is inside `src-tauri/`.

## Build

```powershell
npm run build
```

## Project Structure

```text
Omni/
  src/                    Frontend entry point and shared application core
    themes/               Independent Classic, Workbench, and Studio layouts
  src-tauri/              Rust/Tauri core
  plugins/                Local plugins
  shared/omni_sdk/        Python SDK for plugins
```

For the local desktop request path and the separation from the remote HTTP/MCP service, see [Architecture](docs/ARCHITECTURE.md).

## Omni Hub (service)

Omni Hub — separate read-only HTTP registry for discovering Omni plugins and their versions.
It complements the desktop application and does not change its local plugin manager.
The service uses FastAPI, SQLAlchemy 2.0, Alembic, and PostgreSQL; local development can use SQLite.
It lives in the separate repository [Fall1ar/Omni-Hub](https://github.com/Fall1ar/Omni-Hub), which
has the setup, run and deployment instructions (clone it there and run
`pip install -e ".[dev]"`, `alembic upgrade head`, `uvicorn app.main:app --reload`).

The Hub is deployed on [Fly.io](https://fly.io) and its URL is published in the
[Omni-Hub README](https://github.com/Fall1ar/Omni-Hub) once the first deploy finishes; the same
domain serves the REST API (`/api/*`) and the MCP endpoint (`/mcp`). The database is PostgreSQL
(Neon free tier); SQLite with a volume is supported for single-host deployments.

The Docker image applies migrations on boot, listens on `$PORT` and works with any hosted PostgreSQL.
See the [Omni Hub DEPLOY.md](https://github.com/Fall1ar/Omni-Hub/blob/main/DEPLOY.md) for the
Fly.io (recommended), Neon, Render, Hugging Face Spaces and Railway steps.

The Hub speaks the Model Context Protocol over streamable HTTP at `/mcp`, so any MCP client can search
the registry and read plugin cards:

```bash
claude mcp add --transport http omni-hub https://<omni-hub-fly-domain>/mcp
```


Each plugin is a folder with a `manifest.json` and Python entrypoint:

```text
plugins/my_plugin/
  manifest.json
  main.py
```

Minimal manifest:

```json
{
  "name": "my_plugin",
  "display_name": "My Plugin",
  "version": "0.1.0",
  "description": "Short plugin description",
  "type": "service",
  "entrypoint": "main.py"
}
```

Minimal Python plugin:

```python
from omni_sdk import OmniBridge


class Plugin(OmniBridge):
    def on_request(self, method, params):
        if method == "ping":
            return {"message": "pong"}
        raise ValueError(f"Unknown method: {method}")


if __name__ == "__main__":
    Plugin().run()
```

For a complete walkthrough with a runnable form-based example and test request, see [Create your first Omni plugin](docs/PLUGIN_GUIDE.md).

## Desktop plugin version API

The Tauri `plugin_version` command returns the `version` from a plugin's `manifest.json` by its exact
manifest name. Discover plugins first with `list_plugins`; an unknown name resolves to `null` rather
than an error:

```javascript
await invoke("list_plugins");
const version = await invoke("plugin_version", { name: "my_plugin" });
// version is a string such as "0.1.0", or null when no discovered plugin has that name.
```

## Runtime Notes

- Generated folders such as `node_modules/`, `src-tauri/target/`, `__pycache__/`, plugin `downloads/`, and plugin `data/` are ignored by git.
- Plugin code should stay inside plugins. The Rust core starts, stops, tracks, imports, exports, and routes messages.
- Plugin Hub can create a plugin template archive in the Downloads folder.

## Contributing

Omni is open to first-time contributors. The repository keeps a list of small, real tasks that anyone
can pick up - including people who have never opened a pull request before.

- [Project roadmap](docs/ROADMAP.md) - milestone scope, completion criteria, and what may come next.
- [Tasks for new contributors](docs/JUNIOR_TASKS.md) - 23 tasks, from a glossary to a new API endpoint.
- [Contributing guide](CONTRIBUTING.md) - the whole flow: local setup, branch, pull request, review.
- [Project glossary](docs/GLOSSARY.md) - plain-language definitions of the terms used across Omni.
- [Plugin types](docs/PLUGIN_TYPES.md) - the four manifest types, current UI and startup behavior, and real examples.
- [Start here issue](https://github.com/Fall1ar/Omni/issues/2) - if you do not know which task to take.

The labels do the sorting: `good first issue`, `junior`, `difficulty: easy|medium|hard` and `area: docs|hub|core|frontend`.

Issues, comments and pull request descriptions can be written in Russian, Kazakh or English - the
answer comes in the same language.

Some guides (the plugin guide, the protocol reference, the architecture diagram) are being written
right now by new contributors - they are in the task list too.
