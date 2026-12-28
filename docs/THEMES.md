# Themes (interface mods)

In Omni a **theme is a full interface "mod"**: it replaces the entire appearance of the application — markup, styles and behavior — while the functionality (plugins, IPC, log, hub) stays the same. Anyone can create their own theme however they like, export it and import it.

## Where themes live

- **Standard theme**: `src/default/` — ships with the application. Files: `manifest.json`, `layout.html`, `theme.css`, `theme.js`.
- **Imported themes**: the `themes/` folder next to `plugins/` on disk (in development — the project root). Each theme is its own directory `themes/<id>/` with `manifest.json` and the files declared in it. Managed by the Rust commands `list_themes`, `read_theme_files`, `import_theme`, `delete_theme`.

## Package format (`omni-theme`, version 3)

A single JSON document used for both export and import:

```json
{
  "format": "omni-theme",
  "version": 3,
  "theme": {
    "id": "my-theme",
    "name": "My Theme",
    "description": "…",
    "author": "…",
    "files": {
      "markup": "layout.html",
      "styles": "theme.css",
      "behavior": "theme.js"
    }
  },
  "files": {
    "layout.html": "<div class=\"app\">…</div>",
    "theme.css": ".app { … }",
    "theme.js": "export default function register(api) { … }"
  }
}
```

- `id`: 1–64 chars, lowercase letters/digits/`-`/`_`, cannot be `default`.
- `name`: 1–40 chars.
- Each role (`markup`, `styles`, `behavior`) must map to a file present in `files`.
- File names: up to 64 chars, alphanumeric + `.`/`-`/`_`.
- File size: up to 256 KB each, up to 32 themes total.

## The three files

- **`layout.html`** — markup of the entire interface. Core expects the element ids it binds to: `#plugin-list`, `#log-output`, `#btn-refresh`, `#btn-plugin-hub`, `#btn-theme-settings`, `#btn-task-manager`, `#btn-clear-log`, `#tabs-nav`, `#ui-plugin-tabs`, `#send-panel`, `#schema-form`, `#schema-fields`, `#btn-schema-submit`, `.task-manager`. A theme may omit some, but then the corresponding feature won't render.
- **`theme.css`** — independent styles. May override CSS variables on `:root` and any core class. Core chrome (toasts, plugin hub, settings panel) is styled by `src/styles.css` and can be restyled by the theme.
- **`theme.js`** — an ES module whose **default export is `register(api)`**. It must return an `unregister()` function (or `void`). It receives the core API described below.

## Theme API (`api`)

- `api.version` — `3`.
- `api.dom` — `{ root, escapeHtml, escapeAttr, formatPluginName, getPluginIcon, formatUptimeCompact }`.
- `api.plugins` — `{ all, running, byName, start, stop, restart, refresh, uptime }`.
- `api.collections` — `{ list, create(name) }`. Collection names can include nested relative paths, such as `tools/examples`.
- `api.worker` — `{ current, send(plugin, method, params) }`.
- `api.tabs` — `{ current, switch(id), createContent(plugin) }`.
- `api.hub` — `{ open }`.
- `api.settings` — `{ open, close }`.
- `api.toast` — `{ success, error, warning, info }`.
- `api.on(event, handler)` / `api.off(event, handler)` — events: `"plugins"`, `"log"`, `"worker"`, `"tab"`, and `"collection:create-request"`.

## Import / export / create

- **Import**: pick a JSON file in the settings panel → it is validated on the client and written to `themes/<id>/` via `import_theme`.
- **Export**: downloads the active theme as a single `.json` package (default theme included).
- **Create template**: downloads a starter package (`my-theme-<timestamp>.json`) with working markup/css/js that you can edit and re-import.
- **Delete**: removes the theme directory; if it was active, falls back to the standard theme.

## Security note

Importing a theme executes its JavaScript in the application. Import only trusted files. The standard theme and templates are safe; review any third-party theme before importing.
PYEOF
