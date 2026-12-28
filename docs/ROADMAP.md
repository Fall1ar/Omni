# Roadmap

Omni Desktop is preparing its **0.2.1 beta**. The immediate goal is to validate the release packages and learn from real use across Windows, macOS, and Linux. This page describes direction, not delivery dates.

## Release focus

- Verify installation, Python discovery, plugin import, and nested collections on supported desktop platforms.
- Improve error reporting for plugin startup and malformed manifests.
- Keep the built-in documentation, changelog, and downloadable packages aligned with each release.
- Add tests around recursive discovery, nested collection import, and theme switching.

## Later ideas

- A safer plugin permission model backed by operating-system isolation.
- A signed and notarized desktop release pipeline.
- A stable update and rollback path for the desktop application.
- Additional plugin UI capabilities based on concrete use cases.

## Suggest work

Open a [bug report or feature request](https://github.com/Fall1ar/Omni/issues/new/choose), or start a focused pull request. Read [CONTRIBUTING.md](../CONTRIBUTING.md) for local setup and checks. For a new plugin, begin with [Create your first plugin](PLUGIN_GUIDE.md).
