# Omni glossary

Plain-language definitions for terms used throughout Omni's code and documentation.

| Term | Definition | Used in |
|---|---|---|
| Plugin | A folder containing a manifest and Python code that Omni can discover, start, and manage. | [`plugins/README.md`](../plugins/README.md) |
| Manifest | The `manifest.json` file that describes a plugin's name, version, type, entrypoint, permissions, and optional UI. | [`plugins/script_runner/manifest.json`](../plugins/script_runner/manifest.json) |
| Entrypoint | The Python file Omni launches to start a plugin, usually `main.py`. | [`plugins/README.md`](../plugins/README.md) |
| Bridge | The SDK class that reads requests from Omni and writes plugin responses back over standard input and output. | [`shared/omni_sdk/bridge.py`](../shared/omni_sdk/bridge.py) |
| IPC | Inter-process communication: the channel the Rust core and a running plugin use to exchange messages. | [`shared/omni_sdk/bridge.py`](../shared/omni_sdk/bridge.py) |
| JSON lines | A stream format where each line is one complete JSON message, allowing Omni and plugins to process messages one at a time. | [`shared/omni_sdk/bridge.py`](../shared/omni_sdk/bridge.py) |
| Request and response | A request asks a plugin to run a method with parameters, and the matching response returns either a result or an error. | [`shared/omni_sdk/bridge.py`](../shared/omni_sdk/bridge.py) |
| Plugin type | A manifest value such as `service`, `app`, `tool`, or `daemon` that describes how a plugin is intended to run and appear. | [`plugins/README.md`](../plugins/README.md) |
| Collection | A named group of plugins used to organize entries in the desktop Plugin Hub or the remote registry. | [`app/models.py`](https://github.com/Fall1ar/Omni-Hub/blob/main/app/models.py) |
| Plugin Hub | The desktop view for importing, exporting, grouping, and creating plugins; the same name is also used for the separate discovery service. | [`README.md`](../README.md) |
| Task Manager | The desktop view that shows running plugin processes and lets a user start, stop, or restart them. | [`src/main.js`](../src/main.js) |
| Theme | A complete interface "mod": markup, styles and behavior that fully replace the application's appearance without changing its functionality. Stored as a JSON package (format `omni-theme`, version 3). See [`docs/THEMES.md`](THEMES.md) and [`src/default/`](../src/default/). |
| Permission | A capability declared by a plugin, such as reading files or downloading from the network. | [`plugins/script_runner/manifest.json`](../plugins/script_runner/manifest.json) |
| UI schema | Optional manifest data that tells Omni which form fields to generate when a service plugin accepts user input. | No checked-in example; the shape is documented in [plugins/README.md](../plugins/README.md#service). |
| Importer | The Hub command that reads local plugin manifests and stores their metadata and versions in the registry. | [`app/importer.py`](https://github.com/Fall1ar/Omni-Hub/blob/main/app/importer.py) |
| Registry | The Hub database of plugins, versions, and collections exposed through the read-only HTTP API. | [`app/models.py`](https://github.com/Fall1ar/Omni-Hub/blob/main/app/models.py) |
