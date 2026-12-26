# Plugin types

A manifest's `type` is a classification, not a separate execution engine. The current desktop starts plugins through the same process manager. Only `service` and `app` have type-specific UI flows; other labels and icons do not select a different process lifecycle.

## At a glance

| Type | What it is / when to use it | UI in Omni today | Starts automatically? | Example plugin |
|---|---|---|---|---|
| `service` | A request/response worker. Use it for an operation that Omni or another caller can invoke; `ui_schema` can describe a simple input form. | A **running** service with `ui_schema` can populate Omni's shared form panel. If more than one matches, the frontend currently shows the first one. A service does not get its own app tab. | No. Start it from the plugin card. | There is no checked-in `service` example right now; the shape is documented in [plugins/README.md](../plugins/README.md#service). |
| `app` | A plugin intended to work with a dedicated application screen. Use it when the plugin needs a richer interactive view than the shared service form. | Every running `app` gets a tab button, but the frontend currently creates tab content only for `script_runner`. A new `app` needs matching frontend support; the type alone does not create a screen. | No. Start it from the plugin card. | [`script_runner`](../plugins/script_runner/manifest.json) is a real app with its own terminal UI. |
| `tool` | Intended as a small, focused utility action. Use it for an on-demand operation when the surrounding plugin/runtime support is in place. | No `tool`-specific view or invocation flow is implemented; it receives the common plugin card and type icon only. | No. Start it from the plugin card; the type does not schedule or invoke it. | **No checked-in plugin currently has type `tool`.** Use the illustrative manifest in [plugins/README.md](../plugins/README.md#tool). |
| `daemon` | A background-oriented worker. Use it for work intended to run without a dedicated application screen. The label does not make it persistent or launch it on startup. | No `daemon`-specific view is implemented; it appears in the common plugin list and can write to the shared log. | No. Start it from the plugin card. | **No checked-in plugin currently has type `daemon`.** Use the illustrative manifest in [plugins/README.md](../plugins/README.md#daemon). |

## What the current code means

- **Auto-start is not implemented in the desktop lifecycle.** `auto_start` is a manifest field and the Hub stores it, but the Rust process manager does not use it to launch plugins. The desktop discovers plugins separately and starts a process only when `start_plugin` is called from the UI. Treat the field as metadata for now, not as a startup guarantee. See the [Rust manifest and process manager](../src-tauri/src/plugin_manager.rs#L19) and [Tauri commands](../src-tauri/src/lib.rs#L16).
- **The UI behaviors are narrower than the type names suggest.** The [shared service form](../src/main.js#L477) filters for running `service` plugins with `ui_schema` and selects the first match. [App tabs](../src/main.js#L879) are created for running `app` plugins, while [tab content](../src/main.js#L977) is implemented by plugin name for `script_runner`.
For examples of the manifest shape and type-specific caveats, see [Omni Plugins](../plugins/README.md).
