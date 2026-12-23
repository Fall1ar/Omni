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
  "entrypoint": "main.py"
}
```

`entrypoint` may use a nested relative path (for example, `src/main.py`), but it must resolve to a file
inside the plugin folder. Plugin `name` and collection names used during import are single ASCII
identifiers containing letters, digits, `_`, or `-`.

The runtime drains stdout and stderr before reporting that a plugin has exited. This drain is bounded:
idle inherited pipe descriptors are closed after a short timeout, and pending event backpressure is
given at most 30 seconds. If the bound is reached, remaining output may be discarded and a warning is
emitted. Plugins should close inherited output descriptors in child processes.

Non-terminal plugin events use a bounded, best-effort UI queue. Events are logged and dropped if that
queue is full or closed. Terminal `state_changed` delivery and process cleanup use a separate
per-plugin coalesced lifecycle slot, so terminal state is emitted after any already-queued events
without waiting for UI queue capacity.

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
