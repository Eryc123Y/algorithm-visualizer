/**
 * Treap operations: `treap.search`, `treap.insert`, `treap.delete` and the
 * sequence `treap`. A treap maintains binary search tree order on keys and
 * min-heap order on priorities (smaller priority closer to the root).
 *
 * Starting states accept bare keys (each assigned a deterministic priority
 * derived from its key) or explicit `[key, priority]` pairs. `after` returns
 * `[key, priority]` pairs in preorder, which rebuild the exact same treap
 * without rotations.
 */
import type { TreeNode } from '@algomotion/spec';
import { z } from 'zod';

import { listField } from '../../notation/schema.ts';
import { defineStructure, MAX_SIZE, operationsOf } from '../../structure.ts';
import { silentHandle, silentTrace } from '../../trace.ts';
import { TREAP_DELETE, TREAP_INSERT, TREAP_SEARCH } from './listings.ts';
import {
  describeTreap,
  EMPTY,
  nodeOf,
  preorder,
  type TreapState,
} from './model.ts';
import { clearPointers, insert, remove, search } from './operations.ts';

export type TreapPair = readonly [number, number];
export type TreapFrom = readonly number[] | readonly TreapPair[];

export type { TreapState } from './model.ts';
export { defaultPriority } from './model.ts';

const Key = z.number().describe('A key.');
const Priority = z
  .number()
  .describe('A priority (smaller sits higher in the min-heap).');

const keyList = listField(
  z
    .array(z.number())
    .max(MAX_SIZE)
    .describe(
      'Keys in insertion order with deterministic priorities, e.g. [10, 5, 15, 3, 7]; repeated keys are skipped.',
    ),
  'number',
);

const pairList = z
  .array(z.tuple([z.number(), Priority]))
  .max(MAX_SIZE)
  .describe(
    'Explicit [key, priority] pairs in insertion order, e.g. [[10, 15], [5, 35], [15, 25]]. This is the form of `after`.',
  );

const FromSchema = z.union([keyList, pairList]) as unknown as z.ZodType<
  TreapFrom,
  unknown
>;

function start(from: TreapFrom): TreapState {
  const trace = silentTrace();
  const on = silentHandle('tree');
  let state = EMPTY;
  for (const entry of from) {
    const [key, priority] = Array.isArray(entry)
      ? [entry[0] as number, entry[1] as number]
      : [entry as number, undefined];
    state = insert(state, key, priority, trace, on).state;
  }
  return state;
}

function declare(s: TreapState) {
  const nodes = preorder(s).map((id): TreeNode => {
    const { key, left, right } = nodeOf(s, id);
    return left === null && right === null
      ? { id, value: key }
      : { id, value: key, children: [left, right] };
  });
  return {
    kind: 'tree' as const,
    binary: true,
    nodes,
    roots: s.root === null ? [] : [s.root],
  };
}

const SAMPLE: readonly number[] = [10, 5, 15, 3, 7, 12, 18];
const EXPLICIT_SAMPLE: readonly TreapPair[] = [
  [10, 15],
  [5, 35],
  [15, 25],
  [3, 60],
  [7, 45],
  [12, 50],
];

const op = operationsOf<TreapState, TreapFrom, 'tree'>();

const searchOp = op({
  name: 'search',
  title: { en: 'search', zh: '查找' },
  summary: {
    en: 'Searches for a key from the root using binary search tree order.',
    zh: '按二叉搜索树顺序从根开始查找关键字。',
  },
  args: { key: Key.describe('The key to look for.') },
  examples: [{ from: SAMPLE, key: 7 }],
  code: TREAP_SEARCH,
  titleOf: ({ key }) => ({ en: `search ${key}`, zh: `查找 ${key}` }),
  apply: (s, { key }, trace, on) => search(s, key, trace, on),
});

const insertOp = op({
  name: 'insert',
  title: { en: 'insert', zh: '插入' },
  summary: {
    en: 'Inserts a key as a leaf with a priority, then rotates it up until min-heap order holds.',
    zh: '为关键字赋予优先级并作为叶子插入，再不断向上旋转，直到满足最小堆序。',
  },
  args: {
    key: Key.describe('The key to insert.'),
    priority: Priority.optional().describe(
      'Optional priority; if omitted, derived deterministically from the key.',
    ),
  },
  examples: [
    { from: [10, 5, 15, 3, 7, 12], key: 6, priority: 10 },
    { from: EXPLICIT_SAMPLE, key: 8, priority: 20 },
  ],
  code: TREAP_INSERT,
  titleOf: ({ key }) => ({ en: `insert ${key}`, zh: `插入 ${key}` }),
  apply: (s, { key, priority }, trace, on) =>
    insert(s, key, priority, trace, on),
});

const deleteOp = op({
  name: 'delete',
  title: { en: 'delete', zh: '删除' },
  summary: {
    en: 'Rotates the target node down toward its smaller-priority child until it has at most one child, then removes it.',
    zh: '不断向优先级更小的孩子方向把目标节点向下旋转，直到它至多有一个孩子，再将其删除。',
  },
  args: { key: Key.describe('The key to delete.') },
  examples: [
    { from: SAMPLE, key: 10 },
    { from: EXPLICIT_SAMPLE, key: 10 },
  ],
  code: TREAP_DELETE,
  titleOf: ({ key }) => ({ en: `delete ${key}`, zh: `删除 ${key}` }),
  apply: (s, { key }, trace, on) => remove(s, key, trace, on),
});

/** Operations on a treap (binary search tree on keys, min-heap on priorities). */
export const treap = defineStructure<TreapState, TreapFrom, 'tree'>({
  id: 'treap',
  title: { en: 'Treap', zh: '树堆' },
  topic: 'trees',
  summary: {
    en: 'Searches, inserts and deletes keys in a treap, keeping binary search tree order on keys and min-heap order on priorities.',
    zh: '在树堆中查找、插入和删除关键字，同时维护关键字的二叉搜索树序和优先级的最小堆序。',
  },
  name: 'treap',
  heading: { en: 'treap', zh: '树堆' },
  kind: 'tree',
  from: FromSchema,
  examples: [
    {
      from: [10, 5, 15, 3, 7, 12],
      ops: [
        { op: 'insert', key: 6, priority: 10 },
        { op: 'search', key: 7 },
        { op: 'delete', key: 10 },
      ],
    },
    {
      from: [],
      ops: [10, 5, 15, 3, 7, 12].map((key) => ({ op: 'insert', key })),
    },
  ],
  start,
  describe: describeTreap,
  declare,
  clear: clearPointers,
  operations: [searchOp, insertOp, deleteOp],
});
