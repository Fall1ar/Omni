# Architecture

Omni is a local desktop application. The local plugin request path stays between the frontend, the Tauri/Rust core, and PluginManager-spawned Python child processes.

```mermaid
flowchart TB
    subgraph LocalDesktop["Local desktop IPC"]
        UI["Frontend UI\nsrc/main.js"]
        Commands["Tauri/Rust commands\nsrc-tauri/src/lib.rs"]
        Manager["PluginManager\nsrc-tauri/src/plugin_manager.rs"]
        Child["Python plugin child process"]
        SDK["OmniBridge SDK\nshared/omni_sdk/bridge.py"]

        UI -->|"invoke send_to_plugin(name, method, params)"| Commands
        Commands -->|"send_to_plugin"| Manager
        Manager -->|"spawn python entrypoint\nwith piped stdin/stdout"| Child
        Manager -->|"JSON Lines request\n{id, type, method, params}\nthrough stdin"| Child
        Child -->|"OmniBridge reads request"| SDK
        SDK -->|"on_request(method, params)"| Child
        Child -->|"JSON Lines response/error\nthrough stdout"| Manager
        Manager -->|"parse stdout and emit\nplugin-event"| Commands
        Commands -->|"plugin-event payload"| UI
    end

    subgraph RemoteHub["Separate remote/hosted service"]
        App["HTTP REST app\nOmni-Hub repo"]
        MCP["MCP server\nOmni-Hub repo"]
        App -->|"mounts streamable HTTP /mcp"| MCP
    end

    Panel["In-app Plugin Hub panel\nsrc/main.js"]
    Panel -.->|"local management Tauri commands"| Commands
```

## Local desktop components

### Frontend UI

[src/](../src/) contains the vanilla HTML, CSS, and JavaScript frontend. [src/main.js](../src/main.js) invokes Tauri commands, displays plugin state, and listens for `plugin-event` responses from the Rust core.

The in-app Plugin Hub panel is implemented in [src/main.js](../src/main.js). It manages locally installed plugins and uses Tauri commands for listing, importing, exporting, and creating local plugin collections; it is not the remote Hub service.

### Tauri/Rust core commands

[src-tauri/src/](../src-tauri/src/) exposes commands such as `send_to_plugin`, `start_plugin`, and `stop_plugin`. [src-tauri/src/lib.rs](../src-tauri/src/lib.rs) connects these commands to the managed `PluginManager` and emits plugin events back to the UI.

### PluginManager and child processes

[src-tauri/src/](../src-tauri/src/) contains the PluginManager implementation; see [plugin_manager.rs](../src-tauri/src/plugin_manager.rs). It discovers plugin manifests, spawns `python -u` child processes, pipes their stdin/stdout, creates request IDs, and forwards parsed `response` or `error` events with their IDs to the frontend. In [src/main.js](../src/main.js), the Script Runner correlates those IDs with its pending requests.

### Python plugin and SDK

[plugins/](../plugins/) contains local Python plugin entrypoints, while [shared/omni_sdk/](../shared/omni_sdk/) provides the shared Python SDK. [shared/omni_sdk/bridge.py](../shared/omni_sdk/bridge.py) reads one UTF-8 JSON object per stdin line and writes `ready`, `response`, `error`, and `log` objects as JSON Lines to stdout.

## JSON Lines request/response

The Rust core sends a request to the child over stdin:

```json
{"id":"uuid","type":"request","method":"method-name","params":{}}
```

The child returns one JSON object per stdout line. Rust's reader parses `response`, `error`, `log`, `ready`, and unknown message types, then converts them into a Tauri `plugin-event` delivered to the frontend.

## HTTP/MCP Hub service

The separate FastAPI registry lives in the [Omni-Hub repository](https://github.com/Fall1ar/Omni-Hub) — in its [main.py](https://github.com/Fall1ar/Omni-Hub/blob/main/app/main.py) and [mcp_server.py](https://github.com/Fall1ar/Omni-Hub/blob/main/app/mcp_server.py), with REST and streamable HTTP MCP endpoints backed by its database.

It is disconnected from the local frontend -> Tauri -> PluginManager -> Python child IPC path. The local desktop does not send plugin requests to this service, and the remote Hub does not manage local child processes.
