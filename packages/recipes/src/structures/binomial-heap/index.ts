/**
 * The binomial heap structure module: `binomial-heap.insert`, `.union`,
 * `.extract-min`, `.decrease-key`, `.delete` and the sequence `binomial-heap`.
 * Drawn as a forest with a linked root list (`rootList: 'list'`) and degree
 * notes (`d=k`) on each root; runs that include `union` declare the second
 * heap `H2` as an auxiliary structure.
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
  BINOMIAL_DECREASE_KEY,
  BINOMIAL_DELETE,
  BINOMIAL_EXTRACT_MIN,
  BINOMIAL_INSERT,
  BINOMIAL_UNION,
  DELETE_STANDS,
} from './listings.ts';
import {
  buildHeap,
  nodeOf,
  printHeap,
  valueOf,
  type BinHeap,
  type Entry,
} from './model.ts';
import { FOREST_FORM, parseForest } from './notation.ts';
import {
  clearPointers,
  decreaseKey,
  deleteKey,
  extractMin,
  insert,
  secondHeap,
  showHeap,
  union,
  type BinRun,
  type BinState,
} from './operations.ts';

/**
 * Iteratively validates a JSON forest array without recursion, enforcing
 * finite keys, strict `{ key, children? }` shape, depth <= MAX_SIZE, and
 * total node count <= MAX_SIZE before inspecting oversized child arrays.
 */
function checkForestEntries(
  roots: readonly unknown[],
  ctx: z.RefinementCtx,
): void {
  if (roots.length > MAX_SIZE) return;
  const stack: { val: unknown; path: PropertyKey[]; depth: number }[] = [];
  for (let i = roots.length - 1; i >= 0; i--)
    stack.push({ val: roots[i], path: [i], depth: 1 });
  let seen = roots.length;
  while (stack.length > 0) {
    const { val, path, depth } = stack.pop()!;
    if (typeof val === 'number') {
      if (!Number.isFinite(val)) {
        ctx.addIssue({
          code: 'invalid_type',
          expected: 'number',
          path,
          message: 'Invalid input: expected finite number',
        });
        return;
      }
      continue;
    }
    if (val === null || typeof val !== 'object' || Array.isArray(val)) {
      ctx.addIssue({
        code: 'invalid_type',
        expected: 'object',
        path,
        message: 'Expected a finite key or { "key", "children"? } object',
      });
      return;
    }
    const record = val as Record<string, unknown>;
    const extra = Object.keys(record).filter(
      (k) => k !== 'key' && k !== 'children',
    );
    if (extra.length > 0) {
      ctx.addIssue({
        code: 'unrecognized_keys',
        keys: extra,
        path,
        message: `Unrecognized key(s): ${extra.join(', ')}`,
      });
      return;
    }
    if (typeof record['key'] !== 'number' || !Number.isFinite(record['key'])) {
      ctx.addIssue({
        code: 'invalid_type',
        expected: 'number',
        path: [...path, 'key'],
        message: 'Expected a finite number for "key"',
      });
      return;
    }
    const children = record['children'];
    if (children !== undefined) {
      if (!Array.isArray(children)) {
        ctx.addIssue({
          code: 'invalid_type',
          expected: 'array',
          path: [...path, 'children'],
          message: 'Expected "children" to be an array',
        });
        return;
      }
      if (children.length > 0) {
        seen += children.length;
        if (seen > MAX_SIZE || depth >= MAX_SIZE) {
          ctx.addIssue({
            code: 'custom',
            path: [...path, 'children'],
            message: `A heap holds at most ${MAX_SIZE} keys`,
          });
          return;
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
}

const Forest = z
  .union([
    z
      .string()
      .transform((s, ctx) =>
        parseIn(s, ctx, parseForest, `Write ${FOREST_FORM}.`),
      )
      .describe(`The binomial forest as text: ${FOREST_FORM}.`),
    z
      .array(z.unknown())
      .max(MAX_SIZE, `A heap holds at most ${MAX_SIZE} keys`)
      .superRefine(checkForestEntries)
      .describe(
        'A flat list of keys (inserted in order), or binomial trees left to right as { "key", "children"? }.',
      ),
  ])
  .describe(`A binomial heap: ${FOREST_FORM}.`) as z.ZodType<
  BinomialFrom,
  unknown
>;

/** A binomial heap input: forest notation text, key list, or tree entries. */
export type BinomialFrom = string | readonly (Entry | number)[];

const treesOf = (from: BinomialFrom) =>
  typeof from === 'string' ? parseForest(from) : from;

/** Builds and bounds-checks a binomial heap from `from`. */
function heapOf(from: BinomialFrom, prefix = 'n'): BinHeap {
  const trees = treesOf(from);
  if (trees.length > MAX_SIZE)
    throw new RangeError(
      `A heap holds at most ${MAX_SIZE} keys, not ${trees.length}`,
    );
  return buildHeap(trees, prefix, MAX_SIZE);
}

/** Declares a binomial heap as a non-binary forest with a linked root list. */
function declareHeap(h: BinHeap): StructureDeclInput & { kind: 'tree' } {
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
  s: BinState,
  trace: Trace,
  on: Handle<'tree'>,
  sides: Sides,
  listing: Parameters<typeof stepsOf>[1],
  stands: Readonly<Record<string, string>> = {},
): BinRun {
  const H2 = sides['H2'] as Handle<'tree'> | undefined;
  const shown = afterFirstStep(trace, () => {
    showHeap(on, s.heap);
  });
  return {
    step: stepsOf(shown, listing, stands),
    on,
    ...(H2 === undefined ? {} : { H2 }),
  };
}

const SAMPLE = '10 7(25) 1(18(37) 28)';
const Key = z.number();

const op = operationsOf<BinState, BinomialFrom, 'tree'>();

/** A binomial heap, one operation at a time. */
export const binomialHeap = defineStructure<BinState, BinomialFrom, 'tree'>({
  id: 'binomial-heap',
  title: { en: 'Binomial heap', zh: '二项堆' },
  topic: 'heaps',
  summary: {
    en: 'A forest of min-heap-ordered binomial trees with strictly increasing root degrees: union merges root lists by degree and links equal-degree trees like binary addition.',
    zh: '由满足最小堆序、根节点度数严格递增的二项树组成的森林：合并时按度数归并根链表，并像二进制加法一样链接同度数二项树。',
  },
  name: 'H',
  kind: 'tree',
  from: Forest,
  examples: [
    {
      from: parseForest(SAMPLE),
      ops: [
        { op: 'insert', key: 4 },
        { op: 'extract-min' },
        { op: 'decrease-key', key: 37, to: 3 },
        { op: 'delete', key: 18 },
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
      H2: declareHeap(secondHeap(treesOf(first['with'] as BinomialFrom), 0)),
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
        en: 'Creates a degree-0 binomial tree for the new key and merges it into the root list, carrying equal-degree links upward.',
        zh: '为新关键字建立一棵 0 度二项树并合并进根链表，将同度数的树逐级进位链接。',
      },
      args: { key: Key.describe('The key to insert.') },
      examples: [{ from: parseForest(SAMPLE), key: 4 }],
      code: BINOMIAL_INSERT,
      titleOf: ({ key }) => ({ en: `insert ${key}`, zh: `插入 ${key}` }),
      apply: (s, { key }, trace, on, sides) => ({
        state: insert(s, key, runOf(s, trace, on, sides, BINOMIAL_INSERT)),
        result: null,
      }),
    }),
    op({
      name: 'union',
      title: { en: 'union', zh: '合并' },
      summary: {
        en: 'Merges the root lists of two binomial heaps in degree order and links trees of equal degree until all root degrees are distinct.',
        zh: '按度数顺序归并两个二项堆的根链表，并链接度数相同的树，直到所有根的度数互不相同。',
      },
      args: {
        with: Forest.describe(
          'The second binomial heap, in the forms of `from`.',
        ),
      },
      examples: [
        {
          from: parseForest('12 7(25) 15(28(41) 33)'),
          with: parseForest('18 3(37) 6(8(29) 10)'),
        },
      ],
      code: BINOMIAL_UNION,
      titleOf: () => ({ en: 'union', zh: '合并' }),
      apply: (s, args, trace, on, sides) => ({
        state: union(
          s,
          treesOf(args.with),
          runOf(s, trace, on, sides, BINOMIAL_UNION),
        ),
        result: null,
      }),
    }),
    op({
      name: 'extract-min',
      title: { en: 'extract-min', zh: '抽取最小值' },
      summary: {
        en: 'Finds and removes the minimum root, reverses its children into an increasing-degree root list, and unites them with the remaining roots.',
        zh: '找到并删去关键字最小的根，将其孩子逆序组成度数递增的根链表，再与其余根合并。',
      },
      args: {},
      examples: [{ from: parseForest(SAMPLE) }],
      code: BINOMIAL_EXTRACT_MIN,
      titleOf: () => ({ en: 'extract-min', zh: '抽取最小值' }),
      apply: (s, _, trace, on, sides) => {
        const { state, key } = extractMin(
          s,
          runOf(s, trace, on, sides, BINOMIAL_EXTRACT_MIN),
        );
        return { state, result: key };
      },
    }),
    op({
      name: 'decrease-key',
      title: { en: 'decrease key', zh: '减小关键字' },
      summary: {
        en: 'Lowers a node’s key and swaps it upward with its parent until min-heap order is restored.',
        zh: '减小一个节点的关键字，并不断与父节点交换关键字向上浮起，直到恢复最小堆序。',
      },
      args: {
        key: Key.describe('The key of the node to decrease.'),
        to: Key.describe('Its new key, smaller than the old one.'),
      },
      examples: [{ from: parseForest(SAMPLE), key: 37, to: 0 }],
      code: BINOMIAL_DECREASE_KEY,
      titleOf: ({ key, to }) => ({
        en: `decrease ${key} to ${to}`,
        zh: `把 ${key} 减小为 ${to}`,
      }),
      apply: (s, { key, to }, trace, on, sides) => ({
        state: decreaseKey(
          s,
          key,
          to,
          runOf(s, trace, on, sides, BINOMIAL_DECREASE_KEY),
        ),
        result: null,
      }),
    }),
    op({
      name: 'delete',
      title: { en: 'delete', zh: '删除' },
      summary: {
        en: 'Deletes a key by decreasing it to negative infinity so it bubbles to a root, then extracting the minimum.',
        zh: '先将目标关键字减小到 −∞ 使其上浮到根，再通过抽取最小值将其删除。',
      },
      args: { key: Key.describe('The key to delete.') },
      examples: [{ from: parseForest(SAMPLE), key: 18 }],
      code: BINOMIAL_DELETE,
      titleOf: ({ key }) => ({ en: `delete ${key}`, zh: `删除 ${key}` }),
      apply: (s, { key }, trace, on, sides) => ({
        state: deleteKey(
          s,
          key,
          runOf(s, trace, on, sides, BINOMIAL_DELETE, DELETE_STANDS),
        ),
        result: null,
      }),
    }),
  ],
});
