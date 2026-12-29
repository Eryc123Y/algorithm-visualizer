# Download sizes

What users download, measured by `npm run sizes` (roadmap 4.4). Run `npm run sizes -- --write` to rebuild everything and update the table below; `-- --no-build` measures what is already built.

Raw is the size on disk. gzip and brotli are what a server that compresses sends, each file compressed on its own; fonts (`.woff2`), WebAssembly bytecode and the executable are already dense, so they shrink less. The CDN and the docs site serve brotli or gzip to browsers that ask for it.

<!-- sizes:start -->

Measured on 2026-12-29 at commit `8f9387e` with local changes, with Node 24.24.0; gzip at level 9 and brotli at quality 11, each file on its own.

| Download                         | Files |      Raw |     gzip |   brotli | What it is                                                                                  |
| -------------------------------- | ----: | -------: | -------: | -------: | ------------------------------------------------------------------------------------------- |
| CDN `algomotion-player.js`       |     1 | 413.1 kB | 124.9 kB | 107.0 kB | the `<algo-player>` element with Lit and the engine, as a `<script type="module">` loads it |
| CDN `algomotion-recipes.js`      |     1 |  1.02 MB | 254.7 kB | 191.1 kB | the registry, loaded on first use of `algorithm` (ADR 0032)                                 |
| CDN `fonts/`                     |    30 | 817.8 kB | 818.6 kB | 817.8 kB | every theme’s web fonts; a player loads only its theme’s                                    |
| `@algomotion/elements` in an app |     1 | 411.4 kB | 124.8 kB | 107.1 kB | the `define` entry minified by Vite, without the registry chunk                             |
| … its registry chunk             |     1 |  1.02 MB | 254.7 kB | 191.3 kB | the same, the registry loaded on first use                                                  |
| Typst `plugin.wasm`              |     1 |  1.21 MB | 417.8 kB | 330.0 kB | QuickJS in WebAssembly, as committed (ADR 0026)                                             |
| Typst `engine.bc`                |     1 |  2.18 MB | 743.4 kB | 606.7 kB | the engine as QuickJS bytecode                                                              |
| Typst package                    |     8 |  3.53 MB |  1.20 MB | 967.2 kB | everything in `packages/typst/package/`                                                     |
| LaTeX package                    |     4 | 108.4 kB |  34.7 kB |  29.2 kB | everything in `packages/latex/package/`                                                     |
| Worker `index.js`                |     1 |  2.61 MB | 722.9 kB | 491.6 kB | the MCP server with the guide and player page (ADR 0039)                                    |
| Standalone `algomotion`          |     1 |  3.78 MB |  1.46 MB |  1.17 MB | the CLI for darwin-arm64 (ADR 0027)                                                         |
| Site scripts and styles          |     9 |  1.53 MB | 407.3 kB | 322.2 kB | `.js` and `.css` under `apps/site/.cloudflare/output/v1/workers/default/assets/`            |
| Site pages                       |   377 |  5.10 MB |  1.41 MB |  1.14 MB | `.html` under `apps/site/.cloudflare/output/v1/workers/default/assets/`                     |
| Site, everything                 |  2614 | 47.57 MB | 10.07 MB |  8.58 MB | all built site assets, fonts and images included                                            |

<!-- sizes:end -->

## Notes

- The Worker must stay within Cloudflare's 3 MB compressed limit on the free plan (10 MB on paid plans); its row is the number to watch.
- The standalone executable is built for the platform that ran the script.
- The CDN files are minified (#134), as an app's bundler would ship them, and each has a source map next to it (`.js.map`, not counted above), which browsers fetch only with the developer tools open. Before, Vite's library mode kept their whitespace, and they were a quarter larger raw: 461 kB and 478 kB.
