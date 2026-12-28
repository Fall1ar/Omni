<div align="center">
  <img src="docs/media/omni-banner.svg" alt="Omni — a local desktop plugin workspace" width="100%" />

  <p><strong>A focused desktop workspace for plugins.</strong><br />Discover, organize, run, and inspect local workers from one native window.</p>

  <p>
    <a href="https://github.com/Fall1ar/Omni/releases/tag/v0.2.1"><img alt="Version 0.2.1" src="https://img.shields.io/badge/version-0.2.1-2ea44f?style=flat-square" /></a>
    <a href="https://github.com/Fall1ar/Omni/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/Fall1ar/Omni/ci.yml?branch=main&style=flat-square&label=CI" /></a>
    <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-9296ff?style=flat-square" /></a>
    <img alt="Tauri 2" src="https://img.shields.io/badge/Tauri-2-24c8d8?style=flat-square" />
    <img alt="Python 3.10+" src="https://img.shields.io/badge/Python-3.10%2B-3776ab?style=flat-square" />
  </p>

  <p><a href="README.md">English</a> · <a href="README.ru.md">Русский</a></p>
</div>

## See Omni

![Illustrated animation of Omni's plugin workspace and expandable collections](docs/media/omni-demo.gif)

Omni is a local desktop plugin manager. Plugin discovery and execution stay on your computer: the Tauri 2 and Rust core launches plugin workers as child processes. The current plugin runtime uses Python and JSON Lines. The interface is built with vanilla HTML, CSS, and JavaScript.

## What you can do

- **Organize plugins** in a sidebar tree with nested collections. Import and export plugin folders through Plugin Hub.
- **Run Python workers** and track their state, version, process ID, and uptime in Task Manager.
- **Send requests** to running service plugins through generated forms or JSON parameters.
- **Use Script Runner**, a separate default plugin shipped alongside the desktop app, to choose and run a local Python file from its own tab. It is managed as a plugin, not as part of Omni's built-in interface.
- **Customize the interface** with six UI languages and importable themes.
- **Inspect activity** in a structured system log.

Plugin type labels describe intended use. They do not provide separate runtime engines: see [Plugin types](docs/PLUGIN_TYPES.md) for the current behavior and limits.

## Download

Get the **0.2.1** packages from the [GitHub release page](https://github.com/Fall1ar/Omni/releases/tag/v0.2.1):

| Platform | Package |
| --- | --- |
| Windows x64 | MSI installer or NSIS setup executable |
| macOS Apple Silicon and Intel x64 | DMG and app bundle archive |
| Linux x64 | Debian package, RPM, and AppImage |

The desktop packages are built by GitHub Actions. Python plugins require a compatible Python 3 installation on the host system. Plugin permissions are informational and do not provide an operating-system sandbox. Custom themes with behavior files run trusted JavaScript in the application WebView. Packages are not code-signed or notarized.

## Build from source

### Requirements

- Node.js 20 or newer and npm
- Rust stable
- Python 3.10 or newer available as `python` on Windows or `python3` on macOS/Linux
- The platform build tools and Tauri prerequisites for your operating system

For Linux, install Tauri's WebKit and GTK build dependencies before building:

```bash
sudo apt-get install build-essential curl wget file libssl-dev libxdo-dev \
  libayatana-appindicator3-dev librsvg2-dev libwebkit2gtk-4.1-dev
```

On macOS, install Xcode Command Line Tools. On Windows, install the Visual Studio C++ Build Tools and WebView2 runtime if they are not already present.

### Run and build

```bash
git clone https://github.com/Fall1ar/Omni.git
cd Omni
npm ci
npm run dev
```

Create a release bundle for the current operating system with:

```bash
npm run build
```

Check the Rust core and its targets with:

```bash
npm run check
```

## Create a plugin

Each plugin is a folder containing `manifest.json` and a Python entrypoint. Omni discovers plugin folders recursively under `plugins/`; subfolders are shown as nested collections.

```text
plugins/
└── utilities/
    └── hello_omni/
        ├── manifest.json
        └── main.py
```

Start with the [first plugin walkthrough](docs/PLUGIN_GUIDE.md). The [plugin type reference](docs/PLUGIN_TYPES.md) covers manifests and current UI behavior, and the [JSON Lines protocol](docs/PROTOCOL.md) describes communication with the core.

## Project map

```text
src/                 Frontend entry point and shared core
src/default/         Built-in Omni interface theme
src-tauri/           Rust process manager and Tauri commands
plugins/             Default and user-installed plugins
shared/omni_sdk/     Python bridge used by plugins
docs/                Architecture, plugin, protocol, and theme guides
```

Read the [architecture overview](docs/ARCHITECTURE.md) to see how the local UI, Rust core, and Python processes fit together. Omni Hub is a separate project; it is not required to run this desktop application.

## Contributing

Bug reports and focused pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for setup, checks, and review expectations. Before reporting a security issue, see [SECURITY.md](SECURITY.md).

## License

Omni is released under the [MIT License](LICENSE).
