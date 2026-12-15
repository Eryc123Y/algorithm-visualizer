# 0048. Recipes add C++, Java and JavaScript

## Status

Accepted

## Context

R4 and [ADR 0017](0017-multi-language-source.md) gave every recipe two ways to read the same run. After 1.0 a reader should also be able to follow a course in C++, Java or JavaScript, switching at the current step. The teaching language (English or Simplified Chinese, ADR 0045) is independent of this choice.

The protocol stays at `'1.2'`. In `packages/spec/src/common.ts`, `LIMITS.sources` is 8 and `Language` accepts `/^[a-z0-9+#-]{1,32}$/`. Five distinct entries fit. Keep the 20,000 character limit per source, including joined operations. Single `source` with `meta.line`, anchored `sources` with `meta.at`, version selection, schema, saved documents and conformance fixtures stay as they are. Five is a registry guarantee only.

Decide this before implementation because the public `@algomotion/recipes` tuple `LANGUAGES`, its derived `Language` and the public `@algomotion/core` list `highlightedLanguages` grow. Three tokenizers, the types and joining of listings, temporary coverage exceptions and the cost of carrying the registry in four distributions need one agreement. Acceptance records the design. Code follows in separate pull requests.

## Decision

### What the reader sees

Emit `['pseudocode', 'python', 'cpp', 'java', 'javascript']` in this order. The menu reads Pseudocode (伪代码 in Chinese), Python, C++, Java, JavaScript. Emit canonical ids only. External documents keep their own order and spellings.

- `packages/elements/src/languages.ts` already has the names and matches trimmed, lower-case preferences and ids with `py` to `python`, `c++` to `cpp`, `js` to `javascript` and `ts` to `typescript`. Keep it. The reader's choice (stored under `algomotion:language` when possible) precedes the player's `language`, then pseudocode, then the first listing. An absent choice on a pending module must not erase the preference.
- `algo-player.ts` builds a select for multiple listings from core's `codeListings`. Keep the frame, use the selected listing's `lineOf(step)` and let `code-panel.ts` highlight the original id. Bind each option’s selected property and synchronise the select after its options render. No new controls, token styles or locales. Core's exact-key map currently has only `pseudocode`, `python`, `py`. Append `cpp`, `c++`, `java`, `javascript`, `js` in that order, aliases sharing a tokenizer. TypeScript still falls back to plain text.

### How to write a listing

Keep the original algorithm, zero-based array offsets, variable names, displayed values and step names. Preserve domain conventions such as one-based Fenwick query arguments. Show the same operation at each anchor even where one statement becomes several. Use four spaces per block, no tabs, in all five languages. Keep CLRS-style pseudocode and Python as in ADR 0017. Write short procedures without imports, headers, enclosing classes or a main program unless needed to explain the algorithm.

- C++ uses typed functions, references for mutated containers, `vector` and standard helpers where clear. Avoid unsigned countdown underflow.
- Java uses typed methods, arrays or standard collections and explicit integer division where appropriate.
- JavaScript uses functions, `const` for fixed bindings, `let` for reassignment, strict equality and explicit rounding for integer indices. Avoid implicit 32-bit truncation.

Use braces for control bodies, opening on the header line. End an anchored line with `// @anchor` in all three, as in pseudocode, or `# @anchor` in Python. Use a single lower-case kebab-case name per marked line. Reserve this suffix for markers, including inside displayed examples. Use LF and keep shown lines within 120 UTF-16 code units after dedenting and marker removal. This is a new recipe check, separate from the protocol limit.

### Highlighting (ADR 0016)

Add `cpp.ts`, `java.ts` and `javascript.ts` beside `packages/core/src/highlight/index.ts` and register them there. Share cursor and literal scanners where the rules agree. Scan the whole input once with local state. Each step advances, including on malformed input. Use bounded lookahead or consuming loops, no recursive nesting, repeated suffix scans or backtracking patterns. Emit slices so that `tokens.map(t => t.text).join('') === source` even for CRLF. Only then does `highlightCode` split at LF and drop the CR of CRLF. Rejoining its lines with LF recovers the CRLF-normalized text.

Use only the existing kinds. Whitespace, operators, punctuation and unclassified names are `plain`. Match whole names, including JavaScript's dollar sign. After member access (`.` or C++ `->`), skip keyword and builtin lookup. Otherwise prefer `keyword`, then known `builtin`, then `function` for other names followed by optional horizontal space and an opening parenthesis. Use `comment` for `//` to line end and non-nesting `/* ... */` through its first terminator or EOF. Inside a `string`, skip escaped characters and ignore comment delimiters. Ordinary quoted literals stop at their matching quote, unescaped line break or EOF. A block comment or multiline literal retains its kind across lines and never across calls.

- **C++.** Single-quoted characters and double-quoted strings are `string`. At the first non-space position treat the hash and directive name (including `#include` and `#define`) as `keyword`, scanning the rest normally, with an angle-bracket include path as `string`. `int`, `bool`, `void`, `auto`, `const`, `nullptr`, `struct` and `class` are keywords, `vector` and `size_t` builtins. Recognize decimal, octal, binary and hexadecimal numbers, decimal and hex floats, exponents, digit separators and standard integer and floating suffixes.
- **Java.** Single-quoted characters and double-quoted strings are `string`. Mark an annotation such as `@Override` (at sign and name) as `builtin`. Keywords include `int`, `boolean`, `void`, `null`, `final`, `class`, `new` and `return`. Recognize integer radices, decimal and hex floats, underscores, exponents and long, float and double suffixes.
- **JavaScript.** Both quote styles and backticks are `string`. Scan a template through the next unescaped backtick or EOF, including newlines and literal `${...}` text without parsing interpolation. Recognize decimal fractions and exponents, hex, binary, octal, separators and integer BigInt suffix `n`. Treat `let`, `const`, `function`, `class`, `return`, `null`, `true`, `false`, `of`, `in` and `new` as keywords and `undefined` as a builtin. A slash starts a comment only with slash or star, otherwise it is plain, including division. No regex literal detection.

All numeric forms above are `number`. These are teaching subsets. Avoid C++ raw strings, Java text blocks, nested templates and regex literals in recipes. External code using them may get approximate colours but must lose no text.

### Listings and joins

In `packages/recipes/src/snippet.ts` extend the tuple and `MARKERS` (reuse the pseudocode suffix pattern). During migration use the following shape for both strings and parsed snippets.

```ts
type Base = 'pseudocode' | 'python';
type Extra = Exclude<Language, Base>;
type Code<T> = Readonly<Record<Base, T> & Partial<Record<Extra, T>>>;
```

- `listing(name: string, code: Code<string>): Listing` returns `Listing.code: Code<Snippet>`. Construct the two required entries explicitly and add defined extras in tuple order. Reject unknown keys, missing base entries and explicitly undefined entries. Validate identical marker sets in both directions across every present language, including unused markers. Retain duplicate, length, name and missing-marker errors.
- In `algorithm.ts` apply the same types to `AlgorithmDef.code`, `Algorithm.code` and `sourcesOf`. Share a helper that iterates `LANGUAGES`, narrows each defined value and emits ordered entries. Never assert a partial map is a full record. `defineAlgorithm` already calls `listing`. The existing exports in `index.ts` carry the change. During migration callers indexing by an arbitrary language must handle absence.
- In `joinListings` require identical language sets across distinct listings or throw with the offending name and language. Keep first-use order, identity deduplication, name and anchor collision checks, one blank line, one-based offsets and prefixes only for multiple listings. Keep pseudocode as the required marker lookup. In `structure.ts`, rebuild `joinedCode` by key from `snippetOf` on the joined sources, replacing the positional pair. Require both base keys and narrow extras as above. Cover default operation code, the whole structure, calls resolved through `codeOf` (both BST deletion variants) and repeated and mixed operations. Translate a family together.
- `registry.ts`, `run-module.ts` and `recorder.ts` already dispatch, select the presentation or `sourcesOf`, and copy the source array. Keep them generic. No translation at run time.

### Coverage and correctness

In `packages/recipes/tests/registry.spec.ts`, check both `sourcesOf(algorithm.code)` and the actual document of every example. Compare ordered ids and sorted anchor keys across languages within each presentation. A sequence may use fewer procedures than its catalogue entry. Require every step's `meta.at` to resolve everywhere to the operation shown. Keep parsing, determinism, narration and step-name checks. Exercise both locales.

Use ADR 0045's temporary list approach. In batch 10 add `tests/lang-pending.ts` with `PENDING_LANG`, an explicit list of the 160 remaining ids, never derived at test time. Reject duplicates and unknown ids. A pending id must have exactly the original pair, a non-pending id exactly the five, in catalogue and runs alike. This rejects stale entries, partial family conversions and new modules missing a language. Allow only removals. In 11f delete the file and branches in the tests, require five unconditionally and reduce `Code<T>` to `Readonly<Record<Language, T>>`. Complete all constructors and test fixtures then, with no optional indexing exceptions.

In `tests/code-checks.ts`:

- Keep the existing four-space Python colon and pseudocode procedure and control rules in `badIndents`. For the three new languages validate a restricted recipe style. Tokenize once per listing, mask comments and strings for delimiter counting and reject unmatched or misnested braces, parentheses and brackets. Blank and comment-only lines do not change depth or require indentation. Disallow multiline literals and directives in recipes. Count only structural delimiters, including same-line pairs.
- Start at zero. Each open brace adds one level. Pop leading closers before checking a line, then process the remaining tokens left to right. Thus `}` and `} else if (...) {` align with the opening header. A switch label (`case` or `default` on its own line) sits one level inside the switch. Its statements add one further level until the next label or the switch close. Track this per switch, removing the active label level before checking either boundary. Consecutive labels align. Require wrapped expressions to break inside parentheses or brackets. Add one continuation level while any such delimiter remains open inside the innermost brace (or at top level outside all braces) after leading closers, regardless of nesting. A matching close alone returns to the enclosing depth. Reject other hanging indents. Test valid and off-by-one examples for each rule.
- In `sourceProblems` enforce the width limit and check that every id has a registered tokenizer, every nonempty recipe has a classified token and every highlighted listing reconstructs its code. For anchors use whole-document token lines with non-whitespace outside comments, since `isCodeLine` in isolation cannot recognize the middle of a block comment. Use the same core predicate for steps, MCP validation and evals. Retain the pseudocode procedure check. Extend `CODE_SYNTAX` beyond the existing checks with unambiguous fragments such as `.length`, `std::`, `->`, `++` and `System.out`. Test Chinese and English prose, avoiding bans on ordinary words such as “class” or “new”.

Expand `snippet.spec.ts` (five-key fixtures, wrong markers, missing and extra anchors, order, joins, indentation and temporary partial cases), `trace.spec.ts` (complete listing fixtures) and `bst.spec.ts` (iterate actual sources for coverage, language-specific assignment and procedure checks). Keep Python execution tests and deliberately small protocol fixtures such as `recorder-sources.spec.ts`. `recipe-properties.ts` already loops over sources. `zh-coverage.spec.ts` collects code words from all values and skips code in prose checks, and `zh-sources.spec.ts` examines narration and section calls. Neither needs a second list. `readme.spec.ts` checks inventory and counts, which do not change.

### Pull requests

Count ids in `registry.ts`, including each operation and its sequence. Only trees exceed one batch. The two tree ranges below are inclusive in registry order at `a3fe028`, including all dotted operations of each family.

| Batch | Work                                                                    | Ids | Pending after |
| ----- | ----------------------------------------------------------------------- | --: | ------------: |
| 10    | Mechanism, tests and sorting                                            |  10 |           160 |
| 11a   | lists (21), searching (3), amortized (2)                                |  26 |           134 |
| 11b   | trees from bst through b-plus-tree                                      |  27 |           107 |
| 11c   | trees from treap through disjoint-set (24), greedy (4)                  |  28 |            79 |
| 11d   | heaps (25), foundations (3)                                             |  28 |            51 |
| 11e   | graphs (19), dynamic-programming (6)                                    |  25 |            26 |
| 11f   | hashing (12), strings (5), geometry (4), math (5), remove the exception |  26 |             0 |

The listing files under `packages/recipes/src` follow. Each row gives a directory and every file stem to change there (append `.ts`). Include generated fragments, especially partition, tree walks, heap sift-up and probing formulas and setup. The graph caption in `algorithms/graphs/graph.ts` and marker lookup in `structures/red-black/engine.ts` need no translation.

- `algorithms/amortized` `binary-counter`, `dynamic-table`
- `algorithms/dynamic-programming` `edit-distance`, `knapsack`, `lcs`, `matrix-chain`, `optimal-bst`, `rod-cutting`
- `algorithms/foundations` `random-permutation`, `recursion-tree`, `strassen`
- `algorithms/geometry` `closest-pair`, `graham-scan`, `jarvis-march`, `segments-intersect`
- `algorithms/graphs` `approx-tsp-tour`, `approx-vertex-cover`, `bellman-ford`, `bfs`, `bipartite-matching`, `dag-shortest-paths`, `dfs`, `dijkstra`, `edmonds-karp`, `floyd-warshall`, `gale-shapley`, `hopcroft-karp`, `hungarian`, `johnson`, `kruskal`, `prim`, `scc`, `topological-sort`, `transitive-closure`
- `algorithms/greedy` `activity-selection`, `greedy-set-cover`, `huffman`, `offline-caching`
- `algorithms/lists` `balanced-brackets`, `move-to-front`, `reverse-linked-list`
- `algorithms/math` `euclid`, `fft`, `lup`, `modular-exponentiation`
- `algorithms/searching` `binary-search`, `randomized-select`, `select`
- `algorithms/sorting` `bubble-sort`, `bucket-sort`, `counting-sort`, `heapsort`, `insertion-sort`, `merge-sort`, `quicksort`, `radix-sort`, `randomized-quicksort`, `selection-sort`
- `algorithms/strings` `finite-automaton`, `kmp`, `naive`, `rabin-karp`, `suffix-array`
- `algorithms/trees` `tree-walks`
- `structures/avl` `index`
- `structures/b-plus-tree` `listings`
- `structures/b-tree` `listings`
- `structures/binomial-heap` `listings`
- `structures/bst` `index`
- `structures/disjoint-set` `index`
- `structures/elementary` `linked-list`, `queue`, `stack`
- `structures/fenwick-tree` `listings`
- `structures/fibonacci-heap` `listings`
- `structures/hashing` `chaining`, `double-hashing`, `linear-probing`, `probing-code`, `quadratic-probing`
- `structures/heap` `index`
- `structures/lru-cache` `listings`
- `structures/pairing-heap` `listings`
- `structures/red-black` `interval-listings`, `listings`, `order-statistic-listings`
- `structures/segment-tree` `listings`
- `structures/skip-list` `listings`
- `structures/splay-tree` `listings`
- `structures/treap` `listings`
- `structures/trie` `index`

### Consumers and documentation

In batch 10 explain the available subset, then state universal coverage in 11f. Update `packages/recipes/README.md`, `packages/mcp/src/tools.ts` (including dotted operation ids), `packages/mcp/guide/overview.md`, `apps/site/src/docs/text/why.ts` in both locales and the Chinese contributor instructions in `apps/site/src/docs/project.ts`. Keep the two-source guide example and `packages/mcp/tests/guide.spec.ts` as a valid subset. Reflect the guarantee in the root READMEs and the authoring rule in CONTRIBUTING. Keep examples of single-source documents, including the playground sample.

The playground and site pass documents or algorithm requests to the player. The site's `SNIPPET_LANGUAGES` highlights documentation examples separately. MCP recipe runs carry the document, inspection maps anchors to lines, and validation checks used lines. In `packages/mcp/src/validate.ts` use whole-source tokens for anchored comment warnings as above and cover multiline comments in `packages/mcp/tests/sources.spec.ts`. The Worker uses MCP's handler. No new tool, share format or Worker route is needed.

### Downloads and Typst

[The size table](../sizes.md) is a snapshot at `7d904ed` with local changes. For comparison, these are fresh `npm run sizes` measurements at clean `a3fe028` on darwin-arm64, Node 24.24.0. `scripts/sizes.ts` builds the outputs and `scripts/sizes-measure.ts` measures decimal bytes, gzip level 9 and brotli quality 11 per file. It reports sizes without enforcing limits. The last column is our new stop condition for each implementation PR, measured on the same platform. Stay below each ceiling or revisit the design before continuing.

| Artifact        |      Raw |     gzip |   brotli |      Ceiling |
| --------------- | -------: | -------: | -------: | -----------: |
| CDN player      | 364.5 kB | 110.8 kB |  95.6 kB |  130 kB gzip |
| CDN recipes     | 640.6 kB | 194.5 kB | 152.7 kB |  400 kB gzip |
| Worker          |  2.13 MB | 634.2 kB | 439.0 kB | 1.50 MB gzip |
| Typst engine.bc |  1.67 MB | 647.9 kB | 531.9 kB |  2.50 MB raw |
| Typst package   |  3.03 MB |  1.10 MB | 892.4 kB |     4 MB raw |
| Standalone CLI  |  3.30 MB |  1.38 MB |  1.10 MB |  4.20 MB raw |

The 170 catalogue Python snippets total 100,442 UTF-8 bytes before compression, counting shared operations again in sequences. Three comparable sets suggest roughly 300 to 600 kB of additional raw listing text allowing for braces and types. Shared text compresses well, but this is an estimate, not a bound on generated bytecode. Report actual deltas per PR.

- `packages/elements/vite.cdn.config.ts` starts at `src/define.ts`. Keep the tokenizers in `algomotion-player.js` and the registry in lazy `algomotion-recipes.js`. Check the equivalent app chunks too. Vite already warns about a chunk above 500 kB raw on the baseline.
- `apps/worker/cloudflare.config.ts` selects `src/worker.ts`. Measure the built `bundle/index.js`, leaving headroom under the documented 3 MB compressed free-plan limit. `packages/mcp/scripts/build-standalone.ts` uses `standalone.ts` to bundle `standalone/js/main.ts` for QuickJS and the Rust executable. Require Cargo for a comparable standalone row.
- **Keep all sources in Typst, with no build-time or runtime stripping.** In `packages/typst`, `scripts/engine.ts` bundles `src/main.ts` with Vite into one minified ES module. The committed `plugin.wasm` compiles it and `scripts/build.ts` writes `package/engine.bc`. In `src/engine.ts`, registry requests run `runAlgorithm` and supplied documents enter the figure path directly. Typst displays vector figures without a source panel. No Typst test reads the listings in `sources` directly. Image `.source` in package and slide tests is SVG data. Tests still exercise complete documents and compare output. Dropping strings after a run saves no download bytes and removing anchor maps would invalidate steps. A build-only variant would have to preserve marker resolution, validation and diagnostics across generated listings. Reconsider it only if measured sizes require it.

### Verification in each implementation PR

- Run `npm run check`. In batch 10 add `packages/core/tests/highlight-{cpp,java,javascript}.spec.ts` with exact token kinds and boundaries for the rules above, alias equality, plain fallback, escapes, comment delimiters inside literals, CRLF, EOF, malformed input, repeated calls and long adversarial runs. Use fast-check on arbitrary strings for raw reconstruction, normalized lines, determinism and termination. Run touched properties with `FUZZ_RUNS=2000`. Keep the registry, structure, locale and property tests green as the pending count falls. Execute JavaScript procedures with `node:vm` and compile and run sorting listings with C++17 and Java 11 in CI. Delimiter checks alone do not prove equivalence.
- Extend `packages/elements/tests/languages.spec.ts` and Playwright's `apps/playground/tests/e2e/player.spec.ts` and `embed.spec.ts`. Run `npm run test:e2e` against production builds. In English and Chinese use a translated sorting example and a newly covered example. At one anchored step switch through all five ids, assert menu order, accessible names, highlighted spans, unchanged frame and correct line for each. Exercise aliases, preference propagation and reload, denied storage, and fallback on a two-source document.
- Run `npm run sizes`, `npm run test:worker`, `npm run test:standalone` and `npm run test:typst`. Compare plugin and native figures, including custom documents and failures. Run `scripts/typst-universe.sh --offline` in a fresh staging directory using its directory argument. Require a clean check under the script's existing policy, which permits only `size/large` warnings on `plugin.wasm` and `engine.bc`. Offline checks skip manifest URLs. Record missing tools or skipped checks explicitly.

### Rejected

Separate language packages would require matching versions and fetching the right anchors offline. Tree-sitter or Shiki would bring grammars and a token mapping into the player for three small teaching subsets. One PR for 170 modules would make it difficult to check each translation and isolate size changes. A stripped Typst registry would introduce a second execution path before measurements justify it.

## Consequences

A reader can compare five listings without replaying the algorithm or changing the narration. Authors maintain five aligned versions of every procedure. Consumers with exhaustive language maps must add three keys, and during migration the document's actual sources determine the choices. Once 11f lands, every new module must supply all five from its first commit.
