# 0046. B+ trees extend the `btree` kind in protocol 1.1

## Status

Accepted

## Context

The roadmap's "After 1.0" list has "B+ tree, skip list" as its next structures item, and ADR 0035 ends with "B+ trees, after 1.0, can build on the same drawing". The requirements list the B+ tree under "Not in 1.0" (`docs/requirements.md`), so it comes after 1.0, as the binomial heap did.

A B+ tree differs from a B-tree in three ways that a reader sees:

- **Every key is in a leaf.** An inner node holds **separators**, which only route a search: a key less than separator `i` is in the subtree of child `i`, and a key at least separator `i` is in a subtree to its right. A separator usually has the value of a leaf key, but it is a different cell: the leaf key is data, the separator is a signpost.
- **The leaves are linked** left to right, so a range search finds its first key once and then walks along the leaves without going back up.
- **Splits, merges and borrows between leaves treat the separator differently** from the same operations between inner nodes, which behave as in a B-tree.

The protocol is 1.0 (ADR 0043), and its `btree` kind (ADR 0035) cannot draw these:

1. **No leaf links.** A declaration has `nodes`, `root`, `label` and `place`, and the drawing has child edges only. There is nothing a range search can walk along, or a reader can see it walk along.
2. **`split` moves the middle key.** The reducer (`packages/core/src/kinds/btree.ts`) takes key `⌊(k − 1)/2⌋` of the child out of it and puts it into the parent, and needs at least 3 keys. A B+ tree leaf split keeps every key in the two leaves and puts a _copy_ of the right leaf's first key into the parent. That copy is a new cell, which needs a new id, and no 1.0 action creates a key in an inner node (`insertKey` refuses one).
3. **`merge` pulls the separator down.** It joins child `index`, the parent's key `index` and child `index + 1`. Two B+ tree leaves merge without the separator, which is dropped: it routed between two leaves that are now one, and it is not a key of the tree. `merge` followed by `removeKey` would pass through a state with the separator inside a leaf, which is wrong, and `removeKey` cannot reach a separator anyway.
4. **`borrow` rotates through the parent.** The parent's separator falls into the child and the sibling's nearest key rises in its place. Between B+ tree leaves the sibling's nearest key moves straight into the child, and the separator stays where it is but takes the value of the right leaf's new first key. No 1.0 action sequence does this without a wrong state in between, or without the moved key losing its id.

ADR 0043 says how the protocol grows after 1.0: a 1.x minor version only adds (an optional field, a new action, a new kind, a new mark, a new value of an open set, a wider limit), every 1.0 document stays valid and means the same, unknown fields are errors, and writers write the oldest version that holds what a document uses. B+ trees are the first addition after 1.0, so this record also introduces 1.1.

## Decision

**Protocol 1.1 extends the `btree` kind with one declaration field and four action fields**: `leafLinks` on the declaration, `copy` on `split`, `drop` on `merge`, `relabel` on `borrow`, and `links` on `highlight`. A new module, `b-plus-tree`, draws B+ trees with them. No kind, action or scene item is added, and no 1.0 field changes.

### 1. Protocol 1.1

In `packages/spec/src/version.ts`:

- `PROTOCOL_VERSIONS` becomes `['1.0', '1.1']`, so `PROTOCOL_VERSION`, the newest, is `'1.1'`.
- `PROTOCOL_FEATURES`, empty at 1.0, gets its first two entries, both `since: '1.1'`:

| `name`               | `usedBy` is true when the document has                                                                                                  |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `leaf links`         | a `btree` structure whose declaration has `leafLinks` (with either value), or an action on a `btree` that is a `highlight` with `links` |
| `B+ tree separators` | an action on a `btree` that is a `split` with `copy`, a `merge` with `drop`, or a `borrow` with `relabel`                               |

- The two predicates are defined beside the kind in `packages/spec/src/kinds/btree.ts` and listed in `PROTOCOL_FEATURES`. An action is "on a `btree`" when its `target` names a structure of kind `btree`. They read both the authoring form (which the recorder passes to `minimumVersion`) and the canonical form (which `parseVisualization` passes to `checkFeatures`): a field counts as used when it is present.
- `UPGRADED_VERSIONS` and `upgradeDocument` do not change: a 0.x document is still relabelled `"1.0"`, which is what it is.
- The JSON Schema (`packages/spec/schema/visualization.schema.json`) is regenerated with `npm run generate:schema -w @algomotion/spec`: `version` becomes the enum `["1.0", "1.1"]`, and the new fields appear on the `btree` declaration and actions. `SCHEMA_ID` follows `PROTOCOL_VERSION` as it does today and becomes `urn:algomotion:schema:visualization:1.1`; documents do not carry the id (ADR 0043, section 5), so none changes.

What this means for documents:

- **Every 1.0 document stays valid and is drawn exactly as before.** All the new fields are optional, and without them the declaration, every action, the state and the scene are what they are at 1.0.
- **A document that says `"1.0"` and uses a 1.1 field is refused** with `VERSION_TOO_OLD` at `$.version` ("The document uses leaf links, which need protocol version "1.1", but its version is "1.0""; hint: set `"version"` to `"1.1"`). The schema accepts the fields whatever the version, as it does for every feature; the feature check is what ties them to 1.1, and its error comes first in the list (`parse.ts` puts it at the front).
- **A 1.0 reader refuses a 1.1 document** with `UNSUPPORTED_VERSION`, telling the reader to update, as today. Since writers write the oldest version that holds what a document uses, only B+ tree documents say `"1.1"`: every other module, and every document a person or model writes without the new fields, still says `"1.0"` and is read by 1.0 readers, such as copies of the player embedded in pages or Typst and LaTeX packages from an earlier release.
- `checkVersion` keeps naming the newest version in its hints, since it runs before the document is read and cannot know what it uses. The `UPGRADED_VERSION` warning of `algomotion_validate` and `algomotion validate` (`packages/mcp/src/validate.ts`) names `"1.0"`, the version a 0.x document is read as, instead of `PROTOCOL_VERSION`, which would now wrongly say `"1.1"`.
- Diagnostic codes do not change, and none is added (ADR 0043).

### 2. The declaration: `leafLinks`

`BTreeDecl` and `BTreeDeclInput` gain:

```ts
leafLinks: z
  .boolean()
  .optional()
  .describe(
    'Link each leaf to the next one, left to right, as a B+ tree does (protocol 1.1).',
  ),
```

- **The leaves, in order,** are the nodes without children, in the order a depth-first walk from the root meets them, taking children in order. That is the order they are drawn in, left to right. With `leafLinks: true`, each leaf but the last has a directed link to the next one. A tree whose root is a leaf has one leaf and no link.
- **The links are not state an action changes.** They follow from the shape in every frame, so every action keeps them right: a `split` of a leaf puts the new leaf after the old one in the chain, a `merge` of two leaves takes the right one out of it, and `grow` and `shrink` do not change it. No action adds, removes or reorders a link.
- `leafLinks: false` and no `leafLinks` mean the same: no links. The canonical form keeps the field as written, so a document that says `false` still counts as using the feature, since a 1.0 reader would refuse the field.
- The kind does not check that leaves are level or that the tree is a B+ tree, as it does not check that a `btree` is a B-tree (ADR 0035). Links join consecutive leaves at any depth.
- The declaration is refused for nothing new: `leafLinks` adds no rule to `validateBTreeDecl`.

### 3. The actions: what happens to the separator

Each new field changes what one action does with the separator; without it the action is the 1.0 action. Each applies to leaves only. An inner node's split, merge and borrow stay as in a B-tree, which is also what a B+ tree does with them.

| Action      | New field | Canonical type                                                                                 | Authoring form                   |
| ----------- | --------- | ---------------------------------------------------------------------------------------------- | -------------------------------- |
| `split`     | `copy`    | `ElementId`: the id of the new separator                                                       | an id, or `true` to generate one |
| `merge`     | `drop`    | `z.literal(true)`                                                                              | the same                         |
| `borrow`    | `relabel` | `z.literal(true)`                                                                              | the same                         |
| `highlight` | `links`   | `z.array(NodeRef).max(LIMITS.elementsPerStructure)`: leaves whose outgoing link is highlighted | the same                         |

`drop` and `relabel` are flags: `false` would be a second spelling of the 1.0 action, so the schema allows only `true`. In `packages/spec/src/kinds/btree.ts` the `actions` factory, which already takes the schema of `key`, also takes the schema of `copy`, so `BTreeActionInput` accepts `copy: true` and `BTreeAction` only an id. `btreeSpec.normalizeAction` turns `copy: true` into `copy: ctx.allocateId('k', [input.newNode])`, as it turns a bare `insertKey` value into a key. `btreeSpec.introducedIds` adds `{ id: copy, path: ['copy'] }` to a `split` with `copy`, after `newNode`, so a reused id is refused with `DUPLICATE_ID` like any other new id (ADR 0007).

#### Generated ids in `parseAction`

`copy: true` is the first shorthand that generates an id in a field whose authoring value is not missing, and the first that generates one beside an id written in the same action. `parseAction` (`packages/spec/src/parse.ts`) changes in two ways, so that neither case misfires:

1. **It records the ids it allocates.** The `allocateId` it hands to `normalizeAction` adds each id it returns to a set, `allocated`, kept for this one action, and the duplicate check skips an introduced id in that set: `ids.has(ref.id) && !allocated.has(ref.id) && !wasAllocated(input, ref)`. Today only `wasAllocated` decides, and it treats an id as generated only when the input holds no value at the id's path (the value is `undefined`, or a step of the path is not an object, as with a bare `insertKey` value). At `['copy']` the input has `true`, so without the set the id just reserved for the copy would be reported as a `DUPLICATE_ID` of itself. `wasAllocated` stays, so every 1.0 shorthand is checked exactly as before.
2. **A generated id avoids the ids written in the same action.** `ActionContext.allocateId(prefix, avoid?)` (`packages/spec/src/kinds/kind.ts`) takes an optional list of ids to skip besides those already used, and `btreeSpec.normalizeAction` passes the action's `newNode`. Normalisation runs before `introducedIds` registers `newNode`, so without it `{ "newNode": "k0", "copy": true }`, in a tree that has not used `k0`, would generate `k0` for the copy too, and the `allocated` set of change 1 would hide the collision. Callers that pass no `avoid` allocate as today.

An explicit `copy` is checked like any written id: one used earlier in the trace, or equal to the action's `newNode`, is refused with `DUPLICATE_ID` at `copy`.

#### `split` with `copy`: a leaf split copies its separator up

`{ "type": "split", "node": x, "index": i, "newNode": n, "copy": s }`: child `i` of `x`, a leaf `y` with `k` keys, splits at `m = ⌊k/2⌋`.

- `y` keeps its id and its first `m` keys; the new leaf `n` gets the other `k − m` keys, from key `m` on, and becomes child `i + 1` of `x`.
- A new key with the id `s` and the value of key `m` (the first key of `n`) goes into `x` at position `i`. Key `m` itself stays in `n`, with its id and marks; the copy starts with no marks.
- `y` needs at least 2 keys, so both leaves keep at least one. The left leaf is never the larger: `⌊k/2⌋ ≤ ⌈k/2⌉`. For a full leaf of a tree of minimum degree `t` (`2t − 1` keys) the cut is at `t − 1`, so the leaves get `t − 1` and `t` keys, and the copied key is the one a B-tree split would move.
- Pointers and notes on `y` stay on `y`. `n` comes after `y` in the leaf chain.

#### `merge` with `drop`: two leaves merge without their separator

`{ "type": "merge", "node": x, "index": i, "drop": true }`: children `i` and `i + 1` of `x`, both leaves, become one.

- Child `i` keeps its id and gets its keys followed by those of child `i + 1`, in order, with their ids and marks. Child `i + 1` goes, and its pointers and note move to child `i`, as in a 1.0 `merge`.
- `x`'s key `i`, the separator, is removed, with its marks, as `removeKey` removes a key.
- The merged leaf may hold at most 32 keys: the sum of the two leaves' keys, without the `+ 1` of a 1.0 `merge`.

#### `borrow` with `relabel`: a key moves between leaves and the separator follows

`{ "type": "borrow", "node": x, "child": c, "from": side, "relabel": true }`: child `c` of `x` and its sibling on the side `from`, both leaves, are separated by `x`'s key `c` (from `"right"`) or `c − 1` (from `"left"`).

- From `"right"`: the sibling's first key moves to the end of child `c`. The separator keeps its id and marks and takes the value of the sibling's new first key.
- From `"left"`: the sibling's last key moves to the front of child `c`. The separator keeps its id and marks and takes the value of the key that moved, child `c`'s new first key.
- The moved key keeps its id and marks. No key is created or removed, so no leaf key is duplicated or lost. The separator's change of value is a relabelling, as `setKey` is: its cell stays and shows the new value.
- The sibling needs at least 2 keys, so that both leaves keep one and the separator has a value to take.

#### `highlight` with `links`: a range search walks the chain

`{ "type": "highlight", "links": [leaf, …] }` highlights, for this step, the link out of each named leaf to the next one, beside any keys and nodes the same action highlights. Like `keys` and `nodes`, a later `highlight` in the same step replaces the set, and the next step clears it. A range search highlights the link it follows from one leaf to the next.

**A highlighted link stays a link for the rest of the step.** Only a merge of two leaves, with or without `drop`, changes which leaves have an outgoing link: every other action keeps each leaf a leaf, and a leaf `split` only puts a new leaf after an existing one, whose link then leads to it. So a `merge` of the leaves `l` (child `index`) and `r` (child `index + 1`) prunes `marks.links`:

- it removes `r`, which no longer exists;
- it removes `l` when `l` is now the last leaf, with no link out of it. Otherwise `l` stays: its link, now to the leaf after `r`, keeps the scene key `<tree>/leaf-link/<l>`, and the mark follows the key, as a moved key's marks follow it (ADR 0035).

The highlight on `r` is not handed to `l`. `handOver`, which today moves pointers and notes and drops `r` from `marks.nodes`, does this pruning too, so after every action each id in `marks.links` is a leaf that has a next leaf.

**An empty set is left out.** `marks.links` is never `[]`: a `highlight` without `links` or with `links: []` leaves it out, a merge that prunes its last id leaves it out, and `beginStep` leaves it out. `beginStep` returns the state unchanged only when `keys`, `nodes` and `links` are all empty.

#### Edge cases

- **The root is a leaf and full.** As in a B-tree: `grow` puts a new root with no keys above it, and `split` with `copy` splits the old root into two leaves under the new root, which receives the copy. The tree has two leaves and one link.
- **The last two leaves merge.** `merge` with `drop` on the root's only key leaves the root with no keys and one child, a valid shape, and `shrink` follows, as in a B-tree; the merged leaf becomes the root, and the chain has one leaf and no link.
- **The minimum degree.** The kind enforces no minimum degree and no order (ADR 0035). The module uses CLRS's minimum degree `t`, from 2 to 5: every node but the root holds `t − 1` to `2t − 1` keys, so an inner node has `t` to `2t` children (order `2t` in the other common convention). The root holds 1 to `2t − 1` keys, or 0 to `2t − 1` when it is a leaf. These bounds are the module's, not the kind's.

#### Errors

New errors, with the field each names. The 1.0 errors of each action are checked first and stay as they are, except two bounds the new forms replace: a split with `copy` needs 2 keys, not 3, and a merge with `drop` counts the two leaves' keys without the separator.

- `split` with `copy`: `DUPLICATE_ID` at `copy` for an id already used in the trace, including `newNode`'s; `INVALID_OPERATION` at `copy` when child `index` has children ("an inner node's middle key moves up; only a leaf split copies it"), checked before its keys are counted; `INVALID_OPERATION` at `index` when the leaf has fewer than 2 keys; `LIMIT_EXCEEDED` when the tree would hold more than 1,000 elements, since the split adds two, the node and the copy.
  - The reducer checks the id and the capacity itself, since `reduceBTree` can be called without `parseAction`, as the core's own tests and property models call it. A `copy` that names a node or key of the tree, or equals `newNode`, is `DUPLICATE_ID` at `copy`, as `newNode` is checked against the tree today.
  - `checkCapacity` (`packages/core/src/kinds/common.ts`) refuses when `count >= limit`, so it guards one new element. Two fit only when `countElements() + 2 <= 1000`, so the split with `copy` calls `checkCapacity('B-tree', countElements() + 1)`, where the 1.0 split calls it with `countElements()`.
- `merge` with `drop`: `INVALID_OPERATION` at `drop` when the two children have children ("inner nodes merge around their separator"); `LIMIT_EXCEEDED` at `index` when the merged leaf would hold more than 32 keys.
- `borrow` with `relabel`: `INVALID_OPERATION` at `relabel` when the two children have children; `INVALID_OPERATION` at `from` when the sibling has fewer than 2 keys.
- `highlight` with `links`: `INVALID_OPERATION` at `links` when the declaration has no `leafLinks: true`; `NOT_FOUND` at `links[k]` for a node that does not exist; `INVALID_OPERATION` at `links[k]` for a node with children, or for the last leaf, which has no link.

#### An example

A tree with `t = 2`, starting from `r [30] (a [10 20 25], b [30 40])`; the copy the first action makes has the id `s1`:

| Action                                                   | Tree after it                              | What the reader sees                                  |
| -------------------------------------------------------- | ------------------------------------------ | ----------------------------------------------------- |
| `split` `node: r`, `index: 0`, `newNode: c`, `copy: s1`  | `r [20 30] (a [10], c [20 25], b [30 40])` | a copy of 20 appears in `r`; 20 and 25 slide to `c`   |
| `borrow` `node: r`, `child: 0`, `from: right`, `relabel` | `r [25 30] (a [10 20], c [25], b [30 40])` | 20 slides into `a`; `s1` now reads 25                 |
| `merge` `node: r`, `index: 0`, `drop`                    | `r [30] (a [10 20 25], b [30 40])`         | `s1` fades out of `r`; 25 slides into `a`             |
| `borrow` `node: r`, `child: 1`, `from: left`, `relabel`  | `r [25] (a [10 20], b [25 30 40])`         | 25 slides into `b`; the root's separator now reads 25 |

The leaf chain is `a → c → b` after the first row and `a → b` after the third.

### 4. State in `@algomotion/core`

In `packages/core/src/kinds/btree.ts`:

- `BTreeData` gains `leafLinks?: true`, which `init` sets when the declaration says `leafLinks: true` and no action changes. The reducer needs it to check `highlight` with `links`, since it does not see the declaration.
- `BTreeMarks` gains `links?: readonly string[]`, the leaves whose outgoing link is highlighted this step. `beginStep` clears it with `keys` and `nodes`, and a `merge` of two leaves prunes it (section 3). It is never present and empty.
- Both fields are present only when they hold something, so **a 1.0 trace replays to exactly the states it has today**, and the existing core conformance fixtures do not change.
- `leavesInOrder(data)` gives the leaves in chain order; the reducer and the layout both use it.
- `reduceBTree`'s `split`, `merge` and `borrow` cases branch on `copy`, `drop` and `relabel` after their shared checks. Without the fields they run exactly as at 1.0.

### 5. Drawing

```
                 ┌────┐
                 │ 30 │
                 └────┘
                ╱      ╲
   ┌────┬────┐           ┌────┬────┬────┐
   │ 10 │ 20 │           │ 30 │ 40 │ 50 │
   └────┴──┬─┘           └─▲──┴────┴────┘
           └───────────────┘
```

In `packages/core/src/layout/btree.ts`:

- **A leaf link is a `SceneEdge`** with the key `<tree>/leaf-link/<leaf>`, named by the leaf it leaves, `directed: true` (a B+ tree's leaves point forward), and the role `'link'`, or `'highlight'` when `marks.links` has its leaf.
- **It runs in a lane under the leaves**, with two bend points in `via`: from the bottom of the leaf's last cell, a quarter of a cell in from its right end, down to the lane, across, and up into the bottom of the next leaf's first cell, a quarter of a cell in from its left end, where the arrowhead points up. The lane is `LEAF_LANE` (14 px to start with) below the bottom of the lower of the two leaves.
- **It is clear of everything else by construction.** Key cells, and the settled check mark inside them, end at the bottom of the leaf row. A leaf's pointers sit left of it and its note right of it, both centred on the row, so the badges (20 px high at the default sizes) and notes (12 px text) end above the bottom of a 39 px cell. Child edges are above the leaves. Nothing else lies between two consecutive leaves, since any node there would have a leaf of its own between them. Ends a quarter cell in from each side keep the link into a one-key leaf and the link out of it half a cell apart.
- **The block grows by the lane** when the declaration has `leafLinks: true`, in every frame, so the canvas stays one size over the trace (ADR 0008, 0025). Its width does not change, since links stay within the tree's span. Without `leafLinks: true` the scene is exactly the 1.0 scene.
- **A copied separator** is a new key cell in the parent (`<tree>/key/<copy>`), which appears as an inserted key does, while the original slides with the right half. A dropped separator's cell leaves as a removed key's does. A relabelled separator keeps its cell and changes its text. Links are keyed, so they move with their leaves.
- **Painters need nothing new.** Routed, directed edges with `via` are already drawn by the SVG painter (`paintEdge` in `packages/svg/src/paint.ts`, which root lists use, ADR 0034); TikZ converts the SVG painter's output; the player (`@algomotion/elements`), Typst and LaTeX draw through them. So `@algomotion/svg`, `@algomotion/tikz`, `@algomotion/elements`, `@algomotion/typst` and `@algomotion/latex` do not change. The roles `'link'` and `'highlight'` already have colours in every built-in theme, light and dark (ADR 0030).

### 6. The module `b-plus-tree`

`b-plus-tree` (topic trees, title `{ en: 'B+ tree', zh: 'B+ 树' }`, structure name `T`, kind `btree` with `leafLinks: true`), in `packages/recipes/src/structures/b-plus-tree/`, with `index.ts`, `model.ts`, `notation.ts`, `operations.ts` and `listings.ts` as `b-tree` has, and the operations `search`, `range-search`, `insert` and `delete`, and the sequence (ADR 0018).

**Input.**

- The minimum degree `t`, from 2 to 5, default 3, as `b-tree` has.
- **Keys are distinct safe integers**, from `Number.MIN_SAFE_INTEGER` to `Number.MAX_SAFE_INTEGER`, as the `segment-tree`, `fenwick-tree` and `lru-cache` modules take them (#182, #183): a key, or a number in text, outside that range is refused with a `RangeError` that names it. Range bounds compare numbers, so words are not offered.
- `from` is keys inserted one by one (`[10, 20, 30]` or `"10 20 30"`), a tree in `b-tree`'s notation with integer keys, `[30] ([10 20] [30 40])`, or `{ "t", "keys" | "tree" }`; `after` gives `{ t, tree }`. A starting tree must be a B+ tree for its `t`: key counts within the bounds above, every leaf at the same depth, leaf keys strictly increasing along the chain, separators strictly increasing in each node, and every separator `s` between children `i` and `i + 1` greater than every key under child `i` and at most every key under child `i + 1`. A separator need not equal a leaf key. The error names the node. At most `MAX_SIZE` (32) leaf keys, and notation text of at most 4,096 characters, as the heap notations allow (#181).
- **Ids are deterministic:** nodes `n0`, `n1`, … in order of creation (a starting tree's in the order its notation lists them), leaf keys `k0`, `k1`, … in order of insertion, and separators `s0`, `s1`, … in order of creation, so a separator is never mistaken for a leaf key in an id.

**Operations**, each a one-pass procedure in CLRS's style:

- `search` (`key`): walk down from the root, at each inner node going to child `i`, where `i` is the number of separators at most the key, highlighting the separators compared; at the leaf compare left to right, and settle the key or end there. Steps: `down`, `leaf`, `found`, `missing`.
- `range-search` (`lo`, `hi`, safe integers with `lo ≤ hi`, else a `RangeError`): walk down to the leaf where `lo` belongs, then along the chain, settling every key in `[lo, hi]` and highlighting the link each time it moves to the next leaf, until a key greater than `hi` or the end of the chain. The result is the keys found, in order. Steps: `down`, `leaf`, `report`, `next`, `done`.
- `insert` (`key`): a key already in the tree changes nothing (`present`), checked before any split, as `b-tree.insert` does. Otherwise a full root grows and splits; every full child on the way down is split before the walk enters it, a leaf with `copy` (`split-leaf`) and an inner node as in a B-tree (`split`); the walk goes right of a separator equal to the key; and the key goes into its leaf (`leaf`, an `insertKey`). Steps: `present`, `grow`, `split`, `split-leaf`, `down`, `leaf`.
- `delete` (`key`): one pass down, making sure each child the walk enters has at least `t` keys, as `b-tree.delete` does: a child with `t − 1` keys borrows from its left sibling if it has `t` keys, else from its right one, and otherwise merges with its right sibling, or its left one when it is the last child. Between leaves the borrow is a `borrow` with `relabel` (`borrow-leaf`) and the merge a `merge` with `drop` (`merge-leaves`); between inner nodes they are the B-tree's (`borrow`, `merge`). At the leaf the key is removed (`remove`, a `removeKey`), or found missing (`missing`). A root left with no keys and one child shrinks (`shrink`). A separator equal to a deleted key may stay in an inner node: it still routes correctly, and the narration says so.

**Listings.** Pseudocode in CLRS's conventions, in our own words (CLRS has no B+ tree procedures to follow), and Python that runs as it stands with only the standard library, one listing per operation, with the step names above as `@anchor`s on the matching lines of both, so each step highlights the same phase in either language.

**Both languages.** Every title, summary, narration, section and label is a `Text` with `en` and `zh` (ADR 0045). Chinese follows 《算法导论》 where it has the term and the site's style otherwise: B+ 树, 关键字 (key), 叶子 (leaf), 分隔关键字 (separator), 叶子链表 (leaf chain), 分裂 (split), 合并 (merge), 借 (borrow), 查找 (search), 范围查找 (range search), 插入 (insert), 删除 (delete).

### 7. Guide, conformance and tests

- **The MCP guide.** `packages/mcp/guide/kinds/btree.md` documents `leafLinks`, the four fields and their errors, says they need `"version": "1.1"`, and adds a short B+ tree example. The rule for `version` in `packages/mcp/guide/overview.md` becomes: write `"1.0"`, or `"1.1"` when the document uses a field this record adds.
- **Conformance** (`conformance/`):
  - `spec/valid`: a declaration with `leafLinks`, and each new field, including `copy: true` with its generated id, at version 1.1.
  - `spec/invalid`: each new field in a `"1.0"` document, refused with `VERSION_TOO_OLD` at `$.version`; a reused `copy` id.
  - `core/valid`: an insert with a root leaf split and a leaf split, and a delete through a leaf borrow from each side, a leaf merge and a root shrink, with the expected states, `leafLinks` and `marks.links` included.
  - `core/invalid`: one fixture for each new error above.
  - `layout`: a two-level tree with leaf links, one link highlighted.
  - `spec/invalid/version-newer-minor.json` uses `"1.1"` as a version newer than the reader's; it moves to `"1.2"`. So does the unit test in `packages/spec/tests/version.spec.ts` that rejects a newer minor version (`checkVersion('1.1')`, "rejects a newer minor version with a hint to update algomotion"), which would otherwise fail once 1.1 is read.
- **Docs that name the protocol version** are brought up to date in the implementation, since they say every package reads and writes 1.0 or that new documents should say `1.0`: the "Packages" paragraph of `README.md` and the status section of `README.zh-CN.md`; `packages/spec/README.md` (its opening line and `PROTOCOL_VERSION` (`'1.0'`)); and the note on versions in the site's document guides, `apps/site/src/docs/guides/documents.ts` and `apps/site/src/docs/guides/zh/documents.ts`, whose `btree` section also gains the new fields. Examples that say `"version": "1.0"` stay: they use nothing new, so `1.0` is still what a writer writes for them.
- **Spec tests:** the fields, the shorthand and its id, `introducedIds`, both features and `minimumVersion` (`'1.1'` with any field, `'1.0'` without), `checkFeatures` for every field in a 1.0 document, the schema's `version` enum and id. `version.spec.ts`'s test that every valid spec fixture needs `'1.0'` becomes a test that each fixture's `expected.version` is `minimumVersion` of its input. For the generated ids of section 3, `parseAction` tests in `packages/spec/tests/btree.spec.ts`:
  - `copy: true` parses, with a fresh `k…` id and no `DUPLICATE_ID`, also when earlier actions have used `k0`, `k1`, …;
  - `{ "newNode": "k0", "copy": true }` in a tree that has not used `k0` gives the copy another id, and the two new elements never share one;
  - an explicit `copy` that repeats an id used earlier in the trace, or the action's `newNode`, is refused with `DUPLICATE_ID` at `copy`;
  - the 1.0 shorthands (a bare `insertKey` value, and those of other kinds) still pass the duplicate check as before.
- **Core tests:** the reducer against hand-computed states for each new form and each error, including direct `reduceBTree` calls with a `copy` that repeats a node, a key or `newNode` (`DUPLICATE_ID`) and a split with `copy` at 999 and at 998 elements (`LIMIT_EXCEEDED`, then accepted); property tests against a model of the tree, with random sequences of the new and old actions, checking that every state has a valid shape and that `leavesInOrder` is the model's leaf order; the scene invariants over the new fixtures; a key keeps its scene key through each new form; a 1.0 trace gives the same states and scenes with and without the change.
- **Marks of links in one step:** unit tests in `packages/core/tests/btree.spec.ts` for a `highlight` with `links` followed in the same step by a `merge` of two leaves, with and without `drop`: the right leaf's link is pruned; the left leaf's is pruned when it becomes the last leaf and kept otherwise; `marks.links` is left out when nothing remains. `btreeProblems` in `packages/core/tests/properties/btree-model.ts` gains the invariants that every id in `marks.links` is a leaf with a next leaf and that `marks.links` is absent or not empty, and its model prunes as the reducer does, so the property tests generate same-step `highlight` and `merge` sequences against both.
- **Module tests:** against an independent reference B+ tree in `packages/recipes/tests/` (search results, range results, leaf keys in order and the exact tree after each operation), every step name reached on random inputs, and fast-check properties after every operation of random sequences:
  - the leaf chain, read left to right, holds every key stored and no other, strictly increasing;
  - every separator `s` between children `i` and `i + 1` is greater than every key under child `i` and at most every key under child `i + 1`;
  - every leaf is at the same depth;
  - every node holds `t − 1` to `2t − 1` keys, the root at least 1 unless it is a leaf, and an inner node one more child than keys;
  - `range-search` returns exactly the stored keys in `[lo, hi]`, in order.
- **By eye:** insert with a root split, delete through every case, and a range search across several leaves, in the gallery and the player, light and dark.

### 8. In pull requests

This record is merged on its own. The implementation follows in `feat/b-plus-tree`: protocol 1.1 and the kind (spec and its parser, schema, core state, reducer, layout, guide, conformance, and the docs listed in section 7), then the module, with the READMEs and the roadmap updated as other structure modules have done. If one pull request would be hard to review, it splits there, and the roadmap notes the split.

### Rejected

- **A separate `bPlusTree` kind.** It would repeat the declaration, its validation, the reducer, the measurement, the layout and the guide of `btree` for the same nodes, keys and child edges, and the two would drift. The differences are the leaf links and what three actions do with a separator, which fit in optional fields. A new kind would be a 1.1 addition too, with a larger surface.
- **A declaration mode**, such as `"variant": "b+"`, that changes what `split`, `merge` and `borrow` do on leaves. The same action would mean different things depending on a field elsewhere, so a reader of a step would need the declaration to know what it shows; ADR 0035 kept the minimum degree out of the kind for the same reason. Fields on the action say what happens where it happens.
- **New actions** (`splitLeaf`, `mergeLeaves`, `borrowLeaf`). They would address nodes, take ids and move marks exactly as `split`, `merge` and `borrow` do; only the separator's fate differs, and a field names it. The guide's table keeps one row per operation, which is where a reader looks an action up.
- **B+ tree steps from 1.0 actions.** A copy-up split would need a key inserted into an inner node, which `insertKey` refuses; a merge without the separator would put it into a leaf first; a leaf borrow would move a key through the parent and back. Each would show a state that is not a B+ tree, and keys would lose their ids.
- **Leaf links as state**, declared and changed by link actions. The chain is a function of the shape, so stored links could contradict it, and every split and merge would need extra steps to relink.
- **The leaf chain as a `linkedList` beside the tree.** Links between structures wait for references (ADR 0002), and two structures could disagree, as ADR 0034 found for root lists.
- **Links straight across, at the height of the leaves' centres**, as root lists are drawn (ADR 0034). They would cross the pointer badges left of the next leaf and the note right of the previous one, which sit at that height.
- **Doubly linked leaves.** The common B+ tree has forward links only. `leafLinks` can later accept a value for links both ways, which widens the field and is an addition.
- **Updating every separator equal to a deleted key.** It would cost extra steps and is not needed: a stale separator still routes correctly, and B+ tree texts allow it.

## Consequences

- B+ tree figures show keys in leaves, separators that are copies, and a range search walking along the leaves.
- **Public interfaces:** protocol 1.1: `leafLinks` on the `btree` declaration; `copy` on `split`, `drop` on `merge`, `relabel` on `borrow` and `links` on `highlight`; the features `leaf links` and `B+ tree separators`. In `@algomotion/spec`, `PROTOCOL_VERSIONS`, `PROTOCOL_VERSION`, `PROTOCOL_FEATURES`, `SCHEMA_ID` and the schema, and the optional `avoid` of `ActionContext.allocateId`; `parseAction` also skips ids it generated itself in its duplicate check, which changes no 1.0 result. In `@algomotion/core`, the optional `BTreeData.leafLinks` and `BTreeMarks.links`, and `leavesInOrder`. In `@algomotion/recipes`, the module `b-plus-tree`. The guide's `kinds/btree.md` and its rule for `version`.
- 1.0 documents, states and scenes stay as they are. B+ tree documents say `"1.1"`, and 1.0 readers refuse them with a hint to update, which is what ADR 0043 promised.
- The schema grows by five optional properties and one version, and the spec bundle by the two feature predicates; the reducer and layout by the three branches and the lane. `npm run sizes` measures it. No painter, theme or player code changes.
- Version negotiation is exercised for the first time since 1.0: the feature table, `minimumVersion` in the recorder and `VERSION_TOO_OLD` now have real 1.1 entries, and the conformance fixtures test them.
- Later 1.x additions follow the same pattern: optional fields or new actions, a named feature since their version, fixtures that refuse them in an older document.
