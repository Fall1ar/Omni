# Security policy

## Scope

Omni is a desktop application that discovers Python plugins under `plugins/`, starts them as child processes, and loads user-selected interface themes. The application does not provide an operating-system sandbox for plugin or theme code.

## Plugin trust

- Importing a plugin copies its files into the local plugin directory. Inspect third-party source before importing or starting it.
- Manifest `permissions` are shown during import as a declaration of intended capabilities. Omni does not enforce them. A running plugin can access the files, network, and processes available to the current operating-system user.
- Script Runner executes the Python file selected by the user. Run only scripts you trust.
- Python dependencies and interpreters are managed by the user; Omni does not install or isolate them.

## Theme trust

Imported themes include JavaScript that runs inside the desktop application's webview. Import only theme packages from sources you trust. Theme validation checks the package structure; it does not certify that the code is safe.

The WebView Content Security Policy limits network connections to Tauri IPC and local assets. Theme behavior is loaded from a `blob:` module so custom themes can register UI behavior; this keeps theme code within the trusted-code model described above and does not sandbox it.

## Releases and build provenance

Release installers are built by GitHub Actions from tagged source. The packages are not code-signed or notarized. Verify that downloads come from the official [Omni GitHub releases](https://github.com/Fall1ar/Omni/releases) page.

## Reporting a vulnerability

Please do not post exploit details, credentials, or private data in public issues. Use GitHub's private vulnerability reporting for this repository when available. Otherwise contact the maintainer through the contact details on the [Fall1ar GitHub profile](https://github.com/Fall1ar) and include affected version, platform, reproduction steps, and impact.

## Security checks

CI runs Rust checks and tests on Windows and Linux, plus frontend importer tests. These checks are not a security audit and do not verify the behavior of third-party plugins or themes.
