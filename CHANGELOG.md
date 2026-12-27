# Changelog

All notable changes to this project will be documented in this file.

## [0.1.2] - 2026-12-26
- Removed the demo plugins `hello_world`, `omni_bomb`, `media_downloader` and `manga_viewer`, including their fake data, placeholder imagery and hardcoded frontend/docs references; `script_runner` remains as the documented example plugin
- Removed the manga viewer UI tab, results rendering, response dispatch and associated CSS
- Added branding to Tauri config
- Updated npm package metadata
- Enhanced CI with frontend linting and concurrency control
- Added standard community files (CODE_OF_CONDUCT, SECURITY, FUNDING)
- Moved the Omni Hub service to a separate repository (Fall1ar/Omni-Hub); removed the hub directory, root Dockerfile and Neon config from this repository
- Removed @neon/config and @neon/env dependencies from package.json
- Removed the hub test job from CI (the hub now has its own CI in its repository)
- Moved "PLUGIN README.md" to plugins/README.md
- Updated README.md, README.ru.md, CONTRIBUTING.md, and docs to reference the new hub repository instead of local hub paths

## [Unreleased]

### Changed

- **Theme system v3 (interface mods)**: a theme is now a full interface package — markup, styles and behavior. The standard theme lives in `src/default/`; imported themes are stored in the `themes/` folder next to `plugins/`. Themes can be created from a template, edited, exported and imported as a validated JSON package (`omni-theme` v3). Rust commands `list_themes`, `read_theme_files`, `import_theme`, `delete_theme` manage on-disk themes. Removed the built-in Classic/Workbench/Studio layouts and the color-only theme settings. See [`docs/THEMES.md`](docs/THEMES.md).
