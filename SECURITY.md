# Security

## Model

Omni is a local desktop application. Plugins are separate Python child processes that the Rust core
starts inside the `plugins/` directory; the plugin code is only ever run from your own machine,
never from a remote host.

## Principle of Least Privilege

- Install and run only the packages you need: Node.js 18+, Rust stable, Python 3.10+.
- Keep plugin folders clean; plugin code is unreviewed third-party code and should be inspected
  before import.

## Plugin permissions

- A manifest's `permissions` field declares what a plugin *intends* to use (for example
  `fs:read`, `fs:execute`). The import flow shows these to you and asks for confirmation.
- **Omni does not enforce the declared permissions.** Treat the review as informational:
  a malicious or buggy plugin can do anything its Python interpreter can do.
- The built-in `script_runner` plugin intentionally runs an operator-selected `.py` file —
  only point it at scripts you trust.

## No secrets in the repository

- No secrets, API keys or personal data belong in this repository.
- Plugin runtime data lives in ignored folders such as `plugins/*/data/` and `plugins/*/downloads/`.

## Hub service

The Omni Hub registry (separate [repository](https://github.com/Fall1ar/Omni-Hub)) is a read-only
FastAPI service. It validates manifests against `manifest.schema.json`, degrades to HTTP 503
instead of 500 when its database is unavailable, and can restrict its `/mcp` endpoint with the
`MCP_ALLOWED_HOSTS` environment variable. See the Omni-Hub repository for its security guidance.

## Vulnerability scanning

CI runs `cargo check --all-targets` and the Rust test suite on Windows and Linux.

## Reporting

Please do not report security vulnerabilities through public GitHub issues.
Report them to the maintainer (Fall1ar) via a private channel; or open a normal issue if a
private route is not available.
