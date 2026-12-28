# Plugin types and manifest reference

Every plugin is a Python process launched by Omni. The manifest `type` is a label that affects how the interface presents a plugin; it does not choose a separate runtime or sandbox.

## Supported type labels

| `type` | Intended use | Current desktop behavior |
| --- | --- | --- |
| `service` | A request/response worker | A running service with `ui_schema` can use Omni's shared command form. Omni currently exposes the first eligible service as the active worker. |
| `app` | A plugin with a dedicated interface | A running app gets a tab. The bundled `script_runner` has a complete tab; other app plugins currently get the core's generic tab. |
| `tool` | A focused utility | Uses the common plugin card and process lifecycle. No separate tool invocation UI is implemented yet. |
| `daemon` | A background-oriented worker | Uses the common plugin card and process lifecycle. It is not automatically started or kept alive by its type. |
| Other strings | A custom classification | Still uses the common process lifecycle and card. |

All types are started and stopped explicitly from Omni. The manifest `auto_start` field is currently metadata and does not start a process on application launch.

## Manifest fields

```json
{
  "name": "hello_omni",
  "display_name": "Hello Omni",
  "version": "0.1.0",
  "description": "Answers a greeting request.",
  "type": "service",
  "entrypoint": "main.py",
  "python": ">=3.10",
  "permissions": [],
  "auto_start": false,
  "idle_timeout_sec": 300,
  "ui_schema": {
    "methods": ["greet"],
    "fields": [
      { "name": "name", "type": "text", "label": "Name", "placeholder": "Ada" }
    ]
  }
}
```

| Field | Required | Meaning |
| --- | --- | --- |
| `name` | Yes | Stable, unique identifier made from letters, numbers, `.`, `-`, or `_`; it must match the installed folder name. |
| `version` | Yes | Plugin's own version string. This is separate from Omni's app version. |
| `entrypoint` | Yes | Existing `.py` file relative to the plugin folder. Absolute paths, parent traversal, and symlinks that resolve outside the folder are rejected. |
| `display_name` | No | Human-readable name; defaults to `name`. |
| `description` | No | Short summary shown by Plugin Hub. |
| `type` | No | Classification shown in the UI; defaults to `service`. |
| `python` | No | Informational interpreter requirement. Omni launches `python` on Windows and `python3` on macOS/Linux; it does not resolve version ranges. |
| `permissions` | No | Declared capabilities shown during import. These are not enforced by an OS sandbox. |
| `auto_start` | No | Reserved metadata. Automatic startup is not implemented. |
| `idle_timeout_sec` | No | Seconds without IPC activity before Omni stops the worker. Defaults to `300`; `0` disables the timeout. |
| `ui_schema` | No | Optional service form definition. See below. |

## Service form schema

`ui_schema.methods` is an array of method names shown in a selector. `ui_schema.fields` is an array of named input definitions. On submit, Omni sends the chosen method and the field values as `params` over the JSON Lines protocol.

Supported field properties are `name`, `label`, `type`, and `placeholder`. The current form builder uses the field `type` as an HTML input type. A schema without `fields` gets a JSON parameters textarea. A schema without `methods` sends the method `execute`.

For a working example, follow [Create your first plugin](PLUGIN_GUIDE.md). For wire messages, see [Protocol](PROTOCOL.md).

## Collections and discovery

Omni scans `plugins/` recursively. A folder without a `manifest.json` is a collection; folders can be nested to any depth:

```text
plugins/
├── hello_omni/manifest.json
└── utilities/
    └── examples/
        └── clock/
            └── manifest.json
```

The plugin folder is the directory containing its manifest. A plugin is not required to have the same folder name as its manifest `name`, but plugin names must be unique.
