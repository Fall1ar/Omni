# Omni Plugins

This folder contains local Omni plugins. Each plugin lives in its own folder and must include:

```text
plugin_name/
  manifest.json
  main.py
```

For the role of each type, its current UI and startup behavior, and real examples, see the [plugin types reference](../docs/PLUGIN_TYPES.md).

## Manifest Fields

```json
{
  "name": "plugin_name",
  "display_name": "Plugin Name",
  "version": "0.1.0",
  "description": "What this plugin does",
  "type": "service",
  "entrypoint": "main.py",
  "python": ">=3.10",
  "author": null,
  "homepage": null,
  "license": null,
  "permissions": [],
  "auto_start": false,
  "idle_timeout_sec": 300,
  "ui_schema": null
}
```

Supported fields:

`name`, `display_name`, `version`, `description`, `type`, `entrypoint`, `python`, `author`, `homepage`,
`license`, `permissions`, `auto_start`, `idle_timeout_sec`, and `ui_schema`.

Existing Hub validation and defaults remain in effect for these known fields. `ui_schema` accepts any
JSON value (object, array, string, number, boolean, or `null`) and is preserved by import/API responses.

The Hub also accepts unknown manifest fields for Rust `PluginManifest` serde compatibility. Unknown fields
are preserved in the version's `manifest_raw` value but are not exposed as separate Hub API fields.

Compatibility boundaries: the Hub keeps its current known-field limits and enum/default behavior. In
particular, the Hub defaults `type` to `service` and accepts `service`, `app`, `tool`, or `daemon`;
Rust's `PluginManifest` defaults it to `worker` and accepts any string. Matching that Rust behavior for
known fields is outside this compatibility change. The Hub's existing API representation also remains
unchanged.

Common `type` values:

- `service`: worker plugin with optional generated form UI.
- `app`: plugin intended to integrate with an application UI.
- `tool`: small utility plugin.
- `daemon`: background worker.

The examples below are short excerpts, not complete manifests. See the linked plugin folders for the remaining fields and implementation. The Rust core reads `type` as a string rather than validating a fixed enum; the Hub manifest schema permits the four values listed above. `app` and `service` have specific frontend handling, but the type alone does not provide a functional UI or start a process automatically.

### Service

Choose `service` for a worker that handles requests and can expose a generated form. A manifest with
`ui_schema` describes the generated fields:

```json
{
  "name": "my_service",
  "version": "0.1.0",
  "type": "service",
  "entrypoint": "main.py",
  "ui_schema": {
    "fields": [
      { "name": "url", "type": "text", "label": "URL" }
    ]
  }
}
```

### App

Choose `app` when the plugin integrates with a dedicated application UI. The frontend creates tab
buttons for running `app` plugins, but tab content is wired per plugin name, so a new app type needs
matching frontend support; the type alone does not create a screen. [script_runner](script_runner/)
is a real app with its own terminal UI:

```json
{
  "name": "script_runner",
  "version": "0.1.0",
  "type": "app",
  "entrypoint": "main.py"
}
```

### Tool

Choose `tool` as a label for a small utility. There is currently no `tool` manifest in `plugins/`;
the type only receives the common plugin card and icon, with no dedicated view or invocation flow:

```json
{
  "name": "my_tool",
  "version": "0.1.0",
  "type": "tool",
  "entrypoint": "main.py"
}
```

### Daemon

Choose `daemon` as a label for a background-oriented worker. The label does not make it persistent
or launch it on startup:

```json
{
  "name": "my_daemon",
  "version": "0.1.0",
  "type": "daemon",
  "entrypoint": "main.py",
  "auto_start": false
}
```

## Runtime Data

Keep generated files inside ignored folders such as:

- `downloads/`
- `data/`
- `__pycache__/`
- `.venv/`

## Import and Export

Use Plugin Hub in the Omni UI to import plugin folders, export installed plugins, create collections, or download the plugin template archive.

Before importing, Omni displays the permissions declared in the plugin manifest and asks for
confirmation. Missing or empty permissions are shown as no declared permissions. This review is
informational only; Omni does not enforce the declared permissions. The source folder may change
between preview and copy, so keep it unchanged while importing.
