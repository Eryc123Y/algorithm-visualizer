# Releasing

How a release of algomotion goes out: the checks, the versions, the files, and where each is published. A release publishes to npm, the GitHub releases page, Typst Universe and CTAN, and redeploys the site and the Worker. Publishing needs the owner's accounts (`CLAUDE.md`); everything before it can be prepared in a pull request.

## 1. Check

On an up-to-date `main`, with nothing left open for the release in [the roadmap](roadmap.md):

```sh
npm ci
npm run check
npm run build
npm run test:e2e
npm run test:typst
npm run test:latex
npm run build:standalone -w @algomotion/mcp && npm run test:standalone
npm run test:worker
```

- Run every test deep with `FUZZ_RUNS=5000 npx vitest run`, about an hour on a 10-core machine.
- Remeasure the bundles with `npm run sizes -- --write`, and commit `docs/sizes.md` if they moved.
- Look at the figures with `npm run gallery`, in both languages.

## 2. Versions

The npm packages share one version, and the Typst and the LaTeX package each have their own (ADR 0021). One command sets them everywhere the repository writes them. `scripts/versions.spec.ts` fails if any place disagrees.

```sh
node scripts/version.ts --npm <version> --typst <version> --latex <version>
```

Then, in the same pull request:

- **Lock file.** Set the root package's version in `package-lock.json`, or run `npm install --package-lock-only`.
- **Changelog.** Turn `## Unreleased` in `CHANGELOG.md` into `## <version> (date)`, with a sentence on the release.
- **Words.** Update what the docs say about where to get each output: the status sections of `README.md` and `README.zh-CN.md`, and the guide's install notes in both languages (`apps/site/src/docs/guides/`, `start`, `web`, `typst` and `latex`).
  - Once the Typst package is on Universe, imports change from `@local/algomotion` to `@preview/algomotion`.
  - Delete the "Not on Typst Universe yet" note at the top of `packages/typst/package/README.md`, which is the package's page on Typst Universe.
  - Once the LaTeX package is on CTAN, the install steps change too.
- **Roadmap.** Tick the release in `docs/roadmap.md`.

Merge it, then tag the merge commit: `git tag v<version> && git push origin v<version>`.

## 3. Files

The tag starts the **Release files** workflow (`.github/workflows/release.yml`). It builds the standalone `algomotion` command for macOS (arm64 and x64), Linux (x64 and arm64) and Windows (x64), and runs each once. It also packs two archives with `scripts/release-assets.sh`:

- `algomotion-typst-<version>.zip`: the Typst package, in the layout of a local package directory;
- `algomotion-player-<version>.zip`: the player's files, to host.

The tag also starts the **CTAN** workflow (`.github/workflows/ctan.yml`), which pull requests that change the LaTeX package or the engine run too. `scripts/ctan.sh` builds the manual, `algomotion-doc.pdf`, whose figures the package draws, and packs `algomotion-latex.zip`: one folder, `algomotion/`, with `algomotion.sty`, `README.md`, `LICENSE`, the manual and its source, as CTAN takes it. It then checks the folder with CTAN's [pkgcheck](https://ctan.org/pkg/pkgcheck), which reports nothing. The archive is the run's `ctan` artifact. Locally, after `npm ci`, `scripts/ctan.sh` needs latexmk, LuaLaTeX and pkgcheck (or `--no-check`).

Every file that bundles other people's software carries `THIRD-PARTY-NOTICES.md`: the standalone archives (with the fonts' `OFL.txt`), the Typst package, and the player's files, whose build writes it next to them. The MCP server's player page, which hosts receive alone, carries the notices of what it bundles in a comment at its end. The Typst package's copy must equal the root file; the packing scripts stop if it does not. A bundle that contains an npm package the notices do not name fails to build, and `scripts/third-party.spec.ts` checks the crates and the copyright lines.

The files are the run's artifacts. Download them from the run's page, or with `gh run download`. The same archives build locally with `npm run build && scripts/release-assets.sh`, into `release/`.

The tag also starts the **Typst Universe** workflow (`.github/workflows/typst-universe.yml`), which pull requests that change the Typst package or the engine run too. It compiles the README's examples with the oldest Typst the manifest allows, importing `@preview/algomotion`; in CI an example that cannot load another package, such as touying, fails instead of being skipped. Then `scripts/typst-universe.sh` lays the package out as a submission adds it, `packages/preview/algomotion/<version>/`, and checks it with Typst's linter, [typst-package-check](https://github.com/typst/package-check). Every diagnostic fails the check but the size warnings of `plugin.wasm` and `engine.bc`. A pull request checks offline; the tag and a run by hand also fetch the manifest's `homepage` and `repository`, as Typst Universe's own check does. The layout is the run's `typst-universe` artifact. Locally, after `npm ci`, `scripts/typst-universe.sh [dir]` builds `engine.bc` from the checkout, lays the package out in `dir`, `release/universe/` by default, and checks it with `typst-package-check` from PATH, or with its Docker image.

## 4. Publish (owner)

- **npm.** Run `scripts/publish.sh`. It builds from clean and publishes the nine libraries in dependency order. A prerelease goes under its own tag, such as `alpha`; a release goes under `latest`. npm asks to authenticate each package in the browser.
- **GitHub.** Make a release from the tag with the files of step 3, and notes taken from the changelog. Mark it as a prerelease only for one.
- **Typst Universe.** Fork [typst/packages](https://github.com/typst/packages), with a [sparse checkout](https://github.com/typst/packages/blob/main/docs/tips.md#sparse-checkout-of-the-repository) of `packages/preview/algomotion`. From a checkout of the tag, after `npm ci`, run `scripts/typst-universe.sh <your clone>`: it builds the engine, lays the package out in the clone and checks it there, and leaves a version already there alone unless given `--replace`. Or copy the `typst-universe` artifact's `packages/` into the clone. Commit it, and open a pull request named `algomotion:<version>`, with the repository's template. For the first version, its notes can say:
  - **Description.** Draw step-by-step figures of algorithms and data structures: name an algorithm of the registry and its input, or pass a document, pick a step, and get the SVG figure the player and `algomotion export` draw, in notes, series and slides (polylux and touying), in nine themes and in English or Chinese.
  - **Name.** A neologism of "algorithm" and "motion"; it is also the name of the project, its npm packages and its LaTeX package.
  - **Size.** Two files are large, and both are needed to draw: `plugin.wasm` (1.2 MB, about 420 kB compressed) is QuickJS-ng compiled to WebAssembly, the JavaScript interpreter the plugin runs, as in jogs and ctxjs; `engine.bc` (2.2 MB, about 745 kB compressed) is algomotion's engine as QuickJS bytecode. `docs/sizes.md` in the repository has the measures.
  - **Licences.** `plugin.wasm` contains QuickJS-ng, its Rust bindings and wasi-libc, and `engine.bc` contains Zod, all under permissive licences; `THIRD-PARTY-NOTICES.md` in the package names them and carries their notices.
  - **Fonts.** The package ships no font files. The engine draws the figures' text as outlines of the bundled fonts, so a figure looks the same everywhere; those outlines are under the OFL, hence `GPL-3.0-or-later AND OFL-1.1`, and the README's Licence section says which part each licence covers.
  - **Checks.** `typst-package-check` reports only the size warnings of `plugin.wasm` and `engine.bc`. The README's examples compile with Typst 0.15.0, the manifest's `compiler`.
  - **The homepage URL and bot protection.** Typst Universe's check fetches every manifest URL (`homepage` and `repository`) from a server, without a browser's headers. Because `turing2234.com` keeps Cloudflare Bot Fight Mode (`fight_mode: true`) enabled, GitHub runners receive 403 on `https://algomotion.turing2234.com` (`manifest/package/homepage/private`). `packages/typst/package/typst.toml` therefore omits `homepage`, keeps `repository`, and links the website from `packages/typst/package/README.md`. Before submitting, run the Typst Universe workflow by hand to confirm `typst-package-check` passes online.
- **CTAN.** Upload the `ctan` artifact's `algomotion-latex.zip` at [ctan.org/upload](https://ctan.org/upload); once CTAN indexes the package, remove the "not on CTAN yet" install notes from `README.md`, `README.zh-CN.md`, `packages/tikz/README.md` and the LaTeX guide. The form can say:
  - **Name** `algomotion`; **version** the one in `\ProvidesExplPackage` of `algomotion.sty`, with its date.
  - **Summary.** Step-by-step figures of algorithms and data structures, drawn with TikZ.
  - **Description.** Name an algorithm, give it your input and pick a step, and the package draws that step as a TikZ figure in the document's fonts; it also draws documents in the algomotion format. In Beamer, a figure steps through the run as overlays. 170 algorithms and data structures, nine themes, English and Chinese.
  - **Licence** GNU General Public License, version 3 or later. **Home page** <https://algomotion.turing2234.com>; **repository** <https://github.com/Eryc123Y/algorithm-visualizer>; **bug tracker** its issues.
  - **Notes to the CTAN team.** The package runs an external program, `algomotion`, through shell escape, as minted runs Pygments; it comes from npm (`@algomotion/mcp`) or as a standalone executable from the GitHub releases. Figures are cached, so a document with its cache compiles without shell escape. The manual was built that way; its source needs the command and `-shell-escape` to build again.
  - **CTAN path.** `/graphics/pgf/contrib/algomotion`, where the CTAN team puts packages that draw with TikZ.
  - **Publish npm first.** The README and the manual send users to `npm install -g @algomotion/mcp` and to the release's files by name, and the CTAN team tries both. Check `npm view @algomotion/mcp dist-tags` shows the release under `latest` before uploading. If the release workflow's file names change, change the tables in the package's README and manual too.
  - **Author and uploader.** List `Yang Xingyu` as the author (matching `algomotion-doc.tex` and `packages/latex/package/README.md`), and use the owner's name and email for the uploader fields.

## 5. Deploy

Deploy from a checkout of the tag, with `npx cf auth login` done once:

```sh
(cd apps/site && npx cf deploy)
(cd apps/worker && npx cf deploy --mode custom-domain)
```

The Worker's `custom-domain` mode adds this project's domain (`algomotion-mcp.turing2234.com`). Because Vite's default build mode is `production`, the default `npx cf deploy` deploys to `workers.dev` without claiming the custom domain, as the Deploy to Cloudflare button does.

Then check the live site's footer version and a share link, and connect the hosted MCP server once, for example with `claude mcp add --transport http algomotion https://algomotion-mcp.turing2234.com/mcp`.
