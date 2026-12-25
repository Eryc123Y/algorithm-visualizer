# 0049. Cross-structure links in protocol 1.3

## Status

Accepted

## Context

[ADR 0002](0002-structure-composition.md) composes visualizations from a flat record of independent structures and explicitly deferred cross-structure references to "a separate `links` layer". Several core algorithms and data structures pair two structures where elements of one point directly into elements of another:

- **LRU caches** pair a lookup table or map (`map`) with a doubly linked recency list (`cache`), where each occupied map entry points to its corresponding list node in O(1).
- **Fibonacci heap consolidation** uses an auxiliary degree array (`A`) whose slot `A[d]` points to a root node of degree `d` in the heap forest (`H`).
- **Hash indexes, adjacency tables, and bucketed trees** point from an array slot or hash bucket to a tree node, B-tree key, skip-list tower, or linked-list node.

Through protocol 1.2 (ADR 0047), these structures can sit side by side (`place: "side"`, ADR 0029), and a step can highlight elements in both, but nothing draws or tracks the directed pointer connecting an entry of one structure to an element of another.

[ADR 0043](0043-protocol-1-0.md) defines how protocol 1.x evolves: minor versions are strictly additive, every valid 1.0, 1.1, and 1.2 document keeps its exact meaning, replay state, and scene layout, unknown fields are errors, and writers emit the oldest version covering the features a document uses. Adding a top-level `links` declaration and step-level `links` actions introduces protocol `1.3`.

## Decision

**Protocol 1.3 adds a separate cross-structure `links` layer**: optional initial `links` on the document, optional `links` actions (`link`, `unlink`, `relink`, `highlight`) on each step, a `LinkLayerState` tracked per frame by `@algomotion/core`, obstacle-aware channel routing in `@algomotion/core` layout, redundant visual and accessible encoding in `@algomotion/svg`, `@algomotion/tikz`, `@algomotion/typst`, and `@algomotion/elements`, inspection/guide support in `@algomotion/mcp`, and live upgrades to `lru-cache` and `fibonacci-heap`.

No existing diagnostic code changes, no new diagnostic code is added (ADR 0043), and every 1.0, 1.1, and 1.2 document replays and renders bit-for-bit identically.

### 1. Protocol 1.3

In `packages/spec/src/version.ts`:

- `PROTOCOL_VERSIONS` becomes `['1.0', '1.1', '1.2', '1.3']`, so `PROTOCOL_VERSION` is `'1.3'`.
- `PROTOCOL_FEATURES` adds a fourth entry after `skip lists` (`1.2`):

| `name`                  | `since` | `usedBy` is true when the document has                           |
| ----------------------- | ------- | ---------------------------------------------------------------- |
| `cross-structure links` | `'1.3'` | top-level `links` defined, or any step with `step.links` defined |

- `usesCrossStructureLinks` lives in `packages/spec/src/links.ts` and reads both authoring and canonical documents. Even an explicit empty `links: []` counts as using the feature because a 1.2 reader rejects the unknown field.
- `LIMITS.links = 256` bounds the number of simultaneous cross-structure links in a document (`packages/spec/src/common.ts`).
- `SCHEMA_ID` follows `PROTOCOL_VERSION` and becomes `urn:algomotion:schema:visualization:1.3`; `packages/spec/schema/visualization.schema.json` is regenerated.

Backward compatibility guarantees:

- Every 1.0, 1.1, and 1.2 document stays valid and produces identical canonical documents, replay states (`Frame.state`), and scenes.
- A document declaring version `"1.0"`, `"1.1"`, or `"1.2"` while using top-level `links` or `step.links` is rejected with `VERSION_TOO_OLD` at `$.version` (reported first, before downstream errors).
- Writers (`Recorder` and `minimumVersion`) continue to write `"1.0"`, `"1.1"`, or `"1.2"` for documents that do not use cross-structure links.

### 2. Endpoints, declarations, and actions (`packages/spec/src/links.ts`)

Every cross-structure link is a directed reference from `from` to `to` connecting two **distinct** declared structures (`from.structure !== to.structure`), identified by a trace-wide unique `ElementId` (ADR 0007), with an optional short `label` (`maxLength: LIMITS.textLength`).

#### Endpoints (`LinkEndpoint`)

An endpoint identifies a single addressable item in a declared structure using the locator matching that structure's kind:

| Form                              | Valid structure kinds                                                                       | Semantics                                                           |
| --------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `{ structure, id, level? }`       | All kinds except `table` (`level` is valid only for `skipList`, `0..15`, defaulting to `0`) | Element, node, key, point, or `"head"` (in `skipList`) by stable id |
| `{ structure, index }`            | `array`, `stack`, `queue`, `linkedList`                                                     | Zero-based slot position in the current frame                       |
| `{ structure, cell: [row, col] }` | `table`                                                                                     | Zero-based grid cell                                                |
| `{ structure, bucket }`           | `hashTable`                                                                                 | Zero-based hash bucket header cell                                  |

Using `id` lets a link automatically track a moving element (for example, an LRU cache node promoted from tail to head) without extra `relink` actions. Using `index`, `cell`, or `bucket` binds a link to a structural slot (for example, `A[d]` in Fibonacci heap consolidation or `map[row, 0]` in an LRU cache).

#### Initial links (`document.links`)

- `LinkDeclInput`: `{ id?: ElementId, from: LinkEndpoint, to: LinkEndpoint, label?: string }`
- `LinkDecl` (canonical): `id` is required. Missing ids are normalized deterministically to `l0`, `l1`, ... skipping any explicitly written link ids in the document (matching ADR 0046/0047).
- Static checks in `parseVisualization`:
  - `UNKNOWN_TARGET` if `from.structure` or `to.structure` is not declared in `structures`.
  - `INVALID_STRUCTURE` if `from.structure === to.structure`, or if an endpoint locator does not match its target structure's kind (for example, `cell` on an `array`, `bucket` on a `tree`, `id` on a `table`, or `level` on a non-`skipList`).
  - `DUPLICATE_ID` if two links reuse an id anywhere in the trace, even after `unlink` (ADR 0007).

#### Step actions (`step.links`)

Each step may carry an optional `links?: LinkAction[]` array (capped at `LIMITS.actionsPerStep`), separate from `step.actions` so existing `TargetedAction` schemas and consumers remain untouched:

| `type`      | Fields (canonical / authoring)                                    | Persistence & semantics                                                                            |
| ----------- | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `link`      | `id` (`ElementId`, optional in authoring), `from`, `to`, `label?` | Adds a persistent directed cross-structure link.                                                   |
| `unlink`    | `id` (`ElementId`)                                                | Removes an active link and any highlight on it.                                                    |
| `relink`    | `id` (`ElementId`), `from?`, `to?`, `label?: string \| null`      | Updates endpoints and/or label while keeping `id` (and animated scene key). At least one required. |
| `highlight` | `ids: ElementId[]` (max `LIMITS.links`)                           | Transient 1-step highlight on the named active links; replaces any earlier highlight in the step.  |

Static checks in `parseVisualization`:

- `UNKNOWN_ACTION` at `$.steps[s].links[a].type` for an unknown link action type.
- `INVALID_ACTION` for schema errors, invalid endpoint-kind combinations, `relink` with no fields to update, or same-structure endpoints.
- `UNKNOWN_TARGET` for undeclared structure names.
- `DUPLICATE_ID` at `$.steps[s].links[a].id` if a `link` action reuses a previously declared or created link id.

### 3. Replay and step resolution (`packages/core/src/links.ts`, `packages/core/src/trace.ts`)

`Frame.state` stays `Readonly<Record<string, KindedState>>` so no existing reducer, conformance fixture, or consumer breaks. `Frame` gains an optional `readonly links?: LinkLayerState`:

```ts
export interface ActiveLink {
  readonly id: string;
  readonly from: LinkEndpoint;
  readonly to: LinkEndpoint;
  readonly label?: string;
}

export interface LinkLayerState {
  readonly links: readonly ActiveLink[];
  readonly highlight: readonly string[];
}
```

- When a document has neither top-level `links` nor any `step.links`, `Frame.links` is `undefined`.
- Frame 0 validates every declared link in `vis.links` against initial structure states, reporting `NOT_FOUND` (missing element/node/key/point id) or `OUT_OF_RANGE` (out-of-bounds `index`, `cell`, `bucket`, or `skipList` `level`) at `$.links[k].from` or `$.links[k].to`.
- During step `s`:
  1. `beginStructureStep` clears transient structure marks and `beginLinkStep` clears `links.highlight`.
  2. `step.actions` run in order, producing the step's updated `VisualizationState`.
  3. `step.links` run in order against the updated `VisualizationState`:
     - `link`: validates `id` uniqueness (`DUPLICATE_ID`), capacity `LIMITS.links` (`LIMIT_EXCEEDED`), `from.structure !== to.structure` (`INVALID_OPERATION`), and endpoint existence (`NOT_FOUND` / `OUT_OF_RANGE`).
     - `unlink`: validates active `id` (`NOT_FOUND`), removes the link and drops it from `highlight`.
     - `relink`: validates active `id` (`NOT_FOUND`), merges `from`/`to`/`label` (`label: null` removes the label), validates `from.structure !== to.structure` (`INVALID_OPERATION`), and validates both resulting endpoints against the updated `VisualizationState`.
     - `highlight`: validates that every `id` is active and that both its endpoints still resolve in the updated `VisualizationState` (`NOT_FOUND`), then stores the deduplicated list.
  4. **Post-step pruning**: any remaining active link whose `from` or `to` no longer resolves in the updated `VisualizationState` (for example, because a structure action removed its node without an explicit `unlink` or `relink`) is pruned along with any highlight on it. This mirrors ADR 0036, 0046, and 0047: after every step, every active and highlighted link resolves cleanly to live endpoints.
- Checkpoints in `compileTrace` snapshot `{ state, links }`, preserving exact checkpoint-interval independence.

### 4. Layout, routing, and rendering

#### Layout and routing (`packages/core/src/layout/links.ts`, `packages/core/src/layout/index.ts`)

- **Trace-wide link metrics**: `measureLinkMetrics(trace, fonts)` computes `{ maxLinks, maxLabelWidth, hasLabels }` across every frame so canvas width and height stay constant across the entire trace (ADR 0008, 0025). When `maxLinks === 0`, layout adds zero padding and produces bit-for-bit identical scenes to protocol 1.2.
- **Anchor resolution**: each endpoint resolves to its live `SceneBox` or `SceneNode` geometry in its structure's laid-out items (for multi-key `btree` node ids, the union bounding box of its key cells).
- **Obstacle-aware orthogonal channel routing**:
  - When `maxLinks > 0`, `layoutState` reserves deterministic routing corridor space in the inter-column gap (wide layout), inter-structure vertical gap, and outer top/bottom/right margins based on `LinkMetrics`.
  - Links are sorted deterministically by endpoint coordinates and assigned spaced lanes (`LANE_STEP = 10` px, cycling cleanly over up to 8 parallel tracks so large link counts never blow up canvas size).
  - For each link, the router checks whether an unobstructed exit/entry face faces the inter-column or inter-structure corridor; if sibling cells block a direct horizontal or vertical exit, the path exits via a clear perpendicular face into a corridor lane, travels along the channel without crossing interior cells or pointer badges, and enters the target cleanly.
  - Endpoints are trimmed to box borders or circular/stadium node boundaries, collinear bend points are collapsed, and optional edge labels are placed via `separateEdgeLabels` within canvas bounds.
  - Each cross-structure link emits a `SceneEdge` with key `$links/edge/<id>` (the `$` prefix cannot collide with any `StructureName`), `role: highlighted ? 'highlight' : 'link'`, `directed: true`, `dashed: true`, optional `via`, optional `label`, and a localized accessible `description`.

#### Rendering and accessibility (`@algomotion/svg`, `@algomotion/tikz`, `@algomotion/typst`, `@algomotion/elements`)

- **Redundant visual encoding (ADR 0009)**: `SceneEdge` gains optional `dashed?: true` and `description?: string`. `paintEdge` renders dashed edges with `stroke-dasharray` (`5 4` normally, `7 3` when highlighted) plus a solid arrowhead and a small tail anchor circle (`<key>#tail`, radius `2.5` px, emitted as a separate non-stretched `PaintedItem` so TikZ translates it cleanly without scale errors). Cross-structure links are therefore distinct from solid intra-structure edges even in greyscale/print themes.
- **SVG & TikZ**: `packages/svg/src/paint.ts` emits `data-link="cross-structure"` and `aria-label` from `description`; `labelsOnTop` places `$links/edge/<id>#label` above all link lines. `packages/tikz/src/render.ts` already converts `stroke-dasharray`, `circle`, `path`, `polygon`, and haloed `\algomotion@text` directly to TikZ with zero format bumps.
- **Typst**: `packages/typst` renders through `@algomotion/svg` (`prepareFigures`), picking up protocol 1.3 automatically when `engine.bc` is rebuilt.
- **Interactive player (`@algomotion/elements`)**: `SceneStage` preserves `data-link` and `aria-label`, animates `$links/edge/<id>` and `$links/edge/<id>#tail` by key across frames, and updates an accessible `<desc>` on the stage `<svg>` summarizing active cross-structure links when present (localized in English and Chinese) while maintaining zero axe violations.

### 5. Recorder, MCP, and showcase recipes

- **`@algomotion/recipes`**: `Recorder` and `Trace` gain `declareLink`, `link`, `unlink`, `relink`, and `highlightLinks`. `StructureDef` gains optional `initialLinks(state, calls, locale)` so data-structure modules can emit frame-0 links cleanly.
- **Showcase upgrades** (all 5 code languages `pseudocode`, `python`, `cpp`, `java`, `javascript` and both `en`/`zh` locales preserved):
  - **`lru-cache`**: declares initial cross-structure links from `map` cell `[slot, 0]` to each `cache` node `id`, highlights the traversed link on `get` hit and `put` update/insert, follows promoted nodes automatically by `id`, and unlinks on eviction.
  - **`fibonacci-heap`**: during `CONSOLIDATE` (`extract-min` and `delete`), links array slot `A[d]` to root node `x` in `H` on `store`, unlinks the cleared slot when linking equal-degree roots, highlights active slot links on `rebuild` (aligned with `A`'s populated cells), and unlinks them when the next operation clears `A`.
- **`@algomotion/mcp`**: `validate.ts` counts `step.links` when checking `EMPTY_STEP`; `inspect.ts` reports active `links` and `highlightedLinks` in `FrameReport` and `formatInspect` (omitted when none exist); `guide/overview.md` documents protocol 1.3 and includes a validated cross-structure link example.

### Rejected

- **Putting link actions inside `step.actions` with a synthetic target like `"$links"`**: `"$links"` is not a valid `StructureName`, and every consumer of `TargetedAction` assumes `action.target` names a declared structure. A dedicated optional `step.links` array keeps `TargetedAction` clean and backward compatible.
- **Embedding cross-structure links inside `Frame.state`**: existing conformance fixtures, property tests, and `inspect` iterate `Object.entries(frame.state)` expecting only declared structures. Keeping `Frame.links` as a sibling optional field preserves 100% compatibility.
- **Adding a new `links` structure kind**: links are relations between structures, not a standalone visual block placed in a column.
- **Drawing straight lines without channel routing**: straight lines between a side table (`map`) and a horizontal list (`cache`) cut directly across intermediate nodes and labels, breaking readability.
- **Allowing intra-structure links in the `links` layer**: each kind already models its own structural links (`linkedList.link`, `tree`, `graph`, `btree.leafLinks`, `skipList`, `table.depend`); requiring `from.structure !== to.structure` keeps responsibilities clear.

## Consequences

- **Public interfaces**: protocol `1.3` (`PROTOCOL_VERSIONS`, `PROTOCOL_VERSION`, `SCHEMA_ID`, `PROTOCOL_FEATURES`, `LIMITS.links`); `LinkEndpoint`, `LinkDecl`, `LinkDeclInput`, `LinkAction`, `LinkActionInput`, `LINK_ACTION_TYPES`, `usesCrossStructureLinks` in `@algomotion/spec`; `ActiveLink`, `LinkLayerState`, `Frame.links`, `SceneEdge.dashed`, `SceneEdge.description`, `measureLinkMetrics` in `@algomotion/core`; link recording methods on `Recorder`, `Trace`, and `StructureDef.initialLinks` in `@algomotion/recipes`; `FrameReport.links` in `@algomotion/mcp`.
- All 1.0, 1.1, and 1.2 documents, replay states, scenes, and conformance fixtures stay unchanged.
- `lru-cache` and `fibonacci-heap` (`extract-min`, `delete`, and sequence) now emit protocol `1.3` documents with live cross-structure links; operations without links (such as `fibonacci-heap.insert` or `lru-cache` on an empty cache with a miss) stay on `1.0`.
- `conformance/spec/invalid/version-newer-minor.json` and the newer-minor test in `packages/spec/tests/version.spec.ts` advance from `"1.3"` to `"1.4"`.
