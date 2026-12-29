# Changelog

All notable changes to algomotion, newest first. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the packages follow [Semantic Versioning](https://semver.org/). Numbers such as (#14) are the pull requests on GitHub; the [roadmap](docs/roadmap.md) says what each phase set out to do.

## Unreleased

## 1.1.0 (2026-12-30)

The `1.1.0` release expands the registry to 170 modules in five code languages, extends the protocol through `1.3` with B+ trees, skip lists and cross-structure links, adds a plugin contract for third-party structure kinds, and ships `@algomotion/a2ui` as the ninth library package. All nine npm packages, the Typst package, the LaTeX package and the GitHub release share version `1.1.0`.

### Added

- **Five code languages across all 170 modules** ([ADR 0048](docs/adr/0048-more-languages.md), #188, #189, #190, #191, #192, #193, #194, #195): C++, Java and JavaScript listings alongside pseudocode and Python, with per-step line anchors verified across every language.
- **More data structures and operations:** treap and splay tree (#180), binomial and pairing heaps (#181), segment tree and Fenwick tree (#182), LRU cache (#183), B+ tree in protocol `1.1` ([ADR 0046](docs/adr/0046-b-plus-tree.md), #184, #185), and skip list (`skipList` kind) in protocol `1.2` ([ADR 0047](docs/adr/0047-skip-list-kind.md), #186, #187).
- **Cross-structure links** in protocol `1.3` ([ADR 0049](docs/adr/0049-cross-structure-links.md), #197): a `links` layer with obstacle-aware routing and dashed visual/accessible encoding across SVG, TikZ, `<algo-player>`, Typst and MCP, used by `lru-cache` and `fibonacci-heap`.
- **Third-party structure kinds** ([ADR 0050](docs/adr/0050-third-party-structure-kinds.md), #198): namespaced `CustomKindSpec`, `StructureKindPlugin` and `createPluginRegistry` with sandboxed scene validation, safe fallback rendering, and integration across `<algo-player>`, SVG and TikZ.
- **`@algomotion/a2ui` adapter** ([ADR 0051](docs/adr/0051-a2ui-adapter.md), #199): pure ES2022 adapter bridging documents, registry runs and step selectors to deterministic A2UI v1.0 Basic and `AlgoMotionPlayer` catalogs with pure action dispatch and canonical JSONL serialization.

### Changed

- **LaTeX:** the package's README and manual say where to get the `algomotion` program: the standalone executable from the GitHub releases, with the file for each platform, or npm. The CTAN team asked for it. They also say what the Linux executables need (glibc 2.35), how to write a path in `command=`, what macOS asks of an unsigned download, and what to do when the program and the package are of different releases (#177, #178, #196).
- **Typst manifest:** sets `authors = ["EY2234 <@Eryc123Y>"]` and moves the website link into `README.md` so Typst Universe's automated checker passes without hitting Cloudflare bot protection on the homepage URL.

## 1.0.0 (2026-11-23)

The first stable release. The eight npm packages are published as `1.0.0` under the `latest` tag, and the GitHub release carries the standalone `algomotion` command for macOS (arm64 and x64), Linux (x64 and arm64) and Windows (x64), the Typst and LaTeX packages and the player's files. The LaTeX package goes to CTAN; Typst Universe follows later. Everything since `1.0.0-alpha.1` is in it, Chinese above all (#176).

### Added

- Chinese in the product ([ADR 0045](docs/adr/0045-chinese-in-the-product.md), #159): a document is in one language, recipes write every text in both side by side, and every output takes a locale.
  - The player's controls, the layout's own words and an algorithm's run follow the page's `lang`, and share links carry a `lang` (#160).
  - The command line's `--lang`, MCP's `locale`, Typst's `lang` (following `text.lang` by default), LaTeX's `lang` key, and TikZ through the figure options (#161).
  - Every module's title, summary, narration, sections and labels in Simplified Chinese, with a test that reads the sources so no narration stays in one language (#162).
  - The site's module pages and catalogue in Chinese under `/zh/`: every figure on a Chinese page is drawn from a run in Chinese, the catalogue can be searched by the English names too, and each page's snippets ask their output for Chinese (#163).
  - The real scenes on the Chinese pages in Chinese: Typst notes that set `text.lang`, a `ctexbeamer` frame, a terminal session with `--lang zh` and a conversation that asks for Chinese (#164).
- Release preparation (#165): `node scripts/version.ts` sets every version the repository writes, but for the lock file, which `npm install --package-lock-only` updates, and a test keeps them in step; the Release files workflow builds the standalone `algomotion` command for macOS (arm64 and x64), Linux (x64 and arm64) and Windows (x64), runs each once, and packs the Typst, LaTeX and player archives; `docs/releasing.md` has the steps.
- A README for every published package (#167).
- Ready for CTAN (#174): the LaTeX package has a manual, `algomotion-doc.tex`, whose figures the package draws; `scripts/ctan.sh` builds it and packs `algomotion-latex.zip` as CTAN takes it, with the manual and its source, and CTAN's pkgcheck finds nothing to report; the CTAN workflow does both on pull requests that change the package and on a version tag. The package's README links the repository's files at the release's tag and names where to report problems.
- Third-party notices (#173): `THIRD-PARTY-NOTICES.md` names the software of others that the distributed files contain, such as QuickJS-ng and the Rust crates in the Typst plugin and the standalone command, wasi-libc, Zod, Lit and the MCP Apps SDK, and carries their licences. It goes with the Typst package, the standalone archives (with the fonts' `OFL.txt`) and the player's files (`dist/cdn/` of `@algomotion/elements`), and the MCP server's player page carries the notices of what it bundles in a comment, since hosts receive it alone. A bundle that contains an npm package the notices leave out fails to build, and a test checks the crates and the copyright lines.
- Ready for Typst Universe (#172): a test compiles every example of the Typst package's README with the package installed as `@preview/algomotion`, and checks its signatures against `lib.typ`; `scripts/typst-universe.sh` lays the package out as a submission adds it and runs Typst's linter, typst-package-check, on it; the Typst Universe workflow does both on pull requests that change the package and on a version tag, with the oldest Typst the manifest allows. `docs/releasing.md` has the submission's steps and notes.

### Changed

- The site's drafting redesign: grid paper, ink-blue frames, red annotations and IBM Plex on every page, and a home page whose run scrolls by beside a pinned sheet (#157); catalogue thumbnails that flip through their run on hover, page transitions, and the share page in the same finish (#158).
- Releases are packed from clean builds, without build leftovers (#154), and the site's copy was reviewed in both languages, with install steps for the alpha (#155).
- The root package, whose version the site's footer shows, and the MCP server report the packages' version, `1.0.0-alpha.1`; they said `0.1.0` and `0.0.0` (#165).
- The Worker's custom domain moves to its `production` environment, so the Deploy to Cloudflare button deploys a copy anywhere (#165). `@algomotion/elements` names the fonts' licence beside the GPL (#165).
- The shared property suite (`recipe-properties.ts`) also runs each recipe's random inputs in Chinese, and checks that every step points at a line in every language; the BST and the heaps join the shared suite, and four more structures get ADR 0018's checks (#166).
- The Typst package's manifest describes it in the imperative, as Typst Universe asks, and names the fonts' licence beside the GPL (`GPL-3.0-or-later AND OFL-1.1`); its README links the examples at the release's tag and moves the install from a checkout to a section of its own (#172).
- Development needs Node.js 22.22.2 or later in the 22 line, 24.15 in the 24 line, or 26: the scripts and tests run TypeScript without a flag, which needs 22.18, and the locked dev dependencies ask for the rest. The stated minimum was 22.12, on which the scripts did not run (#175).
- Faster tests: the recipes' property tests are split by topic and the Typst plugin's themes shared out, so they run in parallel; the unit tests take about a minute instead of almost three, and the deep runs before a release about an hour instead of over three (#169). CI runs as parallel jobs, about 6.5 minutes instead of 13.5, and coverage moves to a workflow of its own, by hand or weekly (#170).

## 1.0.0-alpha.1 (2026-11-14)

The first public release, for trying out and feedback. The eight npm packages (`@algomotion/spec`, `fonts`, `core`, `svg`, `tikz`, `recipes`, `elements` and `mcp`) are published with the `alpha` tag, and the GitHub release carries the CDN bundle, the Typst and LaTeX packages and the standalone executable. Typst Universe and CTAN wait for 1.0. Names and options may still change before 1.0; the protocol is frozen at 1.0 (ADR 0043).

### Release (2026-11-14)

#### Added

- The licence: GNU General Public License, version 3 or later, in `LICENSE` and in every package. The bundled fonts keep the SIL Open Font License.
- The logo, a flipbook of frames with the front one playing, in `docs/brand/`, the site's bar and its favicon.
- A README in Chinese, `README.zh-CN.md`, and a README that opens with what algomotion draws, its status and a quick start.

#### Changed

- Every package is version `1.0.0-alpha.1` and depends on the others at that version; the eight libraries are no longer private.

### Phase 5: a site worth visiting (2026-11-14)

#### Added

- The site in Simplified Chinese under `/zh/`: the home page, `/why/`, the guide, the catalogue, the themes, the project pages and the 404 page, with a language switch, `hreflang`, the reader's own CJK fonts, and a build that fails on any English page without a Chinese counterpart (#152).
- Real scenes of the outputs: a page of Typst notes, the overlays of a Beamer frame, a terminal session and the player in a conversation, each remade from the real tools by `npm run scenes`, on the home page's output tabs, the guides and `/why/` (#148).
- A gallery for `/algorithms/`: a thumbnail of each module in the light and the dark theme, loaded lazily (#145).
- A playground in the home page's hero: pick an algorithm, edit its input, and the player and the snippets for every output follow (#143).
- `/why/`: what algomotion is for, what makes it different, a comparison with drawing by hand, Manim and visualization websites, its limits, and three walk-throughs; linked from the bar and from a short section on the home page (#146).
- A changelog, a roadmap page and a contributing page on the site, built from this file, `docs/roadmap.md` and `CONTRIBUTING.md`; the version and the commit in every page's footer; issue forms and a pull request template (#144).
- The site's redesign: a home page with a live player, a plate of figures and every output in tabs; a guide of ten pages; `/algorithms/` by topic; a neutral dark theme and a placeholder logo (#140, #141).
- Phase 5 in the roadmap.

#### Changed

- Tests for `content.ts` in the player, and notes on CI for a public repository (#139).

### Phase 4: release 1.0, before publishing (2026-11-12 to 2026-11-13)

#### Changed

- The project is named algomotion ([ADR 0044](docs/adr/0044-the-name-algomotion.md), #135). Packages, commands, MCP tools, the Typst and LaTeX packages, the CDN files, the environment variables, the schema id and the Worker were renamed from algoviz (#136).
- The protocol is frozen at 1.0 ([ADR 0043](docs/adr/0043-protocol-1-0.md), #130): 1.0 is 0.9 as it stood, and 0.x documents are read as 1.0 with an `UPGRADED_VERSION` warning (#133).
- The CDN bundle is minified, with source maps (#134).

#### Added

- Evals for root lists, `btree`, list `move`, array patterns, `plane` and the priority queue in the side panel; `npm run sizes` and the measured sizes in `docs/sizes.md` (#132).
- The release check: every property test at `FUZZ_RUNS=5000`, the full E2E suites, and the Typst, LaTeX, standalone and Worker tests; the READMEs, CONTRIBUTING and the MCP server's texts caught up with the code (#137).
- The site and the Worker deployed, with share links pointing at the site (#138).

### Phase 3: remote MCP and sharing (2026-11-12)

#### Added

- Streamable HTTP for the MCP server, next to stdio ([ADR 0039](docs/adr/0039-http-transport.md), #121, #123).
- `apps/worker`: the MCP server as a stateless, rate-limited Cloudflare Worker, with a "Deploy to Cloudflare" button (#124, #131).
- Share links: a player page that reads a compressed document, or an algorithm and its input, from the URL fragment, and MCP tools that return the link ([ADR 0040](docs/adr/0040-share-links.md), [ADR 0041](docs/adr/0041-share-link-limits.md), #122, #125, #126).
- The documentation site, generated from the registry: a page per module with its player, step names and snippets, the catalogue by topic, and the themes (#127).

### Phase 2: CLRS coverage (2026-11-12)

#### Added

- Structure additions to draw them: root order, `NIL` pointers, several notes per node, edge marks and root-list links in `tree` ([ADR 0034](docs/adr/0034-tree-additions.md), #65, #67); the `btree` kind (#72, #75); `move` in `linkedList` (#76, #80); pattern alignment in `array` (#77, #82); the `plane` kind for geometry (#78, #84).
- Registry modules for most of CLRS, each tested against an independent reference implementation:
  - foundations: Strassen (#87), recursion trees (#89), random permutation (#106);
  - sorting and order statistics: randomized quicksort (#108), radix sort (#109), bucket sort (#110), randomized select (#111), select (#112);
  - data structures: stack, queue and linked-list operations (#114), quadratic probing and double hashing (#113), red–black insert and delete (#68);
  - design and analysis: rod cutting (#115), matrix-chain multiplication (#116), optimal BST (#117), activity selection (#118), Huffman codes (#74), offline caching (#119), dynamic tables and the binary counter (#120);
  - advanced data structures: order-statistic tree (#69), interval tree (#70), B-tree (#79), Fibonacci heap (#71);
  - graphs: strongly connected components (#86), DAG shortest paths (#88), transitive closure (#91), Johnson (#92), Edmonds–Karp (#93), bipartite matching (#94), Hopcroft–Karp (#95), Gale–Shapley (#96), the Hungarian algorithm (#97);
  - selected topics: move-to-front (#81), LUP decomposition (#98), FFT (#99), Euclid (#100), modular exponentiation (#101), string matching (#83), suffix array (#102), approximate vertex cover (#103), TSP tour (#104) and set cover (#107), and computational geometry (#85).

#### Fixed

- Table arrows join only cells that touch, a point's label keeps clear of pointer badges, and Edmonds–Karp lays its network out left to right ([ADR 0042](docs/adr/0042-arrows-and-badges-clear-of-text.md), #128, #129).
- Tree notes kept clear of the edges at their node (#90); graph layouts whose every node is placed by hand may overlap without failing the property tests (#105).

### Phase 1: static output and packages (2026-11-08 to 2026-11-12)

#### Added

- `@algomotion/fonts`: layout measures text with real glyph widths, and standalone SVG draws text as outlines ([ADR 0024](docs/adr/0024-text-measurement-and-fonts.md), #29 to #32).
- `algomotion export`: SVG files of any steps, by name, range or all ([ADR 0025](docs/adr/0025-exporting-figures.md), #34, #35).
- The Typst package, with the engine in QuickJS-ng inside a WebAssembly plugin ([ADR 0026](docs/adr/0026-typst-package.md), #36 to #38).
- The LaTeX package, a TikZ painter and a standalone `algomotion` executable ([ADR 0027](docs/adr/0027-latex-package.md), #39 to #42).
- Slides: one overlay per step in Beamer, polylux and Touying ([ADR 0028](docs/adr/0028-slides.md), #43, #44).
- Auxiliary structures beside the main one: side placement, the `priorityQueue` kind and the heap view of `array`, used by the recipes ([ADR 0029](docs/adr/0029-auxiliary-structures.md), #45 to #49).
- Nine built-in themes across every output, and the player's chrome per theme ([ADR 0030](docs/adr/0030-built-in-themes.md), #51, #53 to #55).
- An algorithm and its input everywhere: notations for lists, graphs and operations in every output, the player's `algorithm` and `input` attributes, after the requirements set the lowest cost of use as a goal ([ADR 0032](docs/adr/0032-algorithm-and-input.md), #50, #60 to #63).

#### Changed

- Slide figures fill the frame's width and a share of its height ([ADR 0033](docs/adr/0033-slide-figures-fill-the-frame.md), #64, #66).

#### Fixed

- Text clear of lines, pointer bands, the heap's sorted part and radii in the chrome ([ADR 0031](docs/adr/0031-painter-fixes.md), #56 to #59); the queue badge's width (#33).

### Phase 0: foundations (2026-11-07 to 2026-11-08)

#### Added

- The requirements and the roadmap (#12), and the ADRs of Phase 0 (#13).
- Protocol versions as `"major.minor"` ([ADR 0021](docs/adr/0021-protocol-versioning.md), #14).
- Step names and sections, with selectors in every output and marks on the player's timeline ([ADR 0020](docs/adr/0020-step-names-and-sections.md), #15, #16).
- Sources in two languages, pseudocode in CLRS conventions and Python, with a language switch in the player ([ADR 0017](docs/adr/0017-multi-language-source.md), #17, #18).
- The algorithm registry, read by MCP, the command line and the playground ([ADR 0019](docs/adr/0019-algorithm-registry.md), [ADR 0022](docs/adr/0022-registry-details.md), #19 to #22), and every earlier recipe moved into it ([ADR 0023](docs/adr/0023-remaining-modules.md), #23 to #28).

### Before the roadmap (2026-10-06 to 2026-10-26)

#### Added

- The first architecture decision records, the protocol package, the timeline engine, layout to scenes, the SVG painter and the `<algo-player>` element, committed before pull requests were used.
- Undergraduate data structures, node-link layouts and the first algorithm recipes (#8).
- The MCP server and MCP App for documents written by models, the evals, and generative and E2E tests (#9).
- Python highlighting in the player, and BST and binary heap operations from a given state (#11).

#### Security

- zod upgraded to 4.6.7 for a memory exhaustion advisory (#10).
