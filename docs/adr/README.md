# Architecture Decision Records

Each file records one architectural decision: the context, what we decided, and what follows from it. Records are immutable once accepted; to change a decision, add a new record that supersedes the old one and update the old record's status.

| ADR                                                 | Title                                                                      | Status                                   |
| --------------------------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------- |
| [0001](0001-event-sourced-trace.md)                 | Traces are event-sourced: actions are the source of truth                  | Accepted                                 |
| [0002](0002-structure-composition.md)               | Visualizations compose structures as a product of state machines           | Accepted                                 |
| [0003](0003-pure-layout-scene-ir.md)                | Layout is a pure, DOM-free function producing a Scene IR                   | Accepted                                 |
| [0004](0004-zod-schema-source.md)                   | Zod 4 is the single source for types, validation and JSON Schema           | Accepted                                 |
| [0005](0005-typescript-core.md)                     | The core is written in TypeScript; a Rust port is deferred                 | Accepted                                 |
| [0006](0006-lit-web-components.md)                  | The interactive player is built as Web Components with Lit                 | Accepted                                 |
| [0007](0007-explicit-element-ids.md)                | Element identity is explicit in the protocol                               | Accepted                                 |
| [0008](0008-trace-wide-layout-metrics.md)           | Layout uses metrics measured over the whole trace                          | Accepted, partly superseded by 0024      |
| [0009](0009-accessible-themable-visual-encoding.md) | Visual encoding is redundant, and themes are partial overrides             | Accepted                                 |
| [0010](0010-player-architecture.md)                 | Player architecture: shared painting, keyed animation, no decorators       | Accepted                                 |
| [0011](0011-display-mode.md)                        | Display mode: the player as a purely visual element                        | Accepted                                 |
| [0012](0012-kind-registry.md)                       | Structure kinds are plug-ins of one registry                               | Accepted                                 |
| [0013](0013-node-link-layout.md)                    | Node-link layout: stable positions, routed edges, free-space labels        | Accepted                                 |
| [0014](0014-mcp-and-evals.md)                       | Models write documents through MCP tools, and evals measure how well       | Accepted                                 |
| [0015](0015-mcp-app-player.md)                      | The player opens in the conversation as an MCP App                         | Accepted                                 |
| [0016](0016-code-highlighting.md)                   | Source code is highlighted by small, pure tokenizers                       | Accepted                                 |
| [0017](0017-multi-language-source.md)               | A document may carry its source in several languages                       | Accepted                                 |
| [0018](0018-operation-recipes.md)                   | Data-structure operations are recipes that start from a given state        | Accepted, partly superseded by 0019      |
| [0019](0019-algorithm-registry.md)                  | Every algorithm is a module in one registry                                | Accepted, refined by 0022                |
| [0020](0020-step-names-and-sections.md)             | Steps have names and documents have sections                               | Accepted                                 |
| [0021](0021-protocol-versioning.md)                 | The protocol version says what a reader must understand                    | Accepted, applied by 0043                |
| [0022](0022-registry-details.md)                    | Registry details: traces, structure modules, ids and sorting               | Accepted                                 |
| [0023](0023-remaining-modules.md)                   | The remaining recipes as registry modules: ids, inputs, procedures         | Accepted                                 |
| [0024](0024-text-measurement-and-fonts.md)          | Text is measured with bundled font metrics and outlined in SVG             | Accepted                                 |
| [0025](0025-exporting-figures.md)                   | Figures are exported as a series of SVG files that share one canvas        | Accepted                                 |
| [0026](0026-typst-package.md)                       | The Typst package runs the engine in QuickJS in a Wasm plugin              | Accepted                                 |
| [0027](0027-latex-package.md)                       | The LaTeX package draws TikZ figures from a standalone command             | Accepted, partly superseded by 0033      |
| [0028](0028-slides.md)                              | Slides step through a series, one overlay per frame                        | Accepted, partly superseded by 0033      |
| [0029](0029-auxiliary-structures.md)                | Figures place auxiliary structures beside the main one                     | Accepted                                 |
| [0030](0030-built-in-themes.md)                     | Built-in themes are named and work in every output                         | Accepted                                 |
| [0031](0031-painter-fixes.md)                       | Marks, notes and pointer bands that read in every frame                    | Accepted                                 |
| [0032](0032-algorithm-and-input.md)                 | Every output takes an algorithm and its input, in short notations          | Accepted                                 |
| [0033](0033-slide-figures-fill-the-frame.md)        | Slide figures fill the frame                                               | Accepted                                 |
| [0034](0034-tree-additions.md)                      | Trees get root order, NIL slots, named notes, edge marks, root lists       | Accepted                                 |
| [0035](0035-btree-kind.md)                          | B-trees get a kind of their own, with keys that move between nodes         | Accepted, extended by 0046               |
| [0036](0036-linked-list-move.md)                    | A linked-list node can move along the row                                  | Accepted                                 |
| [0037](0037-array-pattern.md)                       | An array can carry a pattern aligned under it                              | Accepted                                 |
| [0038](0038-plane-kind.md)                          | Points and segments get a kind of their own: `plane`                       | Accepted                                 |
| [0039](0039-http-transport.md)                      | The MCP server speaks Streamable HTTP, statelessly, on Node and on Workers | Accepted                                 |
| [0040](0040-share-links.md)                         | Share links carry their content in the URL fragment                        | Accepted, amended by 0041                |
| [0041](0041-share-link-limits.md)                   | Share links: tighter reader limits, a stricter base, own origin            | Accepted                                 |
| [0042](0042-arrows-and-badges-clear-of-text.md)     | Table arrows join only touching cells; point labels avoid badges first     | Accepted                                 |
| [0043](0043-protocol-1-0.md)                        | The protocol is 1.0: 0.9 as it stands, read with 0.x upgraded              | Accepted, applied by 0046, 0047 and 0049 |
| [0044](0044-the-name-algomotion.md)                 | The project is named algomotion; nothing keeps the old name algoviz        | Accepted                                 |
| [0045](0045-chinese-in-the-product.md)              | Chinese in the product: a document is in one language, recipes write both  | Accepted                                 |
| [0046](0046-b-plus-tree.md)                         | B+ trees extend `btree` in protocol 1.1: leaf links, copied separators     | Accepted                                 |
| [0047](0047-skip-list-kind.md)                      | Skip lists get a kind of their own, `skipList`, in protocol 1.2            | Accepted                                 |
| [0048](0048-more-languages.md)                      | Recipes add C++, Java and JavaScript                                       | Accepted                                 |
| [0049](0049-cross-structure-links.md)               | Cross-structure links in protocol 1.3                                      | Accepted                                 |
| [0050](0050-third-party-structure-kinds.md)         | Third-party structure kinds via explicit, sandboxed plugin registries      | Accepted                                 |
| [0051](0051-a2ui-adapter.md)                        | An A2UI adapter package (`@algomotion/a2ui`)                               | Accepted                                 |

The project was called algoviz until ADR 0044, so the records before it use that name.

Template: Status · Context · Decision · Consequences.
