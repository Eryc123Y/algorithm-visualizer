/**
 * Segment tree operations: `segment-tree.query`, `segment-tree.update`, and
 * the sequence `segment-tree`. Each node stores the sum of a closed 0-based
 * interval `[lo, hi]` annotated beside the node, with the underlying array `A`
 * shown alongside as an auxiliary structure.
 */
import type { StructureDeclInput, TreeNode } from '@algomotion/spec';
import { z } from 'zod';

import { defineStructure, MAX_SIZE, operationsOf } from '../../structure.ts';
import { textIn } from '../../text.ts';
import { SEG_QUERY, SEG_UPDATE } from './listings.ts';
import {
  buildSegTree,
  describeSegTree,
  nodeOf,
  preorder,
  type SegTreeState,
} from './model.ts';
import {
  boundedNumberListSchema,
  parseBoundedNumbers,
  SafeInt,
} from './notation.ts';
import { clearPointers, query, update } from './operations.ts';

export type SegTreeFrom = readonly number[];
export type { SegNode, SegTreeState } from './model.ts';
export { parseBoundedNumbers as parseSegTreeInput } from './notation.ts';

const FromSchema = boundedNumberListSchema(
  'A segment tree',
  `Underlying array of 1 to ${MAX_SIZE} safe integers, e.g. [2, 5, 1, 4, 9, 3].`,
  MAX_SIZE,
);

const Index = z
  .int()
  .min(0)
  .max(MAX_SIZE - 1);

function declareTree(s: SegTreeState): StructureDeclInput & { kind: 'tree' } {
  const nodes = preorder(s).map((id): TreeNode => {
    const { sum, left, right } = nodeOf(s, id);
    return left === null && right === null
      ? { id, value: sum }
      : { id, value: sum, children: [left, right] };
  });
  return {
    kind: 'tree',
    binary: true,
    nodes,
    roots: [s.root],
  };
}

const SAMPLE: readonly number[] = [2, 5, 1, 4, 9, 3];

const op = operationsOf<SegTreeState, SegTreeFrom, 'tree'>();

const queryOp = op({
  name: 'query',
  title: { en: 'range query', zh: '区间查询' },
  summary: {
    en: 'Computes the sum over a closed 0-based range [l, r] by combining at most O(log n) covered segment nodes.',
    zh: '通过合并至多 O(log n) 个被完全覆盖的线段树节点，计算闭区间 [l, r]（0 起下标）的元素和。',
  },
  args: {
    l: Index.describe('0-based left endpoint of the query range.'),
    r: Index.describe('0-based right endpoint of the query range (l <= r).'),
  },
  examples: [
    { from: SAMPLE, l: 1, r: 4 },
    { from: [3, 1, 4, 1, 5, 9, 2, 6], l: 2, r: 6 },
  ],
  code: SEG_QUERY,
  titleOf: ({ l, r }) => ({ en: `query ${l} ${r}`, zh: `查询 [${l}, ${r}]` }),
  apply: (s, { l, r }, trace, on, sides) => query(s, l, r, trace, on, sides),
});

const updateOp = op({
  name: 'update',
  title: { en: 'point update', zh: '单点更新' },
  summary: {
    en: 'Assigns A[index] = value at the corresponding leaf and recomputes every ancestor sum back to the root.',
    zh: '将对应叶子处的 A[index] 赋值为 value，并沿路径回溯重新计算所有祖先节点的区间和。',
  },
  args: {
    index: Index.describe('0-based index in A to assign.'),
    value: SafeInt.describe('New safe integer value to assign to A[index].'),
  },
  examples: [{ from: SAMPLE, index: 2, value: 10 }],
  code: SEG_UPDATE,
  titleOf: ({ index, value }) => ({
    en: `update ${index} ${value}`,
    zh: `更新 A[${index}] 为 ${value}`,
  }),
  apply: (s, { index, value }, trace, on, sides) =>
    update(s, index, value, trace, on, sides),
});

/** Operations on a sum segment tree with auxiliary input array `A`. */
export const segmentTree = defineStructure<SegTreeState, SegTreeFrom, 'tree'>({
  id: 'segment-tree',
  title: { en: 'Segment tree', zh: '线段树' },
  topic: 'trees',
  summary: {
    en: 'Answers range sum queries and point updates in O(log n) time over a binary tree of interval sums.',
    zh: '借助维护区间和的二叉树，在 O(log n) 时间内完成区间求和查询与单点赋值更新。',
  },
  name: 'tree',
  heading: { en: 'segment tree', zh: '线段树' },
  kind: 'tree',
  from: FromSchema,
  examples: [
    {
      from: SAMPLE,
      ops: [
        { op: 'query', l: 1, r: 4 },
        { op: 'update', index: 2, value: 10 },
        { op: 'query', l: 1, r: 4 },
      ],
    },
  ],
  start: (from) =>
    buildSegTree(
      typeof from === 'string'
        ? parseBoundedNumbers(from, 'A segment tree')
        : from,
    ),
  describe: describeSegTree,
  declare: declareTree,
  auxiliary(from, _calls, locale = 'en') {
    const values =
      typeof from === 'string'
        ? parseBoundedNumbers(from, 'A segment tree')
        : from;
    return {
      A: {
        kind: 'array',
        label: textIn({ en: 'array A', zh: '原数组 A' }, locale),
        initial: values.map((value, k) => ({ id: `a${k}`, value })),
      },
    };
  },
  clear: clearPointers,
  operations: [queryOp, updateOp],
});
