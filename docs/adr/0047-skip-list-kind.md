# 0047. Skip lists get a kind of their own, `skipList`, in protocol 1.2

## Status

Accepted

## Context

The roadmap's "After 1.0" list has "B+ tree, skip list" as one structures item. B+ trees came first, as the first addition of protocol 1.1 (ADR 0046); the skip list is the unchecked half (`docs/roadmap.md`). The requirements list it under "Not in 1.0" (`docs/requirements.md`), so it comes after 1.0, as the B+ tree did.

A skip list (W. Pugh, "Skip lists: a probabilistic alternative to balanced trees", Communications of the ACM 33(6), 1990) is a sorted linked list with express lanes. A reader sees four things:

- **Towers.** Each key is a node with a height `h ≥ 1`, and takes part in the levels `0` to `h − 1`. Drawn, a node is a column of `h` cells, level 0 at the bottom, and the columns stand in key order.
- **A head.** A sentinel with no key stands left of every node, as tall as the list may ever grow. Every search starts there, at the top.
- **One forward link per cell.** At level `l`, each node that reaches `l` links to the next node to its right that also reaches `l`, or to nil. A link at a high level passes over the shorter towers between its ends: that is the express lane.
- **A search walks right and down.** At each level it follows forward links while the next key is smaller than the one sought, then drops one level. The node where it drops at each level is that level's predecessor, which insertion and deletion relink.

None of the eleven kinds of protocol 1.1 draws this faithfully:

1. **`linkedList`** has one row of one-box nodes with one `next` (and `prev`) each (ADR 0036). Per-level links would need per-level fields and link actions; a link that skips nodes is drawn as a two-segment arc over the row (`packages/core/src/layout/linked-list.ts`), so the links of several levels over the same row would lie on top of each other; and a node has one box, so a search cannot mark the cell of the level it is on.
2. **`graph`** places nodes with its node-link layout (ADR 0013): stable positions and edges routed around nodes, with no grid. Nothing keeps a node's levels in one column or a level's links on one line, and a node is one circle with one value, not a column of cells.
3. **`table`** has a grid, so towers could be its columns, but `depend` draws an arrow only between cells that touch (ADR 0042). The links that make a skip list fast join cells that do not touch, so they would not be drawn at all, and the empty cells above short towers would be drawn as boxes.
4. **`btree`** draws nodes that hold keys and hang from parents (ADR 0035). A skip list has no parents: its levels are lists, not a tree.

ADR 0043 says how the protocol grows after 1.0, and ADR 0046 did it for 1.1: a minor version only adds (a new kind among the additions), every older document stays valid and means the same, unknown fields and kinds are errors, and writers write the oldest version that holds what a document uses. A kind is an addition, so skip lists bring protocol 1.2.

## Decision

**Protocol 1.2 adds a twelfth kind, `skipList`**: a head and a row of towers, whose forward links follow from the towers' heights and order, with five actions (`insert`, `remove`, `highlight`, `settle` and `pointer`). A new module, `skip-list`, draws skip lists with it. No other kind, action, field, scene item or painter changes.

### 1. Protocol 1.2

In `packages/spec/src/version.ts`:

- `PROTOCOL_VERSIONS` becomes `['1.0', '1.1', '1.2']`, so `PROTOCOL_VERSION`, the newest, is `'1.2'`.
- `PROTOCOL_FEATURES` gets a third entry, after the two of 1.1:

| `name`       | `since` | `usedBy` is true when the document has |
| ------------ | ------- | -------------------------------------- |
| `skip lists` | `'1.2'` | a structure of kind `skipList`         |

- The predicate, `usesSkipLists`, is defined beside the kind in `packages/spec/src/kinds/skip-list.ts`: `Object.values(d.structures).some((s) => s.kind === 'skipList')`. It reads only `structures`, which the authoring form (which the recorder passes to `minimumVersion`) and the canonical form (which `parseVisualization` passes to `checkFeatures`) both have, with the same `kind`. Actions need no test of their own: an action on a skip list targets a structure of kind `skipList`, which the document must then declare.
- The comments on the module and on `PROTOCOL_FEATURES` gain "1.2 adds skip lists (ADR 0047)".
- `UPGRADED_VERSIONS` and `upgradeDocument` do not change: a 0.x document is still relabelled `"1.0"`.
- The JSON Schema (`packages/spec/schema/visualization.schema.json`) is regenerated with `npm run generate:schema -w @algomotion/spec`: `version` becomes the enum `["1.0", "1.1", "1.2"]`, the `skipList` declaration joins the declarations and its actions join the actions. `SCHEMA_ID` follows `PROTOCOL_VERSION` and becomes `urn:algomotion:schema:visualization:1.2`; documents do not carry the id (ADR 0043, section 5), so none changes.
- The kind is registered last, after `plane`, in `packages/spec/src/kinds/index.ts` (`kinds`, and so `kindNames`), and its four schemas join `TargetedAction`, `TargetedActionInput`, `StructureDecl` and `StructureDeclInput` in `packages/spec/src/visualization.ts`, as CONTRIBUTING's "Adding a structure kind" says.

What this means for documents:

- **Every 1.0 and 1.1 document stays valid and replays to the same states and scenes.** Nothing such a document can hold changes.
- **A document that says `"1.0"` or `"1.1"` and declares a `skipList` is refused** with `VERSION_TOO_OLD` at `$.version`, first in the list (`parse.ts` puts it at the front): "The document uses skip lists, which need protocol version "1.2", but its version is "1.1"", with the hint `Set "version" to "1.2".`. The schema accepts the kind whatever the version, as it does every feature (ADR 0046); the feature check is what ties it to 1.2. A `"1.0"` document with both a B+ tree's leaf links and a skip list gets one error that names both: "The document uses leaf links and skip lists, which need protocol version "1.2", but its version is "1.0"".
- **A 1.0 or 1.1 reader refuses a 1.2 document** with `UNSUPPORTED_VERSION`, telling the reader to update. Since writers write the oldest version that holds what a document uses, only documents with a skip list say `"1.2"`: B+ tree documents still say `"1.1"`, and every other document `"1.0"`.
- `checkVersion`'s hints name the newest version, now `"1.2"`, since it runs before the document is read. Diagnostic codes do not change, and none is added (ADR 0043).

### 2. The declaration

In `packages/spec/src/kinds/skip-list.ts`:

```ts
/** Most levels a skip list has: the head's height and the tallest tower. */
export const MAX_SKIP_LIST_LEVEL = 16;

/** The id actions use for the head; no node may take it. */
export const SKIP_LIST_HEAD = 'head';

const Height = z
  .int()
  .min(1)
  .max(MAX_SKIP_LIST_LEVEL)
  .describe('Levels of a tower: 1 (level 0 only) to 16.');

export const SkipListNode = z
  .strictObject({ id: ElementId, value: Scalar, height: Height })
  .describe('A node: its key and the height of its tower.');
export type SkipListNode = z.infer<typeof SkipListNode>;

const SkipListNodeInput = z
  .strictObject({ id: ElementId.optional(), value: Scalar, height: Height })
  .describe(
    'A node: its key, the height of its tower and its id ("e0", "e1", … are generated when it has none).',
  );

const shape = {
  kind: z.literal('skipList'),
  label: z.string().max(LIMITS.textLength).optional(),
  place: Place.optional(),
  maxLevel: Height.describe(
    'Levels of the head, 1 to 16: no tower is taller. Levels are numbered from 0 at the bottom.',
  ),
};

export const SkipListDecl = z
  .strictObject({
    ...shape,
    nodes: z.array(SkipListNode).max(LIMITS.elementsPerStructure),
  })
  .describe('A skip list: a head and towers of linked levels.');
export type SkipListDecl = z.infer<typeof SkipListDecl>;

export const SkipListDeclInput = z
  .strictObject({
    ...shape,
    nodes: z
      .array(SkipListNodeInput)
      .max(LIMITS.elementsPerStructure)
      .optional()
      .describe('Nodes left to right; by default none.'),
  })
  .describe('A skip list: a head and towers of linked levels.');
export type SkipListDeclInput = z.infer<typeof SkipListDeclInput>;
```

- **Levels count from 0.** Level 0 is the bottom, which holds every node. A tower of `height` `h` has cells at levels `0` to `h − 1`. `maxLevel` and `height` are counts and levels are indices: `"maxLevel": 4` gives the levels 0 to 3. This is the convention of every position in the protocol (`Index` is zero-based), of the pseudocode (CONTRIBUTING: indices from 0) and of Python's `forward[0]`, and the one convention used everywhere below.
- **`maxLevel` is required.** It is the head's height, drawn in every frame, and the bound every `insert` is checked against. A default would be a guess that a later `insert` could fail against.
- **`nodes` are in row order**, left to right. The kind does not check that values increase, as `btree` does not check key order (ADR 0035): the module keeps keys sorted. Forward links follow the row order, not the values.
- **Generated ids.** `normalizeDecl` fills `nodes` with `[]` when it is missing, and gives a node without an id `e0`, `e1`, …, in order, skipping the ids the author wrote, as `btree` generates `k…` ids. A generated id never reads `head`.
- **The head is part of every skip list and is not declared.** It has no value, its height is `maxLevel`, it always stands leftmost, and it can be neither removed nor settled. Actions name it with the id `"head"` (`SKIP_LIST_HEAD`) wherever they name a tower. So no node may have that id:
  - `skipListSpec.declIds` lists `{ id: 'head', path: [] }` first, then each node's `{ id, path: ['nodes', k, 'id'] }`. `parseCurrent` (`packages/spec/src/parse.ts`) seeds the structure's set of used ids from `declIds`, so a node with the id `head` is a `DUPLICATE_ID` at `$.structures.<name>.nodes[k].id`, an inserted node with that id is a `DUPLICATE_ID` at its `element.id` (section 3), and `allocateId` never returns it. ADR 0037 likewise made an array's pattern ids part of its declared ids, so that a clash is a `DUPLICATE_ID`.
  - The head's entry comes first, when the set is still empty, so it is never itself reported and its path is never used.
  - Ids are case sensitive, so `Head` is an ordinary id.
- `skipListSpec.validateDecl` (`validateSkipListDecl`) refuses, with `INVALID_STRUCTURE`:
  - a node taller than `maxLevel`, at `['nodes', k, 'height']`: "Node "a" has height 5, but maxLevel is 4", hint "Raise maxLevel or lower the height.";
  - more than 1,000 elements, at `['nodes']`: "The skip list holds 1003 elements, one per level of each node; at most 1000 are allowed".
- **An element is a cell.** A skip list holds at most `LIMITS.elementsPerStructure` (1,000) elements, counting each level of each node as one, so a node of height `h` counts `h`, as a `btree` counts its nodes and keys together (ADR 0035). The head's cells do not count. This bounds the nodes to 1,000 and the forward links to 1,000 plus the head's 16 at most, without a second limit.

**Forward links are derived, not stored.** For a tower `u` (a node or the head) and a level `l` below its height, `next(u, l)` is the first node right of `u` in the row whose height is greater than `l`, or nil when there is none. Every cell has exactly one forward link, the last one of each level to nil. No action adds, removes or redirects a link: `insert` splices a node into every level it reaches at once and `remove` takes it out of all of them, so a link can never be stale or contradict the row.

### 3. The actions

In `packages/spec/src/kinds/skip-list.ts`, beside the declaration (`Index`, `Element`, `ElementInput`, `PointerName` and `LIMITS` from `common.ts`):

```ts
const NodeRef = ElementId.describe('A node id.');
const TowerRef = ElementId.describe('A node id, or "head" for the head.');
const Level = z
  .int()
  .min(0)
  .max(MAX_SKIP_LIST_LEVEL - 1)
  .describe('A level, from 0 at the bottom.');
const Cell = z
  .strictObject({ node: TowerRef, level: Level })
  .describe('The cell of `node` at `level`; in `links`, the link out of it.');
const Cells = z.array(Cell).max(LIMITS.elementsPerStructure);

const actions = <E extends z.ZodType>(element: E) =>
  z.discriminatedUnion('type', [
    z
      .strictObject({
        type: z.literal('insert'),
        index: Index,
        element,
        height: Height,
      })
      .describe(
        'Put a new node with a tower of `height` levels at row position `index` (equal to the number of nodes appends); it joins the forward links of every level it reaches.',
      ),
    z
      .strictObject({ type: z.literal('remove'), node: NodeRef })
      .describe(
        'Remove a node; at every level it reached, the links now pass it by.',
      ),
    z
      .strictObject({
        type: z.literal('highlight'),
        nodes: z.array(TowerRef).max(LIMITS.elementsPerStructure).optional(),
        cells: Cells.optional(),
        links: Cells.optional(),
      })
      .describe(
        'Highlight whole towers, single cells and the forward links out of cells (this step only).',
      ),
    z
      .strictObject({ type: z.literal('settle'), node: NodeRef })
      .describe('Mark a node as found (persists).'),
    z
      .strictObject({
        type: z.literal('pointer'),
        name: PointerName,
        node: TowerRef.nullable(),
      })
      .describe(
        'Point a named pointer at a node or the head; null removes it.',
      ),
  ]);

export const SkipListAction = actions(Element);
export const SkipListActionInput = actions(ElementInput);
```

- `skipListSpec.normalizeAction` is `normalizeElementField(action, ctx)` from `kinds/linear.ts`, as `linkedList`'s is: a bare `element` value gets the id `ctx.allocateId('e')`.
- `skipListSpec.introducedIds` gives `[{ id: element.id, path: ['element', 'id'] }]` for an `insert` (`elementFieldIds`) and nothing for the other actions.

#### Generated ids in `parseAction`

`parse.ts` does not change. What it does with a skip list's actions, against the code as it stands after ADR 0046:

- `insert` introduces exactly one id, and its shorthand generates one only when `element` is a bare value, in which case the action writes no id at all. So no generated id can meet an id written in the same action, and `normalizeAction` passes no `avoid` to `allocateId`.
- A generated id: `allocateId('e')` skips every id in the structure's set (the head, the declared nodes and every id introduced earlier in the trace, removed or not), reserves the one it returns and adds it to `allocated`. The duplicate check, `ids.has(ref.id) && !allocated.has(ref.id) && !wasAllocated(input, ref)`, then passes it twice over: `allocated` holds it, and `wasAllocated` is true, since the input's `element` is not an object. There is no false `DUPLICATE_ID`: with `e0` and `e1` used, a bare `insert` gets `e2`.
- A written id is checked like any other: `"head"`, a declared node's id, or an id introduced earlier in the trace, even of a node removed since (ADR 0007), is a `DUPLICATE_ID` at `steps[s].actions[a].element.id`.

#### `insert`

`{ "type": "insert", "index": i, "element": { "id": "n", "value": v }, "height": h }`, in a list of `c` nodes:

- **Checks, in this order:**
  1. `OUT_OF_RANGE` at `index` when `i > c`: `checkRange('a skip list', c, c + 1, [['index'], i])`.
  2. `OUT_OF_RANGE` at `height` when `h > maxLevel`: "height=5 is out of range for a skip list whose maxLevel is 4", hint "Valid values are 1 to 4.".
  3. `LIMIT_EXCEEDED` when the list would hold more than 1,000 elements: `checkCapacity('skip list', cells + h - 1)`, where `cells` is the sum of the nodes' heights. `checkCapacity` (`packages/core/src/kinds/common.ts`) refuses when `count >= limit`, so it guards one new element; an `insert` adds `h`, which fit only when `cells + h ≤ 1000`, that is when `cells + h − 1 < 1000`. ADR 0046's split with `copy` made the same correction for two.
  4. `DUPLICATE_ID` at `element.id` when `n` is the id of a node in the list or `"head"`.
- The reducer checks the id and the capacity itself, since `reduceSkipList` can be called without `parseAction`, as the core's own tests and property models call it (ADR 0046).
- **Effect:** the node takes row position `i`, with value `v` and height `h`. At each level `l < h` it links to what its predecessor at `l` linked to, and the predecessor now links to it. No mark changes, since marks name towers by id.

#### `remove`

`{ "type": "remove", "node": "n" }`:

- `INVALID_OPERATION` at `node` when it is `"head"` ("The head cannot be removed"), checked first; `NOT_FOUND` at `node` when no node has that id.
- **Effect:** the node goes. At each level it reached, its predecessor now links to its successor. Its marks go with it: the step's marks as below, its settled mark, and any pointer at it, as `linkedList`'s `remove` drops pointers at a removed node.

#### `highlight`

`{ "type": "highlight", "nodes"?: [tower, …], "cells"?: [{ "node", "level" }, …], "links"?: [{ "node", "level" }, …] }`:

- It replaces, for this step, all three sets: towers whose every cell is highlighted, single cells, and forward links named by the cell they leave. A field that is absent or `[]` empties its set. A later `highlight` in the same step replaces all three, and the next step clears them, as `btree`'s `highlight` does with `keys`, `nodes` and `links`.
- `"head"` is allowed in all three: the head's cells and links are what a search looks at first.
- **A link exists exactly when its cell does**, including the last link of a level, which leads to nil, so links are checked as cells are.
- **Errors**, field by field, entries in order: `NOT_FOUND` at `nodes[k]`, `cells[k].node` or `links[k].node` for an id that is neither `"head"` nor a node; `OUT_OF_RANGE` at `cells[k].level` or `links[k].level` when the level is not below the tower's height (`maxLevel` for the head), hint "Valid values are 0 to 2." for a tower of height 3.

#### `settle` and `pointer`

- `settle`: `INVALID_OPERATION` at `node` for `"head"` ("The head holds no key"), checked first; `NOT_FOUND` at `node` for an unknown id. Settling a settled node changes nothing. The mark lasts until the node is removed.
- `pointer`: `null` removes the name, and is no error when the name is not set. Otherwise `node` is `"head"` or a node, else `NOT_FOUND` at `node`. Pointers name towers, not cells (see Rejected): the level a search is on is shown by the cell it highlights.

#### Marks within a step

After every action, every mark names a tower and a cell that exist:

- `insert` creates cells and removes none, so it changes no mark.
- `remove` of the node `n` deletes exactly `n`'s cells and the links out of them. Every other link keeps its cell, and with it its scene key `<list>/link/<u>/<l>`; the links that led to `n` now lead to what `n` led to. So pruning by id is complete:
  - `marks.nodes` loses `n`;
  - `marks.cells` and `marks.links` lose every entry whose `node` is `n`;
  - `marks.settled` loses `n`, and every pointer at `n` is removed.
- **An empty set is left out.** `marks.nodes`, `marks.cells` and `marks.links` are never `[]`: a `highlight` leaves out a set it gives empty or not at all, a `remove` that prunes a set's last entry leaves it out, and `beginStep` removes all three. `beginStep` returns the state unchanged when all three are absent. `settled` and `pointers` are always present, as in every kind, `[]` and `{}` when empty.
- No mark can hold a level out of range: no action changes a tower's height, and the head's height is `maxLevel`.

**Across operations** the marks behave as `btree`'s do in the `b-tree` and `b-plus-tree` modules: the step's sets last one step, a `search` settles the node it finds, the settled mark stays through later operations until that node is removed, and the module's `clear` removes the pointer `x` between operations.

#### An example

`maxLevel: 3`, the nodes `n0` to `n3` holding 10, 20, 30 and 40 with heights 1, 3, 1 and 2: the list of the drawing in section 5. `insert 25` with height 2, then `delete 20`, as the module draws them. Each operation's first step points `x` at the head, and each `forward` step moves it:

| Step      | Actions                                                                                                                                            | What the reader sees                                          |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `forward` | `highlight` links `(head, 2)`, cells `(n1, 2)`; `pointer` `x` at `n1`                                                                              | at level 2, 20 is less than 25: `x` moves to 20               |
| `down`    | `highlight` links `(n1, 2)`                                                                                                                        | 20 links to nil at level 2: drop; 20 is level 2's predecessor |
| `down`    | `highlight` links `(n1, 1)`, cells `(n3, 1)`                                                                                                       | 40 is not less than 25: drop; 20 is level 1's predecessor     |
| `link`    | `insert` `index: 2`, `element: { "id": "n4", "value": 25 }`, `height: 2`; `highlight` nodes `n4`, links `(n1, 0)`, `(n1, 1)`, `(n4, 0)`, `(n4, 1)` | 30 is not 25: the tower of 25 appears after 20                |
| `down`    | `highlight` links `(head, 2)`, cells `(n1, 2)`                                                                                                     | 20 is not less than 20: drop; the head is the predecessor     |
| `down`    | `highlight` links `(head, 1)`, cells `(n1, 1)`                                                                                                     | the same at level 1                                           |
| `forward` | `highlight` links `(head, 0)`, cells `(n0, 0)`; `pointer` `x` at `n0`                                                                              | 10 is less than 20: `x` moves to 10                           |
| `unlink`  | `remove` `n1`; `highlight` links `(head, 2)`, `(head, 1)`, `(n0, 0)`                                                                               | 20 is found and its tower goes; three links now pass it by    |

After the insertion the levels read `head → 20 → ∅`, `head → 20 → 25 → 40 → ∅` and `head → 10 → 20 → 25 → 30 → 40 → ∅`; after the deletion `head → ∅`, `head → 25 → 40 → ∅` and `head → 10 → 25 → 30 → 40 → ∅`.

### 4. State in `@algomotion/core`

In `packages/core/src/kinds/skip-list.ts`:

```ts
export interface SkipListTower {
  readonly id: string;
  readonly value: Scalar;
  readonly height: number;
}

export interface SkipListData {
  readonly maxLevel: number;
  /** In row order, left to right; the head is not among them. */
  readonly nodes: readonly SkipListTower[];
}

export interface SkipListCell {
  /** A node id, or "head". */
  readonly node: string;
  readonly level: number;
}

export interface SkipListMarks {
  /** Towers highlighted this step. Never present and empty. */
  readonly nodes?: readonly string[];
  /** Cells highlighted this step. Never present and empty. */
  readonly cells?: readonly SkipListCell[];
  /** Links highlighted this step, by the cell they leave. Never present and empty. */
  readonly links?: readonly SkipListCell[];
  /** Nodes marked as found. */
  readonly settled: readonly string[];
  /** Named pointers to node ids or "head". */
  readonly pointers: Readonly<Record<string, string>>;
}

export interface SkipListState {
  readonly data: SkipListData;
  readonly marks: SkipListMarks;
}
```

- `init` copies `maxLevel` and the nodes (`id`, `value`, `height`) from the declaration, with the marks `{ settled: [], pointers: {} }`.
- `reduceSkipList` implements section 3, and `skipListKind` is `{ init, beginStep, reduce }`.
- `forwardLinks(data)` gives every forward link, `{ from, level, to }` with `to` a node id or `null` for nil, in one pass over the row per level, so `O(maxLevel × nodes)`. The layout, the core and recipe tests and the evals use it; the reducer needs no links.
- `packages/core/src/kinds/index.ts` exports the module, and `packages/core/src/registry.ts` registers `skipList` with `measureSkipList`, `mergeSkipListMetrics` and `layoutSkipList`; its `satisfies` check fails until the runtime matches the protocol.

### 5. Drawing

```
   ┌────┐              ┌────┐
2  │    │─────────────►│ 20 │───────────────────────►∅
   └────┘              └────┘
   ┌────┐              ┌────┐              ┌────┐
1  │    │─────────────►│ 20 │─────────────►│ 40 │───►∅
   └────┘              └────┘              └────┘
   ┌────┐    ┌────┐    ┌────┐    ┌────┐    ┌────┐
0  │    │───►│ 10 │───►│ 20 │───►│ 30 │───►│ 40 │───►∅
   └────┘    └────┘    └────┘    └────┘    └────┘
     ▲
     x
```

In `packages/core/src/layout/skip-list.ts`, with the shared helpers of `layout/common.ts`:

- **Metrics** (ADR 0008): `SkipListMetrics` is `{ slots, valueWidth, pointerRows, pointerWidth }`, the most nodes, the widest value (`maxWidth` in the value font), the most pointers on one tower and the widest pointer name over the trace; `mergeSkipListMetrics` takes the maximum of each. `maxLevel` comes from the declaration, which no action changes.
- **The title** is `titleItems(name, title, origin, o)`, as in every kind.
- **Cells.** Every cell, the head's included, is `w = cellWidthFor(valueWidth, o)` wide and `o.cellHeight` high (52 with `defaultLayoutOptions`, `packages/core/src/layout/options.ts`); there is no separate head width. `cellWidthFor` is `max(o.minCellWidth, ceilWidth(em × o.valueFontSize + 2 × o.cellPadding))`, so a value has `o.cellPadding` (14) of room on each side, more than the 10 a side that `fitProblems` (`packages/core/tests/scene-check.ts`) requires of a cell's text. The head is column 0 and the node at row position `k` is column `k + 1`, at `x(c) = left + c × (w + LINK_GAP)`, with `LINK_GAP` 40 as in `linkedList`. Level `l`'s row starts at `y(l) = top + (maxLevel − 1 − l) × (o.cellHeight + LEVEL_GAP)`, with `top = origin.y + titleRowHeight(o)` and `LEVEL_GAP` 4, the gap of table cells (ADR 0042): level 0 is the bottom row, as skip lists are drawn in textbooks.
- **Head cells** are `SceneBox`es with the key `<list>/head/<l>` for `l` from 0 to `maxLevel − 1`, and the text `''`, as `btree` draws an empty node.
- **Node cells** have the key `<list>/cell/<id>/<l>` and the node's value as text at every level, so the key a search compares at a level is in the cell it looks at.
- **A cell's role** is `'highlight'` when its tower is in `marks.nodes` or the cell in `marks.cells`, else `'settled'` when its node is settled, else `'default'`; `settledUnder` keeps the check mark of a settled cell under a highlight (ADR 0031).
- **A forward link is a `SceneEdge`** with the key `<list>/link/<from>/<l>` (`from` is `head` for the head), `directed: true` and the role `'highlight'` when `marks.links` has `(from, l)`, else `'link'`. It is horizontal, at the centre of row `l`, from the right side of its cell, `x(c_from) + w`, to the left side of its target's cell, `x(c_to)`. A link to nil ends at `x(c + 1)`, where `c` is the number of nodes in the frame.
- **Nil** is a `SceneText` `'∅'` with the key `<list>/nil/<l>`, the role `'label'` and `o.indexFontSize`, anchored at its middle at `x(c + 1) + NIL_WIDTH / 2`, at the centre of row `l`, with `NIL_WIDTH` 20. It is the null sign `linkedList` draws, and needs no word in either language (ADR 0045).
- **Level numbers**, when `o.showIndices`, are `SceneText`s with the key `<list>/level/<l>`, the text `String(l)`, the role `'index'` and `o.indexFontSize`, anchored at their end at `x(0) − 8`, at the centre of row `l`. The gutter they need is `ceilWidth(maxWidth(labels, o.fonts.value) × o.indexFontSize) + 8`, where `labels` are all of `'0'` to `String(maxLevel − 1)`: the widest, not the last, since digits differ in width in a proportional font, as `table` measures its row labels (`packages/core/src/layout/table.ts`).
- **Pointers** go below the bottom row, as in `linkedList` and `array`: `pointerItems(name, groupPointers(…), (c) => x(c) + w / 2, bottom, o)` with `bottom = y(0) + o.cellHeight`, the head being column 0. Nothing else is drawn below `bottom`.
- **The pointer band** opens only over the frames from the structure's first pointer to its last (ADR 0031), with the code of `layoutArray` (`packages/core/src/layout/array.ts`):
  - `const band = pointerAreaHeight(metrics.pointerRows, o);`
  - `const open = pointersShown !== false;`, since `LayoutInput.pointersShown` (`packages/core/src/kind.ts`) is absent when the band is open and `false` only when it is closed;
  - the block's `height` is `bottom − origin.y + (open ? band : 0)`;
  - and the block carries `...(open || band === 0 ? {} : { reserved: band })`, so a frame whose band is closed keeps its room in the scene's size, and every frame's scene is the same size, as `packages/core/tests/properties/engine.spec.ts` and `packages/recipes/tests/recipe-properties.ts` check.
  - **`pointerSpans` in `packages/core/src/layout/index.ts` must list `'skipList'`** beside `'array'` and `'linkedList'`. It is what finds the span of frames with pointers; `closedAt` passes `pointersShown: false` for every structure without a span, so a skip list left out of it would have its band closed in every frame, with its badges drawn outside its block.
- **Left and right.** `left = origin.x + max(overhang, gutter)`, with `overhang = max(18, badgeOverhang(metrics.pointerWidth, w, o))`, as in `linkedList`: `badgeOverhang(pointerEm, slotWidth, o)` (`packages/core/src/layout/common.ts`) is how far the widest badge, centred under a slot `slotWidth` wide, sticks out on each side, and every column, the head's included, is `w` wide. The gutter is 0 without level numbers. The block is `max((left − origin.x) + (slots + 1) × (w + LINK_GAP) + NIL_WIDTH + overhang, titleWidth(title, o))` wide. So a badge under the head, even with no nodes, starts at or right of `origin.x`, and a badge under the last node ends at most `overhang` right of its cell, inside the block; no item reaches left of the canvas or into the next structure.

**Everything is clear by construction:**

- Boxes never overlap: columns are `LINK_GAP` apart and rows `LEVEL_GAP` apart.
- A link at level `l` runs along the centre of row `l` from its cell to its target. Every node between them is shorter than `l + 1`, by the definition of `next`, so it has no cell in row `l`, and the link meets no box but its two ends. A link to nil passes only nodes shorter than `l + 1`, for the same reason, and ends before the nil mark.
- Value text and check marks are inside their boxes; nil marks are right of every cell, level numbers left of every cell, each on its own row's centre line, where only that row's links run, and they end before the links begin.
- Pointer badges and their arrows are below the bottom row, where nothing else is, and the title is above the top row.

**The canvas stays one size over the trace** (ADR 0008, 0025): its width follows `slots`, and its height `maxLevel` and `pointerRows`. The layout ignores `region` and the figure's layout, as `linkedList`'s does: a skip list is one row of towers in wide and narrow figures, main or side. A long list is wide, and figures scale to their frame (ADR 0033). An empty list draws the head and the nil marks, every head link going straight to nil.

**Animation** follows the keys: a node's cells slide when the row shifts, a new tower's cells and links appear, a removed one's leave, and a link that keeps its cell keeps its key, so when an `insert` or `remove` changes its target its arrowhead moves to the new one.

**Painters need nothing new.** Boxes, directed edges, texts, badges and arrows are what `linkedList` already draws through the SVG painter (`packages/svg/src/paint.ts`); TikZ converts the SVG painter's output; the player (`@algomotion/elements`), Typst and LaTeX draw through them. So `@algomotion/svg`, `@algomotion/tikz`, `@algomotion/elements`, `@algomotion/typst` and `@algomotion/latex` do not change. The roles `'highlight'`, `'settled'`, `'link'`, `'label'`, `'index'` and `'pointer'` already have colours in every built-in theme, light and dark (ADR 0030).

### 6. The module `skip-list`

`skip-list` (topic `lists`, title `{ en: 'Skip list', zh: '跳表' }`, capitalised as every structure module's title is, structure name `S`, kind `skipList`), in `packages/recipes/src/structures/skip-list/`, with `index.ts`, `model.ts`, `notation.ts`, `operations.ts` and `listings.ts` as `b-plus-tree` has, the operations `search`, `insert` and `delete`, and the sequence (ADR 0018). The module writes no version: the recorder writes `minimumVersion` of what it recorded, which is `"1.2"` because the document declares a skip list.

**Input.**

- `maxLevel`, from 1 to 8, default 4: enough for the module's 32 keys at Pugh's `p = 1/2`.
- **Keys are distinct safe integers**, from `Number.MIN_SAFE_INTEGER` to `Number.MAX_SAFE_INTEGER` (`z.int()`), with `-0` read as `0`, as `b-plus-tree` takes them (its `SafeKey` and `safeKey`): a key, or a number in text, outside that range is refused with a `RangeError` that names it, and a key given twice with "The key 30 is given twice".
- `from` is
  - keys inserted one by one, `[30, 10, 50]` or `"30 10 50"`, each with its default height;
  - towers, `[[10, 2], [30, 1]]` or `"10:2 30:1"`, a key and its height, in any order;
  - or `{ "maxLevel"?, "keys"?, "towers"? }`, with at most one of `keys` and `towers` (both are a `RangeError`, as `b-plus-tree` refuses `keys` with `tree`); `maxLevel` defaults to 4. `{}` and `{ "maxLevel": 3 }` give an empty list, as `b-plus-tree`'s object form does without `keys` or `tree`. The bare forms use `maxLevel` 4.
- A height is a safe integer from 1 to `maxLevel`, else a `RangeError` that names the key. An `insert`'s `height` is checked before the walk, also when the key turns out to be present.
- `after` gives `{ maxLevel, towers: [[key, height], …] }` in key order, which rebuilds the same list, heights included.
- At most `MAX_SIZE` (32) keys, and text of at most `MAX_TEXT` (4,096) characters. Arrays are refused past `MAX_SIZE` before any element is read, with `b-plus-tree`'s `guardArray`, and text with `b-plus-tree`'s `textOf`, `guardString` around `z.string().max(MAX_TEXT)`, so a value that is not a string fails without its length being read; the module's Draft 2020-12 JSON Schema says `maxItems: 32` and `maxLength: 4096`. `textOf` is exported today, but `guardArray` and `guardString` are not: they move to a place both modules import, or are exported from `b-plus-tree/notation.ts`, with no change to `b-plus-tree`'s behaviour.
- **A full list refuses a new key.** `insert` of a key not in a list of 32 keys throws `RangeError("The skip list is full: it holds at most 32 keys")` before any step is recorded, as `b-plus-tree`'s insert does with a full tree; an `insert` of a key already in a full list is the `present` step, which changes nothing.
- **Default heights are deterministic**, as the treap's default priorities are (`defaultPriority` in `packages/recipes/src/structures/treap/model.ts`): `defaultHeight(key, maxLevel)` takes the 32-bit hash that `defaultPriority` computes before it reduces it (the key's float64 bits, little-endian, with `-0` read as `0`; the low word xor `Math.imul` of the high word and `0x9e3779b1`; then the finaliser with `0x85ebca6b` and `0xc2b2ae35`), and returns 1 plus the number of trailing one bits of the hash, at most `maxLevel`. A height is then at least `j + 1` with probability `2^−j`, as Pugh's coin flips with `p = 1/2` give. It uses no `Math.random`, Node or DOM API, so a run repeats exactly (ADR 0018) and a chained run gives the heights the operations give one by one. It is the module's own function, so the treap's priorities do not change; unit tests pin its value for a few keys.
- **Ids are deterministic:** nodes `n0`, `n1`, … in order of creation, a starting list's in the order `from` gives them.

**Operations**, each Pugh's procedure in CLRS's style, starting from the head at level `top = max(1, tallest height) − 1`:

- `search` (`key`): at each level from `top` down to 0, follow forward links while the next key is less than `key`, a `forward` step each (highlight the link and the next cell, move `x`); at a level above 0, drop with a `down` step (highlight the link looked along and the cell it leads to, if any). After level 0, the next node holds `key` or not: `found` (settle it and highlight its level-0 cell) or `missing` (highlight the link). The result is `true` or `false`. Steps: `forward`, `down`, `found`, `missing`.
- `insert` (`key`, optional `height`, else the default height): the same walk, the narration naming each level's predecessor at its `down` step. A key already in the list changes nothing (`present`). Otherwise one `link` step inserts the node after level 0's predecessor and highlights the new node and the links that changed: the predecessors' at each level below the height, and the new node's own. The result is `null`. Steps: `forward`, `down`, `present`, `link`.
- `delete` (`key`): the same walk. A missing key changes nothing (`missing`). Otherwise one `unlink` step removes the node and highlights the predecessors' links, which now pass it by. The result is `null`. Steps: `forward`, `down`, `missing`, `unlink`.

**Listings.** Pseudocode in CLRS's conventions, in our own words (CLRS has no skip list, so the procedures follow Pugh's), and Python that runs as it stands with only the standard library: `SKIP-LIST-SEARCH(L, k)`, `SKIP-LIST-INSERT(L, k, lvl)` and `SKIP-LIST-DELETE(L, k)`, one listing per operation, with the step names above as `@anchor`s on the matching lines of both. The insert listing takes the new tower's height as `lvl` and lists `RANDOM-LEVEL(L)` beside it, the coin flips (`random.random() < 0.5` in Python) a caller would draw it from; the module never draws, and its `link` narration says whether the height was given or is the key's default.

**Both languages.** Every title, summary, narration, section and label is a `Text` with `en` and `zh` (ADR 0045), and the Chinese has no English words, only numbers and ids. 《算法导论》 has no skip list, so the Chinese uses the common terms: 跳表 (skip list), 关键字 (key), 层 (level), 高度 (height), 头节点 (head), 前向指针 (forward link), 前驱 (predecessor), 查找 (search), 插入 (insert), 删除 (delete). Narrations name values, not code: "第 2 层的前驱是 20", not `update[2]`.

### 7. Guide, conformance, tests and the files that count kinds

- **The MCP guide.** A new `packages/mcp/guide/kinds/skipList.md` documents the declaration, the head's id, levels from 0, derived links, a table row for every action and its errors, says that skip lists need `"version": "1.2"`, and ends with a complete example at 1.2. The rule for `version` in `packages/mcp/guide/overview.md` becomes: write `"1.0"`, `"1.1"` when the document uses a B+ tree field, or `"1.2"` when it declares a `skipList`. `INSTRUCTIONS` (`packages/mcp/src/instructions.ts`) adds "skip lists" to its list of structures, and the `plain` map of `packages/mcp/tests/guide.spec.ts` gains `skipList: 'skip lists'`. The `algomotion_guide` tool's description lists `kindNames` and picks the kind up by itself.
- **Conformance** (`conformance/`):
  - `spec/valid`: a declaration with written and generated ids, and an `insert` with a bare value and its generated id, at 1.2.
  - `spec/invalid`: a skip list in a `"1.0"` and in a `"1.1"` document (`VERSION_TOO_OLD` at `$.version`); a node with the id `head` (`DUPLICATE_ID` at `$.structures.S.nodes[k].id`); an `insert` whose `element.id` is `head` or an id used earlier (`DUPLICATE_ID`); a node taller than `maxLevel` and a list of more than 1,000 elements (`INVALID_STRUCTURE`).
  - `core/valid`: the insertion and deletion of section 3, with the expected states and marks, and a `highlight` followed by a `remove` in the same step, which prunes every set.
  - `core/invalid`: one fixture for each reducer error of section 3.
  - `layout`: the list of section 5 with a highlighted cell and link, a settled node, a pointer at the head and one at a node; and an empty list.
  - `spec/invalid/version-newer-minor.json` uses `"1.2"` as a version newer than the reader's; it moves to `"1.3"`. So does `checkVersion('1.2')` in the test "rejects a newer minor version with a hint to update algomotion" of `packages/spec/tests/version.spec.ts`. That file's tests "for a reader of 1.0 to 1.2" pass their own range and stay.
- **Tests that pin the version or count the kinds** change with the implementation:
  - `packages/spec/tests/btree.spec.ts`, "adds protocol 1.1 with its two features, and a schema of 1.1", asserts `PROTOCOL_VERSIONS`, `PROTOCOL_VERSION`, the whole feature list, `SCHEMA_ID` and the schema's `version` enum at 1.1. It keeps checking that the two B+ tree features have `since: '1.1'`, and the assertions on the whole lists and on the newest version move, at 1.2, to `packages/spec/tests/skip-list.spec.ts`.
  - `packages/recipes/tests/readme.spec.ts`: `expect(kindNames).toHaveLength(12)`, "twelve structure kinds" in `README.md` and "十二种数据结构" in `README.zh-CN.md`. The module counts it checks follow `algorithms.length`, which grows by four (the sequence and its three operations), from 166 to 170.
  - `apps/site/tests/unit/guide.spec.ts`: `expect(checked).toBe(13)` becomes 14, for the skip list's example; its check that the examples cover every kind of `kindNames` then holds with twelve.
  - `packages/core/tests/properties/`: `generators.ts` gains the kind's declarations and actions, and its `declIds` includes the head's id, so that no generated node takes it (its `introducedIds` gives only the id each `insert` introduces); `models.ts` lists it as modelled; `invariants.ts` gains its case. `engine.spec.ts` runs every kind of `kindNames` and needs nothing else.
  - `packages/core/src/layout/index.ts`: `pointerSpans` lists `'skipList'` (section 5).
  - `packages/mcp/tests/guide.spec.ts`: its `plain` map, in "names every kind in the guide tool and the instructions", gains `skipList: 'skip lists'`, which `INSTRUCTIONS` must contain.
  - `packages/recipes/tests/properties/lists.spec.ts`, beside the `lru-cache` properties, holds the module's fast-check properties listed below.
  - `evals/src/checks.ts`: `StateOf` gains `skipList: SkipListState`. `evals/tests/tasks.spec.ts`, "reject the answer declared up front", writes `version: '1.0'`; it writes `minimumVersion({ structures, steps })` instead and gains a `skipList` case (`{ nodes: data.nodes }`), so that the document declaring the answer up front is refused for what it shows, not for its version.
- **Docs that name the protocol version or the kinds** are brought up to date in the implementation: the status paragraph, the "Structures" table (a `skipList` row) and the "Packages" paragraph of `README.md`, and the status section of `README.zh-CN.md` (only skip list documents say `1.2`); `packages/spec/README.md` (its opening line, `PROTOCOL_VERSION` (`'1.2'`) and when `minimumVersion` gives `'1.2'`); and the site's document guides, `apps/site/src/docs/guides/documents.ts` and `apps/site/src/docs/guides/zh/documents.ts`, which gain a `skipList` section with its fields and an example, say `"1.2"` in their notes on versions, and give the schema id as `urn:algomotion:schema:visualization:1.2` in both places each names it. The package READMEs that count kinds or modules: `packages/spec/README.md` ("the eleven structure kinds, from `array` to `plane`" and "166 algorithms"), `packages/core/README.md` and `packages/elements/README.md` ("166 algorithms"), and `packages/recipes/README.md` ("166 modules"), which become twelve kinds, from `array` to `skipList`, and 170. `docs/roadmap.md` checks its "skip list" item with the pull request number. `evals/README.md`, "Adding a task", already says where a task for a later kind goes (`src/tasks-kinds.ts`) and that its reference solution goes to `evals/tests/references.ts`, which gains the task's reference. Examples that say `"1.0"` or `"1.1"` stay: they use nothing new.
- **Spec tests** (`packages/spec/tests/skip-list.spec.ts`): the declaration and its defaults, generated node ids skipping written ones, `declIds` with the head first, every `validateDecl` issue, each action's schema, the feature, `minimumVersion` (`'1.2'` with a skip list, else as before), `checkFeatures` for a skip list in a 1.0 and a 1.1 document, the schema's `version` enum and id. `parseAction`: a bare `insert` gets a fresh `e…` id with no `DUPLICATE_ID`, also when earlier actions used `e0`, `e1`, …; a written `element.id` that is `head`, a declared node's or one used earlier is refused with `DUPLICATE_ID` at `element.id`; a node with the id `head` is refused at its `id`.
- **Core tests:** the reducer against hand-computed states for each action and each error, including direct `reduceSkipList` calls with an `element.id` that is `head` or an existing node's (`DUPLICATE_ID`), and an `insert` of height 4 into a list of 996 elements (accepted) and of 997 (`LIMIT_EXCEEDED`); `beginStep`; `forwardLinks` against the definition of `next`; a `highlight` followed in the same step by a `remove`, which prunes `nodes`, `cells` and `links` and leaves out each that empties, and drops the settled mark and pointers. A model in `packages/core/tests/properties/skip-list-model.ts` with `skipListProblems`: ids unique and never `head`, heights from 1 to `maxLevel`, at most 1,000 elements, every mark naming a tower that exists (`head` allowed except in `settled`) at a level below its height, and the three sets absent or not empty; its model prunes as the reducer does, and the property tests generate same-step `highlight` and `remove` sequences. The scene invariants run over the new fixtures, and a layout test checks over random lists that no link crosses a box other than its two ends and that no text or badge overlaps a box, a link or another text.
- **Module tests:** against an independent reference skip list in `packages/recipes/tests/skip-list-reference.ts`, built on Pugh's forward arrays (search results, and the exact towers and heights after each operation); every step name reached on random inputs; refusals of bad input (safe integers, `-0`, a key twice, heights out of range, text past 4,096 characters, arrays past 32 refused with zero element reads, counted through a `Proxy`); the JSON Schema of every module; Chinese narrations with no English; the emitted Python run as it stands in `python3 -I` and `python3 -I -O`, from the starting list and with the same heights, giving the module's towers and results. Fast-check properties, run locally with `FUZZ_RUNS=2000`, after every operation of random sequences:
  - the row holds every key stored and no other, strictly increasing;
  - each node's height is from 1 to `maxLevel` and never changes after its insertion;
  - at every level `l`, the links of `forwardLinks` from the head visit exactly the nodes taller than `l`, in increasing key order, and end at nil;
  - `search` returns whether the key is stored; an `insert` of a stored key and a `delete` of a missing one leave the list as it was;
  - the same input gives the same document twice, and a chained run gives what each operation's module gives from the previous `after` (ADR 0018).
- **An eval task**, `skip-list-insert` in `evals/src/tasks-kinds.ts` (`kinds: ['skipList']`), with its reference solution in `evals/tests/references.ts`, asks for an insertion into a given list with a given height. Its check reads the final towers and heights in order, and that some step before the node appears highlights a link at the top level in use, so the search is shown starting from the top.
- **By eye:** search, insert and delete, a tower as tall as `maxLevel` and an empty list, in the gallery and the player, light and dark.

### 8. In pull requests

This record is merged on its own. The implementation follows in `feat/skip-list`: protocol 1.2 and the kind (spec and its schema, core state, reducer, layout, guide, conformance, and the tests and docs listed in section 7), then the module and the eval task, with the READMEs and the roadmap updated as other structure modules have done. If one pull request would be hard to review, it splits there, and the roadmap notes the split.

### Rejected

- **Skip lists in `linkedList`**, with a height per node and per-level `next` fields. Links of several levels would be drawn over one row, on top of each other, a node would still be one box with nowhere to mark a level, and a 1.x `linkedList` would mean different things depending on a field elsewhere in its declaration.
- **Skip lists in `graph` or `table`.** The graph layout has no columns or rows to keep towers and levels aligned (ADR 0013); a table draws no arrow between cells that do not touch (ADR 0042), which is every link that skips a node.
- **Links as state**, declared and changed by `link` actions per level, as `linkedList` keeps them. The links are a function of the row and the heights, so stored links could contradict both, every insertion and deletion would need a step per level to relink, and a forgotten one would leave a list that no skip list is. The levels a step relinks are shown by highlighting their links.
- **Levels counted from 1**, as Pugh numbers them. Every other position in the protocol, the pseudocode and Python count from 0; `height` and `maxLevel` stay counts, which is what Pugh's "level" of a node is.
- **A declared head**, as a node with an id the author picks. It has no value, every list has one, and it must be leftmost and as tall as `maxLevel`; declaring it would only add ways to get it wrong.
- **Naming the head without a reserved id**, with `null` in `node`: `null` already removes a pointer. A separate field, such as `"head": true`, would double the ways to name a tower in every action.
- **Pointers at a cell**, a node and a level. A badge needs a place beside its cell that no link crosses, and in a row every place beside a cell is crossed by the links of its level; gaps between rows tall enough for badges would double the list's height. The level a search is on is the cell it highlights, and a per-level predecessor is named in the narration. A pointer's `level` could later be an optional field, which is an addition.
- **A nil tower**, a column of boxes or a `+∞` sentinel at the right. `∅` is how `linkedList` draws nil, it needs no word in either language, and an end column would look like a node.
- **Drawing only the levels in use**, the tallest tower's, instead of `maxLevel`. A mark on a head cell above the tallest tower would have no cell to draw on, and the head would change height during the trace.
- **Counting nodes, not cells, toward the 1,000 elements.** A thousand nodes of height 16 would make 16,000 cells and links; cells are what is drawn.
- **More actions now** (`set`, `visit`, `compare`, `annotate`, or a `promote` that raises a tower one coin flip at a time). The three procedures do not need them: highlights show comparisons, and Pugh chooses a height before splicing the node in. Each can come later as a 1.x addition.

## Consequences

- Skip list figures show towers in key order beside the head, the express lanes passing over short towers, and a search walking right and down.
- **Public interfaces:** protocol 1.2: the `skipList` kind with its declaration and five actions, and the feature `skip lists`. In `@algomotion/spec`, `PROTOCOL_VERSIONS`, `PROTOCOL_VERSION`, `PROTOCOL_FEATURES`, `SCHEMA_ID` and the schema, `kindNames`, and `SkipListDecl`, `SkipListDeclInput`, `SkipListAction`, `SkipListActionInput`, `SkipListNode`, `skipListSpec`, `validateSkipListDecl`, `usesSkipLists`, `MAX_SKIP_LIST_LEVEL` and `SKIP_LIST_HEAD`. In `@algomotion/core`, `SkipListState`, `SkipListData`, `SkipListTower`, `SkipListCell`, `SkipListMarks`, `skipListKind`, `forwardLinks`, `SkipListMetrics`, `measureSkipList`, `mergeSkipListMetrics` and `layoutSkipList`. In `@algomotion/recipes`, the module `skip-list`. The guide's `kinds/skipList.md` and its rule for `version`.
- 1.0 and 1.1 documents, states and scenes stay as they are. Skip list documents say `"1.2"`, and 1.0 and 1.1 readers refuse them with a hint to update, which is what ADR 0043 promised.
- The schema grows by one declaration, five actions and one version, the spec bundle by the kind and its predicate, the core by a reducer and a layout. `npm run sizes` measures it against `docs/sizes.md`. No painter, theme or player code changes.
- A kind is added for the first time since 1.0, and with it the twelfth guide section, the twelfth document example on the site and the kind counts of the READMEs; section 7 lists every file that pins a count or a version.
- Later 1.x additions follow the same pattern: a kind, action or optional field, a named feature since its version, and fixtures that refuse it in an older document.
