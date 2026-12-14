## skipList

A skip list (protocol `1.2`): a sentinel head and a row of towers of linked levels, numbered from `0` at the bottom. Every tower of height `h` has cells at levels `0` to `h - 1`. Forward links are derived from the row order and heights, not stored: at level `l`, each tower reaching `l` links to the first tower to its right that also reaches `l`, or to nil (`∅`).

Declaration: `{ "kind": "skipList", "maxLevel": 4, "nodes"?: [{ "id"?: "n0", "value": 10, "height": 2 }], "label"?: "…" }`.

- `maxLevel` is required, from `1` to `16`. It is the head's height and the upper bound on every tower's height.
- `nodes` defaults to `[]`. Nodes without an `id` receive `"e0"`, `"e1"`, … skipping written ids.
- The head is always present at column 0 and is not declared. Actions address it with the reserved id `"head"`; no node may use `"head"`.
- A skip list holds at most 1,000 elements, counting one per level of each node (the head's cells do not count).
- Skip lists require `"version": "1.2"` on the document.

| Action      | Fields                       | Effect                                                                                                                                            |
| ----------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `insert`    | `index`, `element`, `height` | Insert a new node of `height` levels (`1..maxLevel`) at row position `index` (`0..length`). Joins the forward links of every level it reaches.    |
| `remove`    | `node`                       | Remove a data node (not `"head"`). Links at every level it reached now bypass it; prunes its marks, settled state and pointers.                   |
| `highlight` | `nodes`?, `cells`?, `links`? | Highlight whole towers, single cells `{ "node", "level" }` and forward links `{ "node", "level" }` (this step). `"head"` is allowed in all three. |
| `settle`    | `node`                       | Mark a data node (not `"head"`) as found. Persists until the node is removed.                                                                     |
| `pointer`   | `name`, `node`               | Point a named pointer (e.g. `"x"`) at a node id or `"head"`; `null` removes it. Persists.                                                         |

Errors: `insert` checks `index` (`OUT_OF_RANGE`), `height` (`OUT_OF_RANGE`), 1,000-cell capacity (`LIMIT_EXCEEDED`), and id uniqueness including `"head"` (`DUPLICATE_ID`). `remove` and `settle` refuse `"head"` (`INVALID_OPERATION`) and unknown ids (`NOT_FOUND`). `highlight` checks unknown towers (`NOT_FOUND`) and levels not below the tower's height (`OUT_OF_RANGE`). `pointer` refuses unknown non-null ids (`NOT_FOUND`).

```json
{
  "version": "1.2",
  "title": "Insert 25 into a skip list",
  "structures": {
    "S": {
      "kind": "skipList",
      "maxLevel": 3,
      "nodes": [
        { "id": "n0", "value": 10, "height": 1 },
        { "id": "n1", "value": 20, "height": 3 },
        { "id": "n2", "value": 30, "height": 1 },
        { "id": "n3", "value": 40, "height": 2 }
      ]
    }
  },
  "steps": [
    {
      "actions": [
        { "target": "S", "type": "pointer", "name": "x", "node": "n1" },
        {
          "target": "S",
          "type": "highlight",
          "links": [{ "node": "head", "level": 2 }],
          "cells": [{ "node": "n1", "level": 2 }]
        }
      ],
      "meta": { "narration": "At level 2, 20 < 25: advance x to 20." }
    },
    {
      "actions": [
        {
          "target": "S",
          "type": "highlight",
          "links": [{ "node": "n1", "level": 1 }],
          "cells": [{ "node": "n3", "level": 1 }]
        }
      ],
      "meta": { "narration": "At level 1, 40 >= 25: drop to level 0." }
    },
    {
      "actions": [
        {
          "target": "S",
          "type": "insert",
          "index": 2,
          "element": { "id": "n4", "value": 25 },
          "height": 2
        },
        { "target": "S", "type": "pointer", "name": "x", "node": "n4" },
        {
          "target": "S",
          "type": "highlight",
          "nodes": ["n4"],
          "links": [
            { "node": "n1", "level": 0 },
            { "node": "n1", "level": 1 },
            { "node": "n4", "level": 0 },
            { "node": "n4", "level": 1 }
          ]
        }
      ],
      "meta": { "narration": "Insert 25 with height 2 after 20." }
    }
  ]
}
```
