# Architecture

Omni is a local desktop application. Plugin requests stay on the user's device and pass through the frontend, the Tauri/Rust core, and a Python child process.

```mermaid
flowchart LR
    User[User] --> UI[Vanilla HTML CSS JS\nsrc/ and src/default/]
    UI -->|Tauri invoke / events| Core[Rust and Tauri\nsrc-tauri/src/]
    Core --> Manager[PluginManager]
    Manager -->|spawn python + stdin/stdout| Plugin[Python plugin process]
    Plugin --> SDK[OmniBridge\nshared/omni_sdk/]
    SDK -->|JSON Lines| Manager
    Manager -->|plugin-event| Core
    Core --> UI
    Hub[In-app Plugin Hub] -->|list, import, export, collections| Core
    Remote[Separate Omni Hub service] -. optional plugin discovery .-> User
```

## Frontend and themes

- [`src/index.html`](../src/index.html) loads the application shell and core overlays.
- [`src/main.js`](../src/main.js) owns the Tauri-facing application behavior and exposes an API to themes.
- [`src/default/`](../src/default/) contains the built-in layout, styles, and behavior. User themes can replace the interface package without replacing Rust commands.
- [`src/theme-engine.js`](../src/theme-engine.js) validates, loads, and switches theme packages.

The in-app Plugin Hub is local. It imports plugin folders, exports installed plugins, creates plugin templates, and manages collections. It is separate from the optional hosted Omni Hub registry.

## Rust core and plugin processes

[`src-tauri/src/lib.rs`](../src-tauri/src/lib.rs) registers Tauri commands and forwards plugin events. [`plugin_manager.rs`](../src-tauri/src/plugin_manager.rs) recursively discovers folders containing `manifest.json`, validates plugin identifiers and entrypoints, launches each plugin as a Python process, and communicates over piped stdin/stdout. On Windows it invokes `python`; on macOS and Linux it invokes `python3`. Workers stop after the manifest's idle timeout unless it is set to `0`.

The desktop bundles the `plugins/` and `shared/` trees as Tauri resources. At runtime the Rust core resolves them from the application's resource directory; in development it uses the repository root.

## Plugin protocol

Every protocol message is one JSON object on one line. A request has this shape:

```json
{"id":"uuid","type":"request","method":"greet","params":{"name":"Ada"}}
```

The Python bridge reads requests from stdin and writes `ready`, `response`, `error`, or `log` messages to stdout. Standard output is reserved for protocol traffic. See [Protocol](PROTOCOL.md) for the message reference and lifecycle states.

## Collections

Any directory under `plugins/` that does not contain a `manifest.json` is treated as a collection. Collections can be nested. A directory with a manifest is treated as one plugin and is not scanned for child plugins.

```text
plugins/
├── hello_omni/
│   └── manifest.json
└── utilities/
    └── examples/
        └── clock/
            └── manifest.json
```

The same relative collection paths are used by the sidebar tree and Plugin Hub's import selector.

## Hosted Omni Hub

The optional read-only HTTP/MCP registry is maintained separately in the [Omni-Hub repository](https://github.com/Fall1ar/Omni-Hub). It does not receive local plugin requests and is not needed to run Omni Desktop.
