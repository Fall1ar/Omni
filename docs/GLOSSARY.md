# Glossary

| Term | Meaning in Omni |
| --- | --- |
| **Plugin** | A folder with a manifest and Python entrypoint that Omni can discover and run. |
| **Manifest** | `manifest.json`, which names a plugin and describes its entrypoint, version, type, and optional UI schema. |
| **Entrypoint** | The Python file launched by the process manager, commonly `main.py`. |
| **Plugin type** | A manifest label such as `service`, `app`, `tool`, or `daemon`. It describes intent; all plugins use the same process manager. |
| **Collection** | A directory grouping plugin folders. Nested directories become nested collections in the sidebar. |
| **Plugin Hub** | The local in-app panel for importing, exporting, and organizing plugins. It is separate from the hosted Omni Hub registry. |
| **Omni Hub** | The optional hosted registry in the separate [Omni-Hub repository](https://github.com/Fall1ar/Omni-Hub). |
| **Worker** | A running plugin process that can accept requests. |
| **IPC** | Inter-process communication between the Rust core and a plugin process. |
| **JSON Lines** | A stream where every line contains one complete JSON message. Omni uses it over plugin stdin and stdout. |
| **OmniBridge** | The Python SDK class that reads requests and writes responses, errors, readiness, and logs. |
| **UI schema** | Optional service manifest data used to build a method selector and form fields in Omni. |
| **Theme** | A complete interface package containing markup, CSS, and JavaScript. User themes use the `omni-theme` v3 JSON format. |
| **Task Manager** | The desktop view for plugin status, process information, uptime, and start/stop/restart actions. |

## Read next

- [Plugin types and manifest fields](PLUGIN_TYPES.md)
- [Create your first plugin](PLUGIN_GUIDE.md)
- [JSON Lines protocol](PROTOCOL.md)
- [Themes](THEMES.md)
- [Architecture](ARCHITECTURE.md)
