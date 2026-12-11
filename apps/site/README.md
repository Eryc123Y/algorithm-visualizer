# @algomotion/site

The algomotion website, built as static files for Cloudflare Pages or any static host:

- **The documentation** (roadmap 3.4), generated from the registry, so a new module needs no change here (requirement R7):
  - the home page: a playground, where a choice of any module and an input drive the player and every output's snippet (`src/docs/playground*.ts`), the run as a plate of figures, and the catalogue by topic. The address keeps the run (`?algorithm=bfs&input=…`); without script the page shows the default run;
  - `algorithms/`, the catalogue: a card per algorithm and structure, with a thumbnail drawn at build time from its first example at the middle frame (`thumbnailFrame`), in the light and the dark theme, loaded lazily; a filter and the operations under their structure;
  - a page per module, `dijkstra/`, `bst/` and `bst/delete/`: its player on the first example, the names of its steps, and the same run as a snippet for a web page, Typst, LaTeX, the command line, MCP and a share link;
  - `themes/`: one figure in every built-in theme, and how each output picks one;
  - `why/` (roadmap 5.4): what algomotion is for, its differences shown with figures drawn from real runs, a comparison with drawing by hand, Manim and visualization websites, its limits, and three walk-throughs whose runs the unit tests check (`src/docs/why.ts`); the home page links to it from a short section below the outputs (`src/docs/home-why.ts`);
  - `changelog/`, `roadmap/` and `contributing/` (roadmap 5.5), built from the repository's `CHANGELOG.md`, `docs/roadmap.md` and `CONTRIBUTING.md` by a small Markdown renderer (`src/docs/markdown.ts`) that escapes everything and links only http(s) and relative targets;
  - `404.html`.
- **The site in Chinese** (roadmap 5.7 and 5.8), under `zh/` at the same paths: the home page, `why/`, the guide, `algorithms/`, a page per module, `themes/`, `changelog/`, `roadmap/`, `contributing/` and `404.html`. Module titles and summaries come from the registry in Chinese, and the Chinese catalogue finds a module by its English name too. Every figure on a Chinese page is drawn from a run in Chinese (`scripts/draw.ts`), and each module page's snippets ask their output for Chinese. `changelog/` and `roadmap/` keep the repository files' English text under a Chinese note.
  - Layout code is shared. Each page takes its locale and a table of strings typed once for both languages (`src/docs/text/`), so a string missing in Chinese does not compile. The guide's Chinese pages are in `src/docs/guides/zh/`; `tests/unit/zh-guides.spec.ts` holds each to its English page (the same figures and runs, section ids, code blocks word for word, scenes and link targets).
  - The build fails on any English page without a Chinese counterpart, except the share page, which serves every link in the language the link or the reader's browser asks for (`missingCounterparts` in `src/docs/locale.ts`).
  - Pages say `lang="zh-Hans"` and list both versions with `hreflang`; the bar's switch leads to the same page in the other language. Chinese text uses the reader's own CJK fonts behind STIX Two and Inter; no CJK web font is downloaded.

Every page's footer names the repository's version, from the root `package.json`, and the commit it was built from, with that commit's date, as `git log -1` reports it. Built outside a Git checkout, the footer shows the version alone.

- **The share page**, `play/`, which plays share links ([ADR 0040](../../docs/adr/0040-share-links.md), [ADR 0041](../../docs/adr/0041-share-link-limits.md)).

## Building

```sh
npm run build -w @algomotion/site     # writes apps/site/.cloudflare/output/v1/workers/default/assets/
npm run preview -w @algomotion/site   # serves it at http://localhost:4173
```

`vite build` (with `@cloudflare/vite-plugin`) builds the share page and the documentation's script and styles, then runs `scripts/build-pages.ts` to write the pages from the registry, with the asset names from Vite's manifest, and draw the themes' figures with `@algomotion/svg`. Each snippet's input is the shortest form that runs to the example's document (`src/docs/short-input.ts`); the unit tests check every snippet of every module against the registry.

Code blocks are coloured at build time by a small tokenizer per language the site shows (`src/docs/highlight.ts`: HTML, Typst, LaTeX, shell, JSON and an MCP call), written as `tok-*` spans; the playground rebuilds the same spans with DOM calls (`highlight-dom.ts`). Every page preloads the two faces its first screen sets, so the text does not move when they arrive.

Every page sends the same Content Security Policy, in a `<meta>` and in `_headers`: the site's own scripts, styles and fonts only, no connections, and Trusted Types enforced. The pages' links are relative, so the site works at any path. Only `404.html` assumes the root, as Cloudflare Pages serves it for any missing address.

## Real scenes

The home page, the guides and `/why/` show the outputs as they really look (roadmap 5.3): a page of Typst notes, the overlays of a Beamer frame, a terminal session and the player in a conversation. They are files in `public/scenes/`, committed, with `scenes.json` naming each file, its size and its alternative text. Each comes twice: in English, and for the pages under `zh/` in Chinese, from runs asked for in Chinese, with `-zh` in its name and under `zh` in the manifest. `scripts/scenes.ts` makes them all again from the real tools:

```sh
npm run scenes -w @algomotion/site
```

- `notes.svg`: `scenes/notes.typ` compiled by `typst compile --format svg` with the repository's Typst package, whose engine it builds first, so the page uses the same engine as the other scenes.
  `notes-zh.svg` is `scenes/notes-zh.typ`, Chinese notes that set `text.lang`.
- `beamer-1.svg` to `beamer-3.svg`: `scenes/slides.tex`, the very file the Beamer walk-through on `/why/` shows, compiled by `latexmk -pdf -shell-escape` with the LaTeX package and the `algomotion` command from source, then one SVG per page with `pdftocairo -svg`. `beamer-zh-1.svg` to `beamer-zh-3.svg` are `scenes/slides-zh.tex`, a `ctexbeamer` frame with `lang=zh`, compiled with `latexmk -xelatex`.
- `terminal-light.svg` and `terminal-dark.svg`: the commands of `session` run in a fresh folder with the command from source; their output, as printed, is drawn by `src/docs/terminal.ts`, which wraps long lines as a terminal does.
- `chat-light.webp` and `chat-dark.webp`: the MCP server's player page after a real `algomotion_show` call, in the minimal MCP Apps host of the playground's E2E tests (`apps/playground/tests/e2e/mcp-host.ts`), photographed by Playwright at twice the size and compressed with `cwebp`. The conversation around it is plain and carries no product's look.

It needs Typst 0.15 with Noto Serif CJK SC, TeX Live with `latexmk`, XeLaTeX and `ctex`, Poppler's `pdftocairo` and `pdfinfo`, `cwebp` and Playwright's Chromium. Run it after changing the engine's drawing, the packages or the player, and commit what changes. The unit tests check that the files match the manifest and stay under 800 KB together in each language, and that `scenes/slides.tex` and `scenes/slides-zh.tex` are the walk-throughs' files.

## Deploying to Cloudflare

The site is deployed as static assets on Cloudflare Workers, at <https://algomotion.turing2234.com>; `cloudflare.config.ts` in this folder names the Worker and its domain, and `@cloudflare/vite-plugin` emits the Cloudflare Build Output. To deploy:

```sh
cd apps/site && npx cf deploy
```

Cloudflare reads `_headers` from the built assets, so the security headers are sent as on Cloudflare Pages. A copy on another account or host changes the name and domain in `cloudflare.config.ts`, or serves `.cloudflare/output/v1/workers/default/assets/` from any static host.

The site must have an origin of its own, not a path on a shared one (ADR 0041). Then point the MCP server's `ALGOMOTION_SHARE_URL` at its `play/` page.

## Tests

- `npx vitest run --project site`: the catalogue, the snippets (every module's, run back through the registry), the pages, the project pages against the files they are built from, the locale mechanism and the Chinese guide's parity with the English one, the Markdown renderer (with a property test that no input becomes markup), the headers, the share page's wiring and the browser enhancements.
- `npm run test:e2e -w @algomotion/site`: the built site in Chromium, on a desktop and a phone. The tests open the home page, an algorithm's page, a structure's operations, the themes, the project pages, every Chinese page (at 375 px, with axe in light and dark, and the language switch both ways) and crafted share links. They fail on any console error, page error, dialog or Content Security Policy violation, and scan each page with axe in light and dark.
