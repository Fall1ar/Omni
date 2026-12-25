# Security

## Principle of Least Privilege

- Only install and run required packages.
- Keep the environment clean; no unnecessary tools.

## Dependencies

- Rust core (`src-tauri`) is compiled for desktop (Tauri).
- Frontend uses Node 20, Python worker via `hub[dev]`.
- No secrets in repo; use `.env` locally only.

## Data Handling

- PostgreSQL database `omni_hub` on Render/Neon.
- Plugin manifests stored in Hub downloads (manifest.json only).

## Vulnerability Scanning

- CI runs `cargo check`, `mypy`, `ruff`.
- Docker image built with `docker build -t omni-hub ./hub`.

## Reporting

Report security issues to maintainers at the project email or issue tracker.
