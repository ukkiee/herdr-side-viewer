# Contributing to Side Viewer

**English** | [한국어](CONTRIBUTING.ko.md)

Bug reports, ideas and pull requests are welcome. Write issues and pull requests in English
or Korean.

- A security problem doesn't go in a public issue: [SECURITY.md](SECURITY.md) says how to
  report it privately.
- Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## Before you start

- **A big change starts with an issue.** For a new screen, a new kind of file to show or a
  change to how something works, open a feature request first, so the idea is agreed on
  before you write the code. A small fix can go straight to a pull request.
- **Keep a pull request small**: one change, with its tests and docs.

## Set up

You need:

- a Mac with the [Herdr](https://herdr.dev) desktop app 0.1.17 or newer, to try the mod, and
  `herdr-app` on your `PATH`;
- `node`, which runs `install.mjs`;
- `bun`, which runs the tests and the lint.

Then run `bun install` once in your clone. It installs oxlint, the repository's only
dependency (a dev one).

## How the code is laid out

- **The mod is plain JS** under `mods/side-viewer/`: no dependencies and no build step. Mod
  files are `.js`, as Herdr loads them; scripts and tests are `.mjs`. Herdr runs the mod in
  QuickJS, which lacks some of what bun and node have. The lint blocks the globals
  `setTimeout`, `setInterval`, `Intl`, `navigator` and `process`, and `Promise.race`, in
  the mod's `.js` files. Tests run in bun or node and are outside these limits.
- **Ports and adapters.** `core/` (`domain/`, `app/`, `ports/`, `i18n/`) holds the
  decisions, `adapters/in/` the screens (`viewer/`, `picker/`, `shared/`, and `logic/` for
  their pure calculations) and `adapters/out/` file access, the opening request and the
  shell pane; `main.js`, `link.js`, `mod.json`, `extensions.json` and `icons/` stay at the
  mod root. Imports go `adapters/in` → `core` ← `adapters/out`: the lint fails a `core/`
  import of `herdr`, `gpui-*` or `adapters/`, an import of a root file, and any import
  cycle. Screens may import out adapters directly.
- **Folder rules the lint can't see** are checked by `tools/mod-folders.test.mjs`: it fails
  a module outside the allowed folders, a test away from its module and a relative import
  that names no file. A new folder goes in both places: an override in `.oxlintrc.json` and
  the folder list in that test.
- **Decisions go in the pure modules** (`core/`, `adapters/in/logic/`), not in the screens,
  because the screens have no automated tests.
- **Tests use only the `node:test` API**, so they run under both `bun test` and
  `node --test`. Something only one of them has breaks the other.
- **Before writing mod code**, read Herdr's mod authoring guide, `AGENTS.md` in Herdr's app
  home (`~/.config/herdr-app`).

The docs say more:

- [`RECIPE.md`](RECIPE.md): what the build does, its folder rules ("Built from"), what to
  watch out for, and the checks to do in the app ("Done when").
- [`docs/adr/`](docs/adr) (in Korean): decisions that are hard to reverse.
- [`GLOSSARY.md`](GLOSSARY.md) (in Korean): the project's words. Use them in code and docs.
- [`docs/samples/`](docs/samples): markdown and code samples to check the viewer against by
  hand.

## Test and check

- `bun run lint`: oxlint with the rules in `.oxlintrc.json`. Warnings fail too.
- `bun tools/check.mjs`: every `*.test.mjs` in the repository, then
  `herdr-app check mods/side-viewer`, then the render budget (`tools/render-budget.mjs`),
  which fails when drawing a long document comes near the 50 ms Herdr allows a `render()`.
  The two Herdr steps are reported as skipped when `herdr-app` isn't on your `PATH`.
- `bun run check`: the lint, then `bun tools/check.mjs`. Run it before you push.
- A test sits beside its module, `x.test.mjs` next to `x.js`. Run one with
  `bun test ./<file>.test.mjs` or `node --test <file>.test.mjs`.
- CI runs on every push and every pull request, on macOS: `bun install --frozen-lockfile`,
  the lint and `bun tools/check.mjs`, then `node --test install.test.mjs`: people install
  with `node`, so the install side has to pass under node too. The runner has no Herdr app,
  so `herdr-app check` and the render budget are reported as skipped there. Run them
  locally.

## Try it in Herdr

The screens have no automated tests, so look at what you changed in the app.
[RECIPE.md](RECIPE.md)'s "Done when" lists what to check, and [`docs/samples/`](docs/samples)
has documents to open.

1. With Herdr running, run `node install.mjs` in your clone. It checks the Herdr version,
   runs `herdr-app check` on the mod and copies the files that changed into Herdr's app
   home, leaving out the tests. It also removes from the app home's `mods/side-viewer` any
   file your clone's mod doesn't hold, so edit in the clone, never in that folder. Run it again after each change. It stops,
   changing nothing, when `mods/side-viewer` in the app home is a symlink: remove the link
   to install a copy.
2. A cmd-click reaches the mod only in a personal layout. A layout Herdr ships (`main`,
   `terminals`, `win98`) has to be cloned first: `herdr-app do layout.clone --name <name>`
   makes `<name>-copy` and switches to it.
3. `herdr-app check mods/side-viewer` loads the mod in Herdr's own script engine and reports
   what node can't catch, such as a missing `herdr` or `gpui-*` export or a bad
   `mod.json`. `herdr-app status` shows the window's state, with its `errors`.

## Keep the docs in step

When what the mod does changes, change the docs in the same pull request:

- **README.md and README.ko.md, both.** No test compares them, so keep their sections and
  the numbers in them the same by hand.
- **RECIPE.md**, for what the build does and what to check.
- **GLOSSARY.md**, for a new term.
- **docs/adr/**, for a decision that is hard to reverse.

## Pull requests

- Fill in the pull request template: what and why, how you checked it, and screenshots for
  a change on screen.
- Commit titles follow the history: a type, a colon and what the commit does, in English or
  Korean, such as `fix: …`. The types in use are `feat:`, `fix:`, `docs:`, `refactor:`,
  `test:` and `chore:` (tools).
