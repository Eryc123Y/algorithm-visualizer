# Contributing

## Setup

Requirements: Node.js 22.22.2 or later in the 22 line, 24.15 or later in the 24 line, or 26 and later (see `.nvmrc`), and npm. Everything else is a dev dependency. The scripts and tests run TypeScript directly, which needs Node.js 22.18, and some locked dev dependencies need the newer releases.

```shell
npm install
npx playwright install chromium   # only needed for E2E tests
npm run dev                       # start the playground
```

## Repository layout

This is an npm workspaces monorepo.

| Path                 | Package                  | Purpose                                                                                                                      |
| -------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `packages/spec/`     | `@algomotion/spec`       | Protocol: Zod schemas, inferred types, parsing and validation. No DOM or Node.js APIs.                                       |
| `packages/fonts/`    | `@algomotion/fonts`      | Metrics and outlines of the bundled fonts (OFL), and text measurement. No DOM or Node.js APIs.                               |
| `packages/core/`     | `@algomotion/core`       | Structure kinds, reducers, the timeline engine and layout to scenes. No DOM or Node.js APIs.                                 |
| `packages/svg/`      | `@algomotion/svg`        | Scene → standalone SVG string. No DOM or Node.js APIs.                                                                       |
| `packages/tikz/`     | `@algomotion/tikz`       | Scene → TikZ for the LaTeX package, from the SVG painter's shapes (ADR 0027). No DOM or Node.js.                             |
| `packages/elements/` | `@algomotion/elements`   | `<algo-player>` Web Component (Lit) and a standalone CDN bundle.                                                             |
| `packages/recipes/`  | `@algomotion/recipes`    | Typed recorder and classic algorithms, each tested against a reference implementation.                                       |
| `packages/typst/`    | `@algomotion/typst`      | The Typst package: the engine in QuickJS-ng inside a WebAssembly plugin (ADR 0026).                                          |
| `packages/mcp/`      | `@algomotion/mcp`        | The MCP server and MCP App, the `algomotion` command line and its standalone executable, and the guide for models.           |
| `packages/a2ui/`     | `@algomotion/a2ui`       | A2UI v1.0 adapter for visualizations and algorithm runs to JSON/JSONL streams (ADR 0051). No DOM or Node.js.                 |
| `packages/latex/`    | `@algomotion/latex`      | The LaTeX package: `algomotion.sty`, which draws TikZ figures made by the `algomotion` command (ADR 0027).                   |
| `apps/playground/`   | `@algomotion/playground` | Vite + Vue app for trying documents and the registry's examples, and the E2E tests of the player.                            |
| `apps/site/`         | `@algomotion/site`       | The static site for Cloudflare Pages: the documentation, generated from the registry, and the share page `play/` (ADR 0040). |
| `apps/worker/`       | `@algomotion/worker`     | The MCP server as a Cloudflare Worker, over Streamable HTTP (ADR 0039).                                                      |
| `evals/`             | —                        | How well models write documents: tasks with checks, references and a runner ([evals/README.md](evals/README.md)).            |
| `conformance/`       | —                        | Language-agnostic JSON fixtures every implementation must pass.                                                              |
| `docs/adr/`          | —                        | Architecture decision records. Read these before changing the design.                                                        |

Workspace packages expose their TypeScript sources through the `@algomotion/source` export condition. The playground, Vitest and the type checker use it, so nothing needs to be built before development or tests. Published consumers get `dist/`.

## Commands

Run from the repository root.

| Command                                       | Purpose                                                                         |
| --------------------------------------------- | ------------------------------------------------------------------------------- |
| `npm run dev`                                 | Start the playground dev server                                                 |
| `npm run build`                               | Type-check and build every workspace                                            |
| `npm run typecheck`                           | Type-check every project (`vue-tsc --build`)                                    |
| `npm run lint` / `lint:fix`                   | ESLint                                                                          |
| `npm run format` / `format:check`             | Prettier                                                                        |
| `npm test` / `test:watch` / `test:coverage`   | Unit tests for all workspaces (Vitest)                                          |
| `npm run test:e2e`                            | Playwright tests against the production builds of the playground and the site   |
| `npm run test:typst`                          | The Typst package in the `typst` command (needs Typst 0.15)                     |
| `npm run test:standalone`                     | Build the standalone `algomotion` and compare it with the Node CLI              |
| `npm run test:latex`                          | Compile the LaTeX package's examples and cases (needs TeX Live)                 |
| `npm run test:worker`                         | Build the Worker and test it in workerd, locally                                |
| `npm run check`                               | Typecheck, lint, format check and unit tests (what CI runs, in parallel jobs)   |
| `npm run generate:schema -w @algomotion/spec` | Regenerate `packages/spec/schema/visualization.schema.json`                     |
| `npm run gallery -- out.html [file.json …]`   | Render every frame of fixtures or documents to one page, for review             |
| `npm run generate:fonts`                      | Regenerate the fonts' metrics, outlines and web fonts (ADR 0030)                |
| `npm run build -w @algomotion/typst`          | Build the Typst package's engine bytecode (Node only)                           |
| `npm run build:plugin -w @algomotion/typst`   | Rebuild the Typst plugin; needs rustup and LLVM 23 (ADR 0026)                   |
| `npm run build:standalone -w @algomotion/mcp` | Build the standalone `algomotion` executable; needs rustup (ADR 0027)           |
| `npm run sizes` / `sizes -- --write`          | Build what users download and report its sizes ([docs/sizes.md](docs/sizes.md)) |

The pre-commit hook runs ESLint and Prettier on staged files. Run `npm run check` before pushing.

## Code conventions

- **TypeScript:** strict settings from `tsconfig.base.json`, including `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`. Only erasable syntax: no `enum`, `namespace` or parameter properties. Use string-literal unions instead of enums.
- **Imports:** relative imports inside packages use the `.ts` extension; type-only imports use `import type`.
- **Errors:** functions that can fail on untrusted input return a `Result`; reserve exceptions for programmer errors.
- **Protocol changes:** edit the Zod schemas, regenerate the JSON Schema, and add conformance fixtures for the new behaviour.
- **Naming:** files in `packages/` use kebab-case; Vue components use PascalCase file and component names; variables and functions use camelCase.
- **Comments:** start each module with a short summary of its purpose, document exported functions and types with JSDoc, and explain non-obvious decisions where they are made.

## Adding a structure kind

Kinds are plug-ins (ADR 0012). Use an existing kind of similar shape as the model (`stack` for a linear kind, `tree` or `graph` for node-link kinds).

1. **Protocol:** add `packages/spec/src/kinds/<kind>.ts` exporting a `KindSpec`, register it in `kinds/index.ts`, and add its schemas to `TargetedAction`, `TargetedActionInput`, `StructureDecl` and `StructureDeclInput` in `visualization.ts`. Regenerate the JSON Schema. The protocol is frozen at 1.0 (ADR 0043), so a new kind, action or optional field is a minor version: append it to `PROTOCOL_VERSIONS` in `version.ts`, and add what it adds to `PROTOCOL_FEATURES`, so writers record it. A rename, a removal or a narrowed limit needs 2.0 (ADR 0021).
2. **Engine:** add the reducer in `packages/core/src/kinds/` and the layout in `packages/core/src/layout/`, and register both in `packages/core/src/registry.ts`. The `satisfies` check there fails until the runtime matches the protocol.
3. **Tests:** add conformance fixtures (valid replays with hand-computed states, invalid documents with expected error paths); scene invariants then run on them automatically. Check the result with `npm run gallery`.
4. **Guide:** add `packages/mcp/guide/kinds/<kind>.md` with the declaration, a table row for every action and a complete example. Tests fail until every action is listed and the example validates.
5. **Recipes and evals:** the recorder picks up the new actions by itself; add a recipe if a classic algorithm uses the kind, and an eval task in `evals/` that needs it.

## Adding a theme

Themes are data (ADR 0009, 0030); the painters and the player need no code of their own.

1. **Figure:** an `SvgTheme` in `packages/svg/src/themes/`, added to `themes` in `packages/svg/src/theme.ts`. It names its faces (`fontMetrics`, `fonts`), the TeX families of its text (`tex`), and paints its `background` if its paper is dark.
2. **Fonts:** a face the bundle lacks goes into `scripts/font-sources.ts`, `scripts/fonts.ts` (metrics and outlines) and `scripts/web-fonts.ts` (the player's WOFF2), from a pinned file under the SIL Open Font License whose Reserved Font Names, if any, are not the name the subsets carry. Run `npm run generate:fonts` and review the diff.
3. **Chrome:** its `--algo-*` values in `chromeThemes` (`packages/elements/src/chrome.ts`); a theme without them does not compile.
4. **Names:** the playground's Theme menu (`apps/playground/src/App.vue`) and the theme lists of the READMEs.
5. **Tests** pick it up from `themes`: contrast, the colour-independent cues, SVG, TikZ, Typst and LaTeX, and the axe scan. Look at it with the contact sheet of every kind in the browser or `npm run gallery`.

## Adding an algorithm

Every algorithm, and every operation of a data structure, is a module of the registry in `@algomotion/recipes` (ADR 0019, ADR 0022). MCP, the command line and the playground read the registry, so a module needs no other changes.

1. **Module:** add `packages/recipes/src/algorithms/<topic>/<id>.ts` and export the module made by `defineAlgorithm`:
   - a kebab-case `id`, a `title`, a `topic`, a one-sentence `summary`, the title and summary in English and Simplified Chinese (`{ en, zh }`, ADR 0045);
   - a Zod `input` schema, and `examples`, the first being the default in menus and the input of a run without one. Lists, graphs and operations take their notations through `listField`, `Graph` and `defineStructure` (ADR 0032). If the input has only one field a run needs, name it `main`, so the input may be that field alone;
   - its `code` in pseudocode (CLRS conventions, indices from 0, our own words), Python, C++, Java and JavaScript ([ADR 0048](docs/adr/0048-more-languages.md)). Use the same markers on corresponding lines, `# @name` in Python and `// @name` elsewhere. Use four spaces per block and at most 120 UTF-16 code units per displayed line;
   - `run(input, trace)`, which declares structures with `trace.add` and starts every step with `trace.step(anchor, narration)`. Every narration, section title and label is written in both languages side by side, `{ en: …, zh: … }` over the same values; Chinese follows the terms of the Chinese edition of CLRS. Narrations name values, not the syntax of either language. Throw a `RangeError` for an input the module cannot show.

   A data structure goes in `packages/recipes/src/structures/<name>/`, with `defineStructure`: a model, `start`, `describe`, `declare` and one entry per operation (ADR 0018).

2. **Registry:** add the module to `algorithms` in `packages/recipes/src/registry.ts`, next to its topic.
3. **Tests:** `tests/registry.spec.ts` checks every module (examples, anchors, narrations, step names, determinism), and `tests/zh-coverage.spec.ts` and `tests/zh-sources.spec.ts` check its Chinese. Add the module's own test against an independent reference implementation, and property tests in the file of its topic under `tests/properties/`.
4. **Look at it:** open it in the playground, in both languages.

## Tests

- Unit tests live in each workspace's `tests/` directory as `*.spec.ts`.
- Type-level behaviour is tested with `expectTypeOf`; those assertions are enforced by `npm run typecheck`, not by Vitest.
- Behaviour that other implementations must match belongs in `conformance/` as JSON fixtures (see its README).
- E2E tests live in `apps/playground/tests/e2e/` and `apps/site/tests/e2e/`, and run against production builds: the playground, the standalone `<algo-player>` bundle in a plain page, and the site, on a desktop and a phone. The site's tests open its pages and crafted share links, and fail on any script they run, any element they add, and any violation of the page's Content Security Policy. They check what the player draws against the engine's scene for each frame, fail on any console error, and scan for accessibility problems with axe. Run them with `npm run test:e2e`; to use a Chromium that is already installed, set `PLAYWRIGHT_CHROMIUM=/path/to/chromium`.
- The Typst package's tests in `packages/typst/tests/typst/` compile its examples and call its functions with the `typst` command, so they run apart from `npm run check`: `npm run test:typst`. Run them when the package, its plugin or the engine's output changes. The slide decks need polylux and touying, which Typst downloads from Typst Universe the first time; without them, those tests are skipped with the reason.
- The standalone executable's tests in `packages/mcp/tests/standalone/` build it with the Rust toolchain and compare every registry example's figures with the Node CLI's: `npm run test:standalone`. `npm run check` runs its JavaScript in a bare V8 context instead (`tests/standalone-bundle.spec.ts`). Run them when the CLI, the engine's output or `packages/mcp/standalone/` changes.
- The LaTeX package's tests in `packages/latex/tests/latex/` compile its examples and error cases with pdfLaTeX, LuaLaTeX and XeLaTeX through `latexmk`, so they need TeX Live 2024 or later and run apart from `npm run check`: `npm run test:latex`. They call the Node CLI from source, or the executable that `ALGOMOTION_COMMAND` names. Run them when the package, the TikZ painter or the CLI changes.
- The Worker's tests in `apps/worker/tests/local/` build it and run it in Miniflare's local runtime (workerd, from npm), then list and call the tools with the MCP SDK's client over HTTP and check the rate limit: `npm run test:worker`. They need no Cloudflare account and deploy nothing. Run them when the Worker, the HTTP transport or the server's resources change; `npm run check` runs the Worker's unit tests in Node.
- Generative (property-based) tests use fast-check. Most live in `packages/core/tests/properties/` and `packages/recipes/tests/properties/`, one file per topic so that Vitest runs them in parallel, and many recipes' own spec files, `spec`'s share links and `svg`'s painters have some too. They run a few dozen random cases by default; `FUZZ_RUNS` sets how many, and a failure prints the `FUZZ_SEED` that replays it. After a change, run the files of the topics it touches with `FUZZ_RUNS=2000` (`FUZZ_RUNS=2000 npx vitest run <files>`), a few minutes; the whole recipes package takes about 20. Before a release, run everything with `FUZZ_RUNS=5000 npx vitest run`, about an hour on a 10-core machine. Keep a new test file to a topic, so no single file holds the others up.

## Git workflow

- `main` holds stable code. Work on a feature branch and merge only when CI is green. CI runs the static checks, the unit tests in two shards and each app's end-to-end tests as parallel jobs; coverage is the Coverage workflow's, run by hand or weekly.
- Commit messages follow `type(scope): description`, for example `feat(spec): add tree actions`. Types: `feat`, `fix`, `docs`, `test`, `refactor`, `chore`.
- Record architectural changes as a new ADR in `docs/adr/`.

## Releasing

[docs/releasing.md](docs/releasing.md) has the steps: the checks, `node scripts/version.ts` for the versions, the Release files workflow for the archives and executables, and where each part is published and deployed.
