# Tasks for new contributors

Every task below is a real issue in this repository, split out of the roadmap so that it can be done
by one person in a reasonable amount of time. Nothing here is busywork: each task makes Omni better.

For the milestone map and longer-range direction, see the [project roadmap](ROADMAP.md). This page keeps
the task-level descriptions and hints.

- 23 tasks, 8 of them need no code at all - just Markdown and a bit of reading
- 14 easy, 7 medium, 2 hard - the difficulty is in the label of every issue
- Every issue has the files to look at, a hint, and a checklist that says when the task is finished

**How to start**

1. Read [CONTRIBUTING.md](../CONTRIBUTING.md#1-find-a-task) for label meanings and the [project rules](../CONTRIBUTING.md#6-rules-of-the-road).
2. Choose a task below, open its issue, and check that it is still open and nobody else has claimed it. This list is a catalog, not a live availability check.
3. Comment on the issue with the task you want and your preferred language. Wait for the maintainer's confirmation before creating a branch or changing files.
4. After confirmation, create a task-specific branch and open one pull request for that task; include `Closes #N` in the PR description. The full setup, testing, and PR checklist are in [CONTRIBUTING.md](../CONTRIBUTING.md).

You can write in Russian, Kazakh, or English; the maintainer will reply in the same language.

**First pull request?** Start with an open issue labeled `good first issue` ([browse matching open issues](https://github.com/Fall1ar/Omni/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22)). If none fits, look for an open `area: docs` issue marked `difficulty: easy`. Always check the issue status before commenting; tasks below may already be complete or claimed.

## A. Documentation - no code needed

| # | Task | Difficulty | What it is |
|---|---|---|---|
| [#3](https://github.com/Fall1ar/Omni/issues/3) | Add a Russian version of the README (README.ru.md) | easy | Create README.ru.md - a Russian translation of the main README.md. Keep the structure, the code blocks and the API table exactly as they are... |
| [#4](https://github.com/Fall1ar/Omni/issues/4) | Write a guide: how to create your first Omni plugin | easy | Write docs/PLUGIN_GUIDE.md - a step-by-step guide that takes a person from an empty folder to a working plugin they can run inside Omni. |
| [#5](https://github.com/Fall1ar/Omni/issues/5) | Document the JSON-lines protocol between the core and plugins | medium | Write docs/PROTOCOL.md - the reference for the line-delimited JSON protocol that the Rust core and the plugins use to talk to each other. |
| [#6](https://github.com/Fall1ar/Omni/issues/6) | Add an architecture diagram to the docs | easy | Add docs/ARCHITECTURE.md with a diagram of how Omni is put together, plus a short description of every part. |
| [#7](https://github.com/Fall1ar/Omni/issues/7) | Add a usage example for every plugin type in PLUGIN README.md | easy | The PLUGIN README.md lists the four plugin types, but each one only has a one-line description. Add a concrete example for each type. |
| [#8](https://github.com/Fall1ar/Omni/issues/8) | Create a dictionary of plugin types | easy | Create docs/PLUGIN_TYPES.md - a single table that explains every plugin type in one place. |
| [#9](https://github.com/Fall1ar/Omni/issues/9) | Write a glossary for the project | easy | Create docs/GLOSSARY.md - a plain-language glossary of the words that appear in the code and in the issues. |

## B. Omni Hub - the first steps

| # | Task | Difficulty | What it is |
|---|---|---|---|
| [#10](https://github.com/Fall1ar/Omni/issues/10) | Document how to run Omni Hub locally | easy | The Hub now lives in its own repository, [Fall1ar/Omni-Hub](https://github.com/Fall1ar/Omni-Hub), with a README that covers local setup. This task is done. |
| [#11](https://github.com/Fall1ar/Omni/issues/11) | Hub: add GET /api/plugins/{name}/versions/{version} | easy | Add an endpoint that returns one specific version of a plugin, instead of making the client filter the whole list. |
| [#12](https://github.com/Fall1ar/Omni/issues/12) | Hub: include the plugins of a collection in GET /api/collections | easy | Right now GET /api/collections returns only the name and the description of a collection. Add the plugins that belong to it. |
| [#13](https://github.com/Fall1ar/Omni/issues/13) | Hub: return the total number of matching plugins | easy | A client cannot tell how many plugins match a search, because the endpoint returns only one page. Add the total count. |
| [#14](https://github.com/Fall1ar/Omni/issues/14) | Hub: let the client choose the sort order | easy | The plugin list is always sorted by the technical name. Add a sort option so a client can order by display name or by date. |
| [#15](https://github.com/Fall1ar/Omni/issues/15) | Hub: add GET /api/stats | easy | Add a small statistics endpoint that returns the counters of the registry. |
| [#16](https://github.com/Fall1ar/Omni/issues/16) | Hub: check the database in /health and add a /ready endpoint | easy | /health always answers {"status": "ok"}, even when the database is down. Make the health check honest and add a separate readiness endpoint. |

## C. Omni Hub - a bigger step

| # | Task | Difficulty | What it is |
|---|---|---|---|
| [#17](https://github.com/Fall1ar/Omni/issues/17) | Hub: validate the plugin type with an enum | medium | The registry stores the plugin type as a free-form string, and the default value worker is not a real type at all. Introduce a proper enum. |
| [#18](https://github.com/Fall1ar/Omni/issues/18) | Hub: validate manifests with a JSON Schema | medium | The importer checks three fields by hand. Describe the whole manifest in a JSON Schema file and validate against it. |
| [#19](https://github.com/Fall1ar/Omni/issues/19) | Hub: add GET /api/plugins/{name}/download | medium | The desktop app can export a plugin as an archive, but the hub cannot. Add an endpoint that downloads a plugin package. |
| [#20](https://github.com/Fall1ar/Omni/issues/20) | Hub: import a plugin from a URL | hard | Right now the importer only reads manifests from a local folder. Add the ability to import a plugin straight from a URL. |

## D. Rust core - ask before you start

| # | Task | Difficulty | What it is |
|---|---|---|---|
| [#21](https://github.com/Fall1ar/Omni/issues/21) | Rust: expose plugin permissions in PluginInfo | medium | A manifest can declare permissions, but the information never reaches the UI. Add it to the struct that the core sends to the frontend. |
| [#22](https://github.com/Fall1ar/Omni/issues/22) | Rust: fix the outdated plugin type comment in plugin_manager.rs | easy | The comment above the plugin types in plugin_manager.rs still mentions worker and ui. Neither is a real type. Fix the comment - do not change any... |
| [#23](https://github.com/Fall1ar/Omni/issues/23) | Rust: add a plugin_version command | medium | Add a Tauri command that returns the version of one plugin, taken from its manifest. |

## E. Frontend

| # | Task | Difficulty | What it is |
|---|---|---|---|
| [#24](https://github.com/Fall1ar/Omni/issues/24) | UI: show plugin permissions before installing a plugin | medium | A plugin can ask for permissions, but the user cannot see them before installing. Show them in the plugin UI. |
| [#25](https://github.com/Fall1ar/Omni/issues/25) | Frontend: accessibility of the theme system (v3) | hard | The Workbench/Studio layouts were removed in the theme v3 rebuild; revisit keyboard navigation and ARIA for the standard theme and any imported themes. |

## How a task looks

Every issue has the same structure, so you always know what to do:

1. **What to do** - one paragraph, in plain words.
2. **Where to look** - the files that matter.
3. **Hints** - the approach that usually works, and the traps.
4. **Done when** - a checklist you can tick yourself.

## Need help?

Use [CONTRIBUTING.md](../CONTRIBUTING.md) for the full setup, coding rules, testing guidance, and pull request checklist. If a task is unclear or you get stuck, ask in its issue in Russian, Kazakh, or English; a small, clearly explained pull request is welcome.
