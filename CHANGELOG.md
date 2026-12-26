# Changelog

All notable changes to this project will be documented in this file.

## [0.1.2] - 2026-12-26

### Removed
- Demo plugins `hello_world`, `omni_bomb`, `media_downloader` and `manga_viewer`, including their fake data, placeholder imagery and hardcoded frontend/docs references; `script_runner` remains as the documented example plugin
- The manga viewer UI tab, results rendering, response dispatch and associated CSS

### Changed
- Moved the Omni Hub service to a separate repository (Fall1ar/Omni-Hub); removed the hub directory, root Dockerfile, site landing page, and Neon config from this repository
- Removed @neon/config and @neon/env dependencies from package.json and regenerated package-lock.json
- Removed the hub test job from CI (the hub now has its own CI in its repository)
- Moved "PLUGIN README.md" to plugins/README.md
- Added branding to Tauri config and updated npm package metadata
- Enhanced CI with frontend linting and concurrency control
- Added standard community files (CODE_OF_CONDUCT, SECURITY, FUNDING)
- Updated README.md, README.ru.md, CONTRIBUTING.md, and docs to reference the new hub repository instead of local hub paths
- Added a release workflow that builds Windows and Linux bundles on tag push and publishes a GitHub Release
- Removed deployment instructions and the Hub URL placeholder from README.md and README.ru.md
