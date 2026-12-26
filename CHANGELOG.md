# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]
- Removed the demo plugins `hello_world`, `omni_bomb`, `media_downloader` and `manga_viewer`, including their fake data, placeholder imagery and hardcoded frontend/docs references; `script_runner` remains as the documented example plugin
- Removed the manga viewer UI tab, results rendering, response dispatch and associated CSS
- Preparation for v0.1.2 release
- Added branding to Tauri config
- Updated npm package metadata
- Enhanced CI with frontend linting and concurrency control
- Added standard community files (CODE_OF_CONDUCT, SECURITY, FUNDING)
- Moved the Omni Hub service to a separate repository (Fall1ar/Omni-Hub); removed the hub directory, root Dockerfile, site landing page, and Neon config from this repository
- Removed @neon/config and @neon/env dependencies from package.json and regenerated package-lock.json
- Removed the hub test job from CI (the hub now has its own CI in its repository)
- Moved "PLUGIN README.md" to plugins/README.md
- Updated README.md, README.ru.md, CONTRIBUTING.md, and docs to reference the new hub repository instead of local hub paths
