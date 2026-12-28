# Changelog

Notable user-facing changes are listed here. Version numbers follow Semantic Versioning; `-beta` marks a prerelease.

## [0.2.1] — 2026-12-28

### Added

- A redesigned desktop workspace with a plugin sidebar, task manager, system log, and in-app Plugin Hub.
- Expandable nested collections in the plugin sidebar, including empty folders and subfolder creation.
- Recursive plugin discovery and nested collection selection during import.
- Settings for English, Russian, Spanish, Simplified Chinese, Japanese, and German.
- A compact build version and release-channel indicator in the sidebar.
- A cross-platform release workflow for Windows, Linux, and macOS bundles.
- A restrictive WebView Content Security Policy with local-only network access.
- Validation of plugin names and Python entrypoints before discovery and import.
- Automatic shutdown of plugin workers after their configured idle timeout.
- Linux AppImage compatibility with host Mesa/EGL libraries.

### Improved

- Theme settings now return to the parent Settings window and close from the blurred backdrop.
- Script Runner, Plugin Hub, task manager, command forms, and system log received clearer empty, loading, and interaction states.
- Plugin processes launch through `python` on Windows and `python3` on macOS/Linux.
- Bundled resources now preserve `plugins/` and `shared/` directories for installed builds.
- Updated project documentation, contributor instructions, and release notes.
- Added process lifecycle, malformed stdout, and idle timeout coverage.

### Notes

- Desktop bundles are not code-signed or notarized.
- Python plugins require a compatible Python 3 installation on the host system.
- Plugin manifest permissions are informational; they are not enforced as an operating-system sandbox.
- Custom theme behavior files run as trusted JavaScript inside the application WebView.

## [0.1.2] — 2026-12-26

- Removed placeholder demonstration plugins and kept Script Runner as the bundled example.
- Moved Omni Hub to its own repository and removed its service code from this desktop repository.
- Introduced the v3 interface theme package format and user theme management.
- Added repository community files and initial Windows/Linux CI checks.
