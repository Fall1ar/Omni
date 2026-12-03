# Tasks for new contributors

Every task below is a real issue in this repository, split out of the roadmap so that it can be done
by one person in a reasonable amount of time. Nothing here is busywork: each task makes Omni better.

- 23 tasks, 8 of them need no code at all - just Markdown and a bit of reading
- 14 easy, 7 medium, 2 hard - the difficulty is in the label of every issue
- Every issue has the files to look at, a hint, and a checklist that says when the task is finished

**How to start:** read [CONTRIBUTING.md](../CONTRIBUTING.md), then comment on the issue you like.
You can write in Russian, Kazakh or English - the answer comes in the same language.

**If you have never opened a pull request before:** take [#9](https://github.com/Fall1ar/Omni/issues/9) (the glossary),
[#3](https://github.com/Fall1ar/Omni/issues/3) (the Russian README) or
[#6](https://github.com/Fall1ar/Omni/issues/6) (the architecture diagram). They need no build, no code and no tests.

> **This list is a snapshot** of the code as it was on 3 December 2026, and it will drift. That is fine as long
> as somebody notices: if a task does not match the code anymore, comment on that issue and we will update it.
> And if your own change makes a task wrong, fix the task in the same pull request. The full routine is in
> [issue #32](https://github.com/Fall1ar/Omni/issues/32).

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
| [#10](https://github.com/Fall1ar/Omni/issues/10) | Document how to run Omni Hub locally | easy | The hub has no README of its own. Write hub/README.md so that a person who has just cloned the repo can start the service. |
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
| [#25](https://github.com/Fall1ar/Omni/issues/25) | Frontend: keyboard navigation and ARIA in the Workbench theme | hard | The Workbench theme is the most compact one, and it is the least accessible. Make it usable without a mouse. |

## How a task looks

Every issue has the same structure, so you always know what to do:

1. **What to do** - one paragraph, in plain words.
2. **Where to look** - the files that matter.
3. **Hints** - the approach that usually works, and the traps.
4. **Done when** - a checklist you can tick yourself.

## Rules

- One task = one pull request.
- Comment on the issue before you start, so two people do not do the same work.
- Ask first on anything in the Rust core or the frontend.
- The CI checks the Rust core, the hub tests, the migrations and the Docker build for you.
- If you get stuck, comment. A half-finished pull request is welcome.

The full guide is in [CONTRIBUTING.md](../CONTRIBUTING.md).
