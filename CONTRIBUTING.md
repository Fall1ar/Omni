# Contributing to Omni

Thanks for taking the time to improve Omni. This repository contains the Tauri desktop application, its built-in interface, the Python SDK, and the bundled Script Runner plugin. The separately hosted Omni Hub has its own repository and contribution process.

Issues and pull requests can be written in English, Russian, or Kazakh. Keep code, identifiers, and commit messages in English so the project remains searchable and consistent.

## Before you start

For a substantial change, open or find an issue first and describe the outcome you want to deliver. For a small documentation correction, a pull request is fine. Check existing issues and pull requests to avoid duplicating work.

Keep each pull request focused. Do not include generated build output, local plugin data, credentials, or unrelated formatting changes.

## Development setup

### Requirements

- Node.js 20 or newer and npm
- Rust stable
- Python 3.10 or newer (`python` on Windows; `python3` on macOS and Linux)
- Tauri's platform build prerequisites when running or packaging the desktop app

Clone the repository and install the locked frontend dependencies:

```bash
git clone https://github.com/Fall1ar/Omni.git
cd Omni
npm ci
```

Run the desktop application:

```bash
npm run dev
```

## Checks

Run the Rust check from the project root:

```bash
npm run check
```

Run the frontend importer tests with Node's built-in test runner:

```bash
node --test tests/frontend/*.test.js
```

Build the desktop package for the current operating system:

```bash
npm run build
```

When a change affects plugin discovery or lifecycle, also check a root-level plugin and a plugin nested in one or more collection folders. When changing the interface, verify keyboard focus, narrow window sizes, and empty/error states.

## Where changes belong

| Area | Main files |
| --- | --- |
| Tauri commands and process lifecycle | `src-tauri/src/` |
| Shared frontend behavior | `src/main.js`, `src/theme-engine.js`, `src/plugin-import.js` |
| Built-in interface theme | `src/default/layout.html`, `src/default/theme.css`, `src/default/theme.js`, `src/default/manifest.json` |
| Python plugin bridge | `shared/omni_sdk/` |
| Bundled Script Runner | `plugins/script_runner/` |
| User and contributor documentation | `README.md`, `README.ru.md`, `docs/`, and repository guidance files |

Themes are interface packages, not plugin packages. Preserve the core/theme API contract when changing the built-in theme. Plugin type labels do not automatically add a new runtime behavior; see [Plugin types](docs/PLUGIN_TYPES.md).

## Pull request checklist

- [ ] The change has one clear purpose and the description explains its user impact.
- [ ] Relevant checks pass, or the pull request explains what could not be run.
- [ ] Documentation and release notes are updated when behavior or setup changes.
- [ ] No credentials, personal data, generated bundles, or local runtime data are included.
- [ ] Screenshots or a short recording are attached for visible interface changes when practical.

Open the pull request against `main`. Do not merge your own change unless a maintainer has asked you to do so. CI checks and tests the Rust core on Windows and Linux, then runs the frontend importer tests. Release builds package Windows x64, Linux x64, and both Apple Silicon and Intel macOS targets.

## Reporting bugs and security issues

Use the repository's issue templates for ordinary bugs and feature requests. Do not publish exploit details or credentials in an issue. See [SECURITY.md](SECURITY.md) for security reports.

## License

By submitting a contribution, you agree that it may be distributed under the project's [MIT License](LICENSE).
