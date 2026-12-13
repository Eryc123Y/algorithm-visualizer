/**
 * The pairing heap structure module: `pairing-heap.insert`, `.union`,
 * `.extract-min`, `.decrease-key` and the sequence `pairing-heap`. Drawn as a
 * multiway tree (`binary: false`, `rootList: 'list'`) with `min` above the
 * root; runs that include `union` declare the second heap `H2` as an
 * auxiliary structure.
 */
import type { StructureDeclInput, TreeNode } from '@algomotion/spec';
import { z } from 'zod';

import { parseIn } from '../../notation/error.ts';
import type { Handle } from '../../recorder.ts';
import {
  defineStructure,
  MAX_SIZE,
  operationsOf,
  type Sides,
} from '../../structure.ts';
import { afterFirstStep, type Trace } from '../../trace.ts';
import { stepsOf } from '../red-black/engine.ts';
import {
  PAIRING_DECREASE_KEY,
  PAIRING_EXTRACT_MIN,
  PAIRING_INSERT,
  PAIRING_UNION,
} from './listings.ts';
import {
  buildHeap,
  nodeOf,
  printHeap,
  valueOf,
  type Entry,
  type PairHeap,
} from './model.ts';
import { FOREST_FORM, parseForest } from './notation.ts';
import {
  clearPointers,
  decreaseKey,
  extractMin,
  insert,
  secondHeap,
  showHeap,
  union,
  type PairRun,
  type PairState,
} from './operations.ts';

/** One tree entry in JSON form: a finite key, or `{ key, children? }`. */
const EntrySchema: z.ZodType<Entry | number> = z.lazy(
  (): z.ZodType<Entry | number> =>
    z.union([
      z.number(),
      z.strictObject({
        key: z.number(),
        children: z.array(EntrySchema).max(MAX_SIZE).optional(),
      }),
    ]) as unknown as z.ZodType<Entry | number>,
);

/**
 * Iterative pre-check run before recursive `EntrySchema` validation: rejects
 * oversized root/child arrays in O(1) without reading past bounds, and bounds
 * total nodes and nesting depth to `MAX_SIZE` so deep or cyclic JSON objects
 * never overflow the call stack.
 */
function guardBoundedArray(
  schema: z.ZodArray<z.ZodType<Entry | number>>,
): z.ZodArray<z.ZodType<Entry | number>> {
  const originalRun = schema._zod.run.bind(schema._zod);
  schema._zod.run = (payload, ctx) => {
    const value: unknown = payload.value;
    if (!Array.isArray(value)) return originalRun(payload, ctx);
    if (value.length > MAX_SIZE) {
      payload.issues.push({
        code: 'custom',
        input: value,
        path: [],
        message: `A heap holds at most ${MAX_SIZE} keys`,
      });
      return payload;
    }
    const stack: { val: unknown; path: PropertyKey[]; depth: number }[] = [];
    for (let i = value.length - 1; i >= 0; i--)
      stack.push({ val: value[i], path: [i], depth: 1 });
    let seen = value.length;
    while (stack.length > 0) {
      const { val, path, depth } = stack.pop()!;
      if (val !== null && typeof val === 'object' && !Array.isArray(val)) {
        const children = (val as Record<string, unknown>)['children'];
        if (Array.isArray(children) && children.length > 0) {
          seen += children.length;
          if (seen > MAX_SIZE || depth >= MAX_SIZE) {
            payload.issues.push({
              code: 'custom',
              input: children,
              path: [...path, 'children'],
              message: `A heap holds at most ${MAX_SIZE} keys`,
            });
            return payload;
          }
          for (let i = children.length - 1; i >= 0; i--) {
            stack.push({
              val: children[i],
              path: [...path, 'children', i],
              depth: depth + 1,
            });
          }
        }
      }
    }
    return originalRun(payload, ctx);
  };
  return schema;
}

const BoundedHeapArray = guardBoundedArray(
  z
    .array(EntrySchema)
    .max(MAX_SIZE, `A heap holds at most ${MAX_SIZE} keys`)
    .describe(
      'A flat list of keys (inserted in order), or a single tree as [{ "key", "children"? }].',
    ),
);

const HeapInput = z
  .union([
    z
      .string()
      .transform((s, ctx) =>
        parseIn(s, ctx, parseForest, `Write ${FOREST_FORM}.`),
      )
      .describe(`The pairing heap tree as text: ${FOREST_FORM}.`),
    BoundedHeapArray,
  ])
  .describe(`A pairing heap: ${FOREST_FORM}.`) as z.ZodType<
  PairingFrom,
  unknown
>;

/** A pairing heap input: tree notation text, key list, or tree entry array. */
export type PairingFrom = string | readonly (Entry | number)[];

const treesOf = (from: PairingFrom) =>
  typeof from === 'string' ? parseForest(from) : from;

/** Builds and bounds-checks a pairing heap from `from`. */
function heapOf(from: PairingFrom, prefix = 'n'): PairHeap {
  const trees = treesOf(from);
  if (trees.length > MAX_SIZE)
    throw new RangeError(
      `A heap holds at most ${MAX_SIZE} keys, not ${trees.length}`,
    );
  return buildHeap(trees, prefix, MAX_SIZE);
}

/** Declares a pairing heap as a non-binary tree with a linked root list. */
function declareHeap(h: PairHeap): StructureDeclInput & { kind: 'tree' } {
  const nodes = h.roots
    .flatMap(function walk(id): string[] {
      return [id, ...nodeOf(h, id).children.flatMap(walk)];
    })
    .map((id): TreeNode => {
      const n = nodeOf(h, id);
      return n.children.length === 0
        ? { id, value: valueOf(n.key) }
        : { id, value: valueOf(n.key), children: [...n.children] };
    });
  return {
    kind: 'tree',
    binary: false,
    rootList: 'list',
    nodes,
    roots: [...h.roots],
  };
}

function runOf(
  s: PairState,
  trace: Trace,
  on: Handle<'tree'>,
  sides: Sides,
  listing: Parameters<typeof stepsOf>[1],
): PairRun {
  const H2 = sides['H2'] as Handle<'tree'> | undefined;
  const shown = afterFirstStep(trace, () => {
    showHeap(on, s.heap);
  });
  return {
    step: stepsOf(shown, listing),
    on,
    ...(H2 === undefined ? {} : { H2 }),
  };
}

const SAMPLE = '2(15(24) 6(19 11) 9(22) 4(13) 8)';
const Key = z.number();

const op = operationsOf<PairState, PairingFrom, 'tree'>();

/** A pairing heap, one operation at a time. */
export const pairingHeap = defineStructure<PairState, PairingFrom, 'tree'>({
  id: 'pairing-heap',
  title: { en: 'Pairing heap', zh: '配对堆' },
  topic: 'heaps',
  summary: {
    en: 'A self-adjusting min-heap-ordered multiway tree: insert and union meld two roots in constant time, extract-min uses two-pass pairing of the root’s children, and decrease-key cuts and melds with the root.',
    zh: '一种自适应的最小堆序多叉树：插入和合并都在常数时间内合并两个根，抽取最小值对根的孩子执行两趟配对合并，减小关键字则切下子树并与根合并。',
  },
  name: 'H',
  kind: 'tree',
  from: HeapInput,
  examples: [
    {
      from: parseForest(SAMPLE),
      ops: [
        { op: 'insert', key: 5 },
        { op: 'extract-min' },
        { op: 'decrease-key', key: 19, to: 3 },
      ],
    },
  ],
  start: (from) => ({ heap: heapOf(from), unions: 0 }),
  describe: (s) => printHeap(s.heap),
  declare: (s) => declareHeap(s.heap),
  auxiliary(_from, calls) {
    const first = calls.find((c) => c.op === 'union');
    if (first === undefined) return {};
    return {
      H2: declareHeap(secondHeap(treesOf(first['with'] as PairingFrom), 0)),
    };
  },
  clear(on) {
    clearPointers(on);
  },
  operations: [
    op({
      name: 'insert',
      title: { en: 'insert', zh: '插入' },
      summary: {
        en: 'Creates a single-node tree for the new key and melds it with the root in constant time.',
        zh: '为新关键字建立一棵单节点树，并在常数时间内与根合并。',
      },
      args: { key: Key.describe('The key to insert.') },
      examples: [{ from: parseForest(SAMPLE), key: 1 }],
      code: PAIRING_INSERT,
      titleOf: ({ key }) => ({ en: `insert ${key}`, zh: `插入 ${key}` }),
      apply: (s, { key }, trace, on, sides) => ({
        state: insert(s, key, runOf(s, trace, on, sides, PAIRING_INSERT)),
        result: null,
      }),
    }),
    op({
      name: 'union',
      title: { en: 'union', zh: '合并' },
      summary: {
        en: 'Melds two pairing heaps by linking the root with the larger key as the leftmost child of the smaller root.',
        zh: '将关键字较大的根链接为较小根的最左孩子，在常数时间内合并两个配对堆。',
      },
      args: {
        with: HeapInput.describe(
          'The second pairing heap, in the forms of `from`.',
        ),
      },
      examples: [
        {
          from: parseForest('3(10(18) 7 12)'),
          with: parseForest('5(14 8(21))'),
        },
      ],
      code: PAIRING_UNION,
      titleOf: () => ({ en: 'union', zh: '合并' }),
      apply: (s, args, trace, on, sides) => ({
        state: union(
          s,
          treesOf(args.with),
          runOf(s, trace, on, sides, PAIRING_UNION),
        ),
        result: null,
      }),
    }),
    op({
      name: 'extract-min',
      title: { en: 'extract-min', zh: '抽取最小值' },
      summary: {
        en: 'Removes the root, pairs its children from left to right in pass 1, and merges the resulting trees from right to left in pass 2.',
        zh: '删去根节点，第一趟将它的孩子从左到右两两配对，第二趟将配对后的树从右到左依次合并。',
      },
      args: {},
      examples: [{ from: parseForest(SAMPLE) }],
      code: PAIRING_EXTRACT_MIN,
      titleOf: () => ({ en: 'extract-min', zh: '抽取最小值' }),
      apply: (s, _, trace, on, sides) => {
        const { state, key } = extractMin(
          s,
          runOf(s, trace, on, sides, PAIRING_EXTRACT_MIN),
        );
        return { state, result: key };
      },
    }),
    op({
      name: 'decrease-key',
      title: { en: 'decrease key', zh: '减小关键字' },
      summary: {
        en: 'Lowers a node’s key; if it is not the root, detaches its subtree and melds it with the root.',
        zh: '减小一个节点的关键字；如果它不是根，就将其子树切下并与根合并。',
      },
      args: {
        key: Key.describe('The key of the node to decrease.'),
        to: Key.describe('Its new key, smaller than the old one.'),
      },
      examples: [{ from: parseForest(SAMPLE), key: 19, to: 1 }],
      code: PAIRING_DECREASE_KEY,
      titleOf: ({ key, to }) => ({
        en: `decrease ${key} to ${to}`,
        zh: `把 ${key} 减小为 ${to}`,
      }),
      apply: (s, { key, to }, trace, on, sides) => ({
        state: decreaseKey(
          s,
          key,
          to,
          runOf(s, trace, on, sides, PAIRING_DECREASE_KEY),
        ),
        result: null,
      }),
    }),
  ],
});
