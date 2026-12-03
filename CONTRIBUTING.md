# Contributing to Omni

Omni is a local desktop plugin manager: a Tauri v2 core in Rust, a vanilla HTML/CSS/JS interface, and
plugins written in Python. The project is open to **first-time contributors**, and every task in the
issue tracker was written so that it can be finished in a reasonable amount of time.

You do not need a diploma, a job, or a lot of experience. You need a computer, an hour or two, and the
willingness to ask when something is unclear.

**You can write everything in Russian or Kazakh.** The code, the file names and the identifiers stay in
English, as usual, but issues, comments and pull request descriptions can be in any language you are
comfortable with - I will answer in the same language.

## 1. Find a task

The list of ready tasks lives in **[docs/JUNIOR_TASKS.md](docs/JUNIOR_TASKS.md)**, and the same tasks are
issues in this repository. The labels do the sorting:

| Label | What it means |
|---|---|
| `good first issue` | Perfect for your very first pull request |
| `junior` | A good step for a junior developer or a student |
| `difficulty: easy` | Roughly 30-60 minutes |
| `difficulty: medium` | A few hours, some code reading |
| `difficulty: hard` | Big or tricky, better done together with someone |
| `area: docs` | Documentation only |
| `area: hub` | The Omni Hub service (FastAPI, SQLAlchemy, Alembic, Docker) |
| `area: core` | The Rust / Tauri core |
| `area: frontend` | The user interface |

If you have never opened a pull request, start with something marked `good first issue` - for example the
glossary, the Russian README, or the architecture diagram. They need no build and no code at all.

When you have chosen a task:

1. Comment on the issue: "I would like to work on this". Say which language you prefer.
2. Wait for a reply. I usually confirm within a day. If somebody else already took it, you will get a new
   suggestion - that is fine, there are plenty of tasks.
3. Fork the repository, create a branch, and make the change.

### Tasks are snapshots

Every task was written against the code as it was on a certain day, and it will keep drifting away from it.
Two rules keep the list honest:

- **If a task does not match the code anymore, say so before you start.** Comment on the issue and we will fix
  the description. Do not implement a task that asks for something the code has already changed - you would be
  solving the wrong problem.
- **If your change makes a task wrong, fix the task in the same pull request.** The list lives in
  [docs/JUNIOR_TASKS.md](docs/JUNIOR_TASKS.md), and it is only useful while it matches the code.

The hints in a task describe one reasonable way to solve it, not the only way. If you found a cleaner approach,
take it and explain it in your pull request - that is a good contribution too.

Keeping the list fresh is a task of its own:
[#32 - Keep the task list in sync with the code](https://github.com/Fall1ar/Omni/issues/32). Mark a task with
the `stale` label if its description no longer matches the code.

## 2. Set up the project locally

Requirements: **Windows**, **Node.js 18+**, **Rust stable**, **Python 3.10+** available as `python` in PATH.

```powershell
git clone https://github.com/Fall1ar/Omni.git
cd Omni
npm install
npm run dev
```

Useful commands, all from the project root:

| Command | What it does |
|---|---|
| `npm run dev` | Start the desktop app in development mode |
| `npm run check` | Type-check the Rust core |
| `cargo check --manifest-path src-tauri/Cargo.toml` | The same thing, without the npm wrapper |
| `npm run build` | Build the production bundle |

Do not run plain `cargo check` from the root folder: the `Cargo.toml` lives inside `src-tauri/`.

### The Omni Hub (optional)

The hub is a separate read-only HTTP service for discovering plugins. You only need it for tasks with the
`area: hub` label:

```powershell
python -m pip install -e "hub[dev]"
alembic -c hub/alembic.ini upgrade head
uvicorn app.main:app --app-dir hub --reload
```

The interactive API documentation is then at `http://127.0.0.1:8000/docs`. The importer loads the plugins
from this repository into the registry:

```powershell
python -m app.importer --plugins-dir plugins
```

You can also use Docker: `cd hub && docker compose up --build`. The details are in
**[hub/README.md](hub/README.md)** once that task is done - the commands above are the same ones the CI
runs.

## 3. Make the change

- Work on a branch named after the task, for example `docs/glossary` or `hub/stats-endpoint`.
- One task = one pull request. Small pull requests are easier to review than big ones.
- Keep the style of the file you are editing. The Rust core, the Python service and the frontend each
  have their own conventions.
- Do not reformat files you did not change. It makes the review harder for everyone.
- If you need a new dependency, say so in the pull request description before adding it.

Write comments that explain **why**, not **what**. The code already says what it does.

## 4. Open the pull request

The CI runs automatically: the Rust check, the hub tests (ruff, mypy, pytest with coverage), the Alembic
migrations, the plugin import check and the Docker build. If something is red, open the failing step and
read the log - the error message usually points at the exact line.

Fill in the pull request template:

- **Summary** - what changed, in one or two sentences.
- **Changes** - the concrete list.
- **Testing** - how you checked it (`npm run check`, `pytest`, screenshots).
- **Checklist** - tick the boxes.
- **Related issues** - write `Closes #123` so GitHub links and closes the issue.

If the work is not finished, open the pull request anyway and say what is missing. A half-finished pull
request with a clear description is genuinely useful - it shows the direction and invites help.

## 5. What happens next

- I review every pull request and reply with concrete feedback, usually within a day or two.
- If something is unclear or needs a change, I will write exactly what to change. That is normal, not a
  rejection.
- Small fixes are pushed back to your branch if you prefer, or I can make them myself - say what you
  prefer.
- When the CI is green and the task is done, I merge the pull request. The issue closes automatically
  because of the `Closes` line.

## 6. Rules of the road

- **One task per pull request.** It is fine to make several small pull requests.
- **Ask before you start** on anything with the `area: core` or `area: frontend` label, so two people do
  not write the same thing.
- **Do not touch the Rust core** unless the task is about the Rust core. It is the part of the project
  that is hardest to review.
- **Tests must pass.** If your change needs a test, add it. If it does not, say why in the description.
- **No secrets, no API keys, no personal data** in the repository. Use environment variables.
- Be decent to other contributors. Assume good intentions, review the code and not the person.

## 7. Reporting a bug

Open an issue with the **Bug report** template. A short description of what you did, what you expected and
what happened is enough. If you can include the console output, that saves a round trip.

## 8. Where to ask

- Not sure which task fits you? Use the **Start here** issue: <https://github.com/Fall1ar/Omni/issues/2>.
- Any other question: comment on the issue you are working on.
- You can write in Russian, Kazakh or English - whichever is easier for you.

## License

Omni is released under the MIT License. By contributing you agree that your contribution is published under
the same license.

## Maintaining this repository

If you help run this project, [docs/MAINTAINER.md](docs/MAINTAINER.md) has the reply templates, the review
checklist, and the rules for handing out tasks.
