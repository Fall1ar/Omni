# Create your first Omni plugin

This walkthrough creates a small Python service plugin, imports it into Omni, starts it, and sends a request through the generated form.

Omni runs each plugin as a separate Python process. The [`OmniBridge` SDK](../shared/omni_sdk/bridge.py) handles JSON Lines on standard input and output so your plugin can focus on its request handler.

## Requirements

- Omni running on Windows, macOS, or Linux
- Python 3.10 or newer available as `python` on Windows or `python3` on macOS/Linux

Confirm Python is available:

```bash
python3 --version
```

On Windows, use `python --version` instead.

## 1. Create a plugin folder

Create a folder named `hello_omni` with these two files:

```text
hello_omni/
├── manifest.json
└── main.py
```

You can place the source folder anywhere. When importing it, Omni copies it into its managed `plugins/` directory. You can also create a collection in Plugin Hub and choose that collection during import.

## 2. Add `manifest.json`

```json
{
  "name": "hello_omni",
  "display_name": "Hello Omni",
  "version": "0.1.0",
  "description": "Greets a name sent from Omni.",
  "type": "service",
  "entrypoint": "main.py",
  "python": ">=3.10",
  "permissions": [],
  "auto_start": false,
  "idle_timeout_sec": 300,
  "ui_schema": {
    "methods": ["greet"],
    "fields": [
      {
        "name": "name",
        "type": "text",
        "label": "Name",
        "placeholder": "Ada"
      }
    ]
  }
}
```

The `ui_schema` asks Omni to show a method selector and a name field while this service is running. The complete manifest reference is in [Plugin types](PLUGIN_TYPES.md).

## 3. Add `main.py`

```python
from omni_sdk import OmniBridge


class HelloOmni(OmniBridge):
    def on_request(self, method, params):
        if method == "greet":
            name = params.get("name", "World")
            return {"message": f"Hello, {name}!"}
        raise ValueError(f"Unknown method: {method}")


if __name__ == "__main__":
    HelloOmni().run()
```

Do not use `print()` for debugging: stdout carries the JSON Lines protocol. Use `self.log("info", "message")` to send a log event to Omni.

## 4. Import and start it

1. Open **Plugin Hub**.
2. Enter the full path to the `hello_omni` source folder. The selected folder must contain `manifest.json` directly.
3. Choose a collection or keep **Root collection**, then select **Import**.
4. Start **Hello Omni** from the sidebar and wait for its status to become ready.

The import is a copy. Editing the original folder later does not update the managed copy; import the updated plugin again after stopping the running process.

## 5. Send a request

With **Hello Omni** running, the shared service form appears in Omni. Select `greet`, enter `Ada`, and send the request. The system log should show a response like:

```json
{"message":"Hello, Ada!"}
```

The request travels over the JSON Lines protocol described in [Protocol](PROTOCOL.md).

## Troubleshooting

- **The plugin is missing:** make sure the selected source folder contains `manifest.json` directly and the plugin `name` is unique.
- **The manifest is rejected:** use a safe single-segment `name` that matches the installed folder, and an existing relative `.py` `entrypoint` inside the plugin folder.
- **The process does not start:** check `python --version` on Windows or `python3 --version` on macOS/Linux. Omni does not install Python for plugins.
- **`No module named omni_sdk`:** start the plugin through Omni so the core can set `PYTHONPATH` to the bundled SDK directory.
- **The request fails:** check that `ui_schema.methods` contains `greet` and that the plugin handles the same method name.
- **Your edits do not appear:** import copies the folder. Import the updated source again after stopping the plugin.

## Before sharing a plugin

- Confirm the manifest is valid JSON and `entrypoint` exists.
- Keep stdout reserved for protocol messages; send diagnostics through the SDK logger or stderr.
- List requested capabilities accurately. Omni displays declared permissions but does not enforce them.
- Test the plugin on each operating system you claim to support.
