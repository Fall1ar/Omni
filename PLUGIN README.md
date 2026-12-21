# Omni Plugins

This folder contains local Omni plugins. Each plugin lives in its own folder and must include:

```text
plugin_name/
  manifest.json
  main.py
```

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
- `app`: plugin with its own full UI tab.
- `tool`: small utility plugin.
- `daemon`: background worker.

## Runtime Data

Keep generated files inside ignored folders such as:

- `downloads/`
- `data/`
- `__pycache__/`
- `.venv/`

## Import and Export

Use Plugin Hub in the Omni UI to import plugin folders, export installed plugins, create collections, or download the plugin template archive.
