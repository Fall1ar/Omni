# Omni roadmap

This page is the long-range map for the project. The milestone tables preserve the original issue ranges; they are not a live list of open work. Check each linked issue for its current status and authoritative acceptance checklist, and use [Tasks for new contributors](JUNIOR_TASKS.md) for the newcomer-friendly task descriptions.

## v0.2 — Documentation and the first Hub endpoints

**Scope:** 14 issues (#3–#16; full list below).

The goal is to give newcomers the material to understand Omni and start a plugin, while adding the first Hub endpoints that registry clients need.

| Issue | Milestone work |
|---|---|
| [#3](https://github.com/Fall1ar/Omni/issues/3) | Russian README |
| [#4](https://github.com/Fall1ar/Omni/issues/4) | First-plugin guide |
| [#5](https://github.com/Fall1ar/Omni/issues/5) | Core/plugin JSON Lines protocol reference |
| [#6](https://github.com/Fall1ar/Omni/issues/6) | Architecture diagram |
| [#7](https://github.com/Fall1ar/Omni/issues/7) | Practical examples for each plugin type |
| [#8](https://github.com/Fall1ar/Omni/issues/8) | Plugin type dictionary |
| [#9](https://github.com/Fall1ar/Omni/issues/9) | Project glossary |
| [#10](https://github.com/Fall1ar/Omni/issues/10) | Local Omni Hub setup guide |
| [#11](https://github.com/Fall1ar/Omni/issues/11) | Fetch one plugin version |
| [#12](https://github.com/Fall1ar/Omni/issues/12) | Include collection plugins in the response |
| [#13](https://github.com/Fall1ar/Omni/issues/13) | Return the total number of search matches |
| [#14](https://github.com/Fall1ar/Omni/issues/14) | Let clients choose the sort order |
| [#15](https://github.com/Fall1ar/Omni/issues/15) | Hub statistics endpoint |
| [#16](https://github.com/Fall1ar/Omni/issues/16) | Database-aware health and readiness checks |

**Complete when:** a newcomer can clone the repository, follow the documentation, and start a plugin without needing to ask for missing steps; the Hub answers the first wave of client needs.

## v0.3 — A registry to trust, and a UI that shows it

**Scope:** 9 issues (#17–#25; full list below).

This milestone improves what the Hub accepts and serves, connects key plugin metadata to the desktop core, and makes permission requests visible to users.

| Issue | Milestone work |
|---|---|
| [#17](https://github.com/Fall1ar/Omni/issues/17) | Use a real enum for Hub plugin types |
| [#18](https://github.com/Fall1ar/Omni/issues/18) | Validate manifests with JSON Schema |
| [#19](https://github.com/Fall1ar/Omni/issues/19) | Download a plugin package from the Hub |
| [#20](https://github.com/Fall1ar/Omni/issues/20) | Import a plugin manifest from a URL |
| [#21](https://github.com/Fall1ar/Omni/issues/21) | Expose plugin permissions in `PluginInfo` |
| [#22](https://github.com/Fall1ar/Omni/issues/22) | Correct the plugin-type comment in the Rust core |
| [#23](https://github.com/Fall1ar/Omni/issues/23) | Add the Tauri `plugin_version` command |
| [#24](https://github.com/Fall1ar/Omni/issues/24) | Show requested permissions before installation |
| [#25](https://github.com/Fall1ar/Omni/issues/25) | Add keyboard navigation and ARIA to Workbench |

**Complete when:** the Hub rejects a broken manifest with a readable message, a plugin package can be downloaded, and users can see a plugin's requested permissions before installing it.

## Beyond the milestones

The public Hub deployment runs on [Fly.io](https://fly.io) (its URL is listed in the [Omni-Hub README](https://github.com/Fall1ar/Omni-Hub)); the API docs live at `/docs` there. Setup and deployment details are in the [Omni Hub DEPLOY.md](https://github.com/Fall1ar/Omni-Hub/blob/main/DEPLOY.md).

Further directions are ideas, not dated release commitments:

- Publish the Python SDK to PyPI with a clear compatibility and upgrade path.
- Provide a desktop installer and a safe auto-update path.
- Add plugin types only when concrete use cases justify them.

## Choose a task or suggest an idea

To contribute, choose an issue from [Tasks for new contributors](JUNIOR_TASKS.md), check its current status and checklist, then follow [CONTRIBUTING.md](../CONTRIBUTING.md) for setup, the claim-and-confirm process, branches, tests, and pull requests. The full rules live there so this roadmap does not duplicate them.

For a bug or a concrete task, [open an issue](https://github.com/Fall1ar/Omni/issues/new/choose). For an idea or a question, use [GitHub Discussions](https://github.com/Fall1ar/Omni/discussions) in the Ideas or Q&A category. Issues, comments, and pull request descriptions can be written in Russian, Kazakh, or English; the reply comes in the same language.
