# Create your first Omni plugin

This walkthrough builds a small Python plugin that answers a greeting request from Omni. You will create two files, import the folder, start the plugin, and check its response in Omni's log.

Omni runs each plugin as a separate Python process. [`OmniBridge`](../shared/omni_sdk/bridge.py) handles the JSON Lines messages between your `on_request` method and the desktop app, so the example does not need its own IPC code.

## Before you start

You need Omni running on Windows and Python 3.10 or newer available in `PATH` as the command `python`. The desktop core starts plugins by running `python`; setting a `python` version in the manifest does not choose or install an interpreter. Check the command in PowerShell:

```powershell
python --version
```

If you run Omni from this repository, follow the project setup once from the repository root:

```powershell
npm install
npm run dev
```

If you already have the desktop app, open it normally instead. The full project requirements and setup notes are in the [README](../README.md#requirements).

## 1. Create the plugin folder

Create a folder named `hello_omni`. Put `manifest.json` and `main.py` directly inside it:

```text
hello_omni/
  manifest.json
  main.py
```

You can create this folder anywhere you can find again, such as Documents. The folder name and the manifest's `name` below match on purpose.

## 2. Add `manifest.json`

Save this complete JSON as `hello_omni/manifest.json`:

```json
{
  "name": "hello_omni",
  "display_name": "Hello Omni",
  "version": "0.1.0",
  "description": "Greets a name from Omni's service form.",
  "type": "service",
  "entrypoint": "main.py",
  "python": ">=3.10",
  "permissions": [],
  "auto_start": false,
  "idle_timeout_sec": 300,
  "ui_schema": {
    "method": "greet",
    "fields": [
      {
        "name": "name",
        "type": "text",
        "label": "Name",
        "placeholder": "Ada"
      }
    ],
    "submit_button": "Send greeting"
  }
}
```

The `ui_schema` makes a simple form for this `service` plugin. When you submit it, Omni calls the method named in `method` and sends the field values as `params`.

## 3. Add `main.py`

Save this complete Python file as `hello_omni/main.py`:

```python
from omni_sdk import OmniBridge


class HelloOmni(OmniBridge):
    def on_request(self, method: str, params: dict):
        if method == "greet":
            name = params.get("name", "World")
            return {"message": f"Hello, {name}!"}

        raise ValueError(f"Unknown method: {method}")


if __name__ == "__main__":
    HelloOmni().run()
```

`OmniBridge` sends the startup-ready message and turns the returned dictionary into the response Omni displays. Raising an error for an unsupported method produces an error event instead of silently pretending the request succeeded.

Do not use `print()` for debugging: the plugin's standard output is reserved for the JSON Lines protocol. Use `self.log("info", "message")` to write a message to Omni's log.

## 4. Import the folder into Omni

1. Open **Plugin Hub** in Omni.
2. In the field labelled **Path to a plugin folder containing `manifest.json`**, enter the full path to the `hello_omni` folder—the folder that directly contains the two files.
3. Leave the collection set to **Root collection**, then click **Import**.
4. In the plugin list or **Task Manager**, find **Hello Omni** and click **Start**. Wait until its state is `ready`.

Import copies the folder into Omni's managed plugin directory; it does not keep a live link to the original. After importing, edits to the original folder will not change the installed copy. To update the plugin, edit the installed folder shown in Task Manager's **Location** column, then stop and start the plugin again.

## 5. Send a test request

Once **Hello Omni** is running, its service form is available in Omni. Type `Ada` in the **Name** field and click **Send greeting**. The app log should show a response containing:

```json
{"message": "Hello, Ada!"}
```

The form sends `greet` with `{"name": "Ada"}`; `on_request` returns the message object, and Omni logs that response. This gives you a full round trip through the same bridge the plugin uses when the app calls it.

## Troubleshooting

- **The plugin does not appear:** make sure you imported the folder that contains `manifest.json` directly, and that `hello_omni` is not already installed under the same name. The manifest `name` must be unique and should match the folder name.
- **The plugin does not start:** confirm `python --version` works in PowerShell and reports Python 3.10 or newer. Omni launches the command `python`, so installing Python without adding it to `PATH` will not be enough.
- **`No module named omni_sdk`:** start the plugin through Omni after importing it. Omni sets `PYTHONPATH` to the shared SDK folder when it launches the process; the app supplies that path for you.
- **The request returns an error:** check that the form's `method` matches the branch in `on_request`, and that the field name matches the key read from `params`.
- **You cannot see your latest edit:** import made a copy. Edit the managed copy shown in Task Manager's **Location** column, then restart the plugin.

## Your check-list

- [ ] `manifest.json` is valid JSON, and `name` matches the plugin folder.
- [ ] `entrypoint` points to `main.py` in that folder.
- [ ] `python --version` works and reports Python 3.10 or newer.
- [ ] Omni imports the plugin and shows it as `ready` after **Start**.
- [ ] Submitting `Ada` returns `Hello, Ada!` in the app log.

For every manifest field, see the [plugin reference](../PLUGIN%20README.md). For repository setup or contributing a change to Omni, see [CONTRIBUTING.md](../CONTRIBUTING.md).
