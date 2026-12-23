# JSON Lines Protocol

Omni's Tauri/Rust core and each Python plugin communicate through newline-delimited JSON over the child process's standard input and output. This page describes the protocol as it is implemented today; it does not define a separate RPC layer or change plugin behavior.

## Transport and request flow

When the core starts a plugin, it launches `python -u <entrypoint>` in the plugin's folder and captures the process's stdin, stdout, and stderr. The wire format is one UTF-8 JSON object per line, terminated by `\n`:

- Core → plugin: the core writes a request line to the plugin's stdin.
- Plugin → core: the plugin writes `ready`, `response`, `error`, or `log` lines to stdout.
- The Python SDK flushes each line. The Rust reader parses stdout one line at a time.

The frontend calls Tauri's `send_to_plugin` command, which serializes the request, queues it for the plugin's stdin writer, and returns the request ID. The response is asynchronous: the core later emits a `plugin-event` to the frontend, where the ID is used to correlate a response or error with the request.

**Keep stdout for protocol messages.** A plain `print()` writes a line the core will try to parse as JSON; invalid output is surfaced as a warning log. Use `OmniBridge.log(level, text)` for plugin logs. The core also forwards the plugin's stderr as an error-level log event.

## Messages

Every message is a single JSON object on its own line. The examples use the same request ID across one illustrative request/response exchange; the actual core generates a UUID v4 for each request.

### Request — core to plugin

```json
{"id":"bbf6145d-78a2-4fd0-8912-2b1b44f79fbe","type":"request","method":"ping","params":{"name":"Omni"}}
```

The core creates this shape in `IpcRequest::new` and sends it through `PluginManager::send`. `type` is always `request`; `method` names the operation, and `params` is a JSON value (the example uses an object). The Python bridge reads the line, calls `on_request(method, params)`, and sends a response or error. If `params` is omitted, the bridge uses an empty object.

**Implementation:** [`ipc.rs`](../src-tauri/src/ipc.rs), [`plugin_manager.rs`](../src-tauri/src/plugin_manager.rs), [`lib.rs`](../src-tauri/src/lib.rs), [`bridge.py`](../shared/omni_sdk/bridge.py), [`main.js`](../src/main.js).

### `ready` — plugin to core

```json
{"type":"ready"}
```

`OmniBridge.run()` sends this once after configuring UTF-8 stdio and before it starts reading requests. The Rust parser turns it into a ready event; Tauri sets the plugin state to `Ready` and forwards the event to the UI.

**Implementation:** [`bridge.py`](../shared/omni_sdk/bridge.py), [`ipc.rs`](../src-tauri/src/ipc.rs), [`lib.rs`](../src-tauri/src/lib.rs).

### `response` — plugin to core

```json
{"id":"bbf6145d-78a2-4fd0-8912-2b1b44f79fbe","type":"response","result":{"message":"pong"}}
```

The `id` must match the request being handled. `result` is the JSON value returned by the plugin's `on_request`; the SDK serializes it and flushes the line. The core emits a response event containing `id` and `result` so the UI can resolve the matching request.

**Implementation:** [`bridge.py`](../shared/omni_sdk/bridge.py), [`ipc.rs`](../src-tauri/src/ipc.rs), [`plugin_manager.rs`](../src-tauri/src/plugin_manager.rs), [`main.js`](../src/main.js).

### `error` — plugin to core

```json
{"id":"bbf6145d-78a2-4fd0-8912-2b1b44f79fbe","type":"error","code":1000,"message":"ValueError: Unknown method: ping"}
```

The SDK sends an error when `on_request` raises an exception. It uses code `1000` for these exceptions and formats the message as `<ExceptionType>: <message>`; it also sends the traceback as a separate error-level log. The core forwards the request ID, code, and message to the UI. The current code does not define a catalog of error codes.

**Implementation:** [`bridge.py`](../shared/omni_sdk/bridge.py), [`ipc.rs`](../src-tauri/src/ipc.rs), [`plugin_manager.rs`](../src-tauri/src/plugin_manager.rs), [`main.js`](../src/main.js).

### `log` — plugin to core

```json
{"type":"log","level":"info","text":"Plugin initialized"}
```

A plugin sends this with `OmniBridge.log(level, text)`. The core forwards the level and text to the UI as a log event. The message has no request ID and does not complete a request.

**Implementation:** [`bridge.py`](../shared/omni_sdk/bridge.py), [`ipc.rs`](../src-tauri/src/ipc.rs), [`plugin_manager.rs`](../src-tauri/src/plugin_manager.rs), [`main.js`](../src/main.js).

## Plugin lifecycle states

The Rust core exposes these states in the plugin list. They describe process lifecycle, not message types:

| State | Meaning | Where it is set |
|---|---|---|
| `Discovered` | A plugin manifest was found under `plugins/`; its process is not currently running. | `PluginManager::discover` |
| `Spawned` | The Python child process has been created and its IPC pipes are being read and written; the ready handshake may still be pending. | `PluginManager::spawn` |
| `Ready` | The core received `{"type":"ready"}` from the plugin. | The event loop in `lib.rs` |
| `Dead` | The plugin was stopped, or its stdout reader reached EOF after the child ended. This state alone does not say why the process ended. | `PluginManager::kill` or the `state_changed` event handled in `lib.rs` |

`PluginState` is serialized with lowercase names in JSON (`discovered`, `spawned`, `ready`, `dead`), while the Rust enum variants are shown above. After a stopped plugin is discovered again, it can return to `Discovered` before it is started again.

## Source of truth and parser behavior

- [`ipc.rs`](../src-tauri/src/ipc.rs) defines the request, incoming-message fields, and Rust parsing of the four plugin-to-core types.
- [`plugin_manager.rs`](../src-tauri/src/plugin_manager.rs) starts plugin processes, writes newline-terminated requests, reads stdout/stderr, and maps parsed messages to events.
- [`lib.rs`](../src-tauri/src/lib.rs) updates `Ready`/`Dead` state and emits `plugin-event` to the frontend.
- [`bridge.py`](../shared/omni_sdk/bridge.py) implements the Python handshake, request loop, responses, errors, and logs.
- [`main.js`](../src/main.js) sends requests and handles the events in the UI.

The Rust parser tolerates missing optional fields for compatibility: a missing response `result` becomes JSON `null`; an error without a code uses `-1`, and one without a message uses `Unknown error`; a log without a level defaults to `info`. The Omni Python SDK sends the fields shown in the examples. Unknown message types and malformed stdout lines are reported as warning/unknown events rather than being treated as valid protocol messages.
