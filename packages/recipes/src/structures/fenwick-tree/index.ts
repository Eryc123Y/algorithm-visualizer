/**
 * Fenwick tree (Binary Indexed Tree) operations: `fenwick-tree.prefix-sum`,
 * `fenwick-tree.update`, `fenwick-tree.range-sum`, and the sequence
 * `fenwick-tree`.
 *
 * The main structure `BIT` is an `array` of length `n + 1` where slot `0` is
 * an unused sentinel (`'-'`) so indices `1..n` align directly with 1-based bit
 * arithmetic (`i & -i`). Auxiliary structures show the underlying array `A`
 * and a side `table` (`bits`) listing each 1-based index's binary form,
 * `i & -i`, and covered 1-based range.
 */
import type { StructureDeclInput } from '@algomotion/spec';
import { z } from 'zod';

import { defineStructure, MAX_SIZE, operationsOf } from '../../structure.ts';
import { textIn } from '../../text.ts';
import {
  boundedNumberListSchema,
  parseBoundedNumbers,
  SafeInt,
} from '../segment-tree/notation.ts';
import {
  FENWICK_PREFIX_SUM,
  FENWICK_RANGE_SUM,
  FENWICK_UPDATE,
} from './listings.ts';
import {
  bitTableRows,
  buildFenwick,
  describeFenwick,
  type FenwickState,
} from './model.ts';
import { clearMarks, prefixSum, rangeSum, update } from './operations.ts';

export type FenwickFrom = readonly number[];
export type { FenwickState } from './model.ts';

const FromSchema = boundedNumberListSchema(
  'A Fenwick tree',
  `Underlying array of 1 to ${MAX_SIZE} safe integers, e.g. [3, 2, -1, 6, 5, 4, -3, 3].`,
  MAX_SIZE,
);

const OneBasedIndex = z.int().min(1).max(MAX_SIZE);

function declareBit(s: FenwickState): StructureDeclInput & { kind: 'array' } {
  return {
    kind: 'array',
    initial: [
      { id: 'b0', value: '-' },
      ...s.bit.slice(1).map((value, k) => ({ id: `b${k + 1}`, value })),
    ],
  };
}

const SAMPLE: readonly number[] = [3, 2, -1, 6, 5, 4, -3, 3];

const op = operationsOf<FenwickState, FenwickFrom, 'array'>();

const prefixSumOp = op({
  name: 'prefix-sum',
  title: { en: 'prefix sum', zh: '前缀和' },
  summary: {
    en: 'Computes the sum of the first index elements (1-based) by stepping down through i - (i & -i).',
    zh: '不断沿 i - (i & -i) 向下跳转，计算前 index 个元素（1 起下标）的前缀和。',
  },
  args: {
    index: OneBasedIndex.describe('1-based prefix end position (1 to n).'),
  },
  examples: [
    { from: SAMPLE, index: 6 },
    { from: SAMPLE, index: 7 },
  ],
  code: FENWICK_PREFIX_SUM,
  titleOf: ({ index }) => ({
    en: `prefix sum ${index}`,
    zh: `前缀和 [1, ${index}]`,
  }),
  apply: (s, { index }, trace, on, sides) =>
    prefixSum(s, index, trace, on, sides),
});

const updateOp = op({
  name: 'update',
  title: { en: 'point add', zh: '单点增加' },
  summary: {
    en: 'Adds delta to the 1-based position index and climbs through covering BIT cells via i + (i & -i).',
    zh: '在 1 起下标 index 处增加 delta，并沿 i + (i & -i) 向上更新所有覆盖该位置的 BIT 单元。',
  },
  args: {
    index: OneBasedIndex.describe('1-based position to add delta to (1 to n).'),
    delta: SafeInt.describe('Safe integer delta to add to that position.'),
  },
  examples: [{ from: SAMPLE, index: 3, delta: 4 }],
  code: FENWICK_UPDATE,
  titleOf: ({ index, delta }) => ({
    en: `update ${index} ${delta}`,
    zh: `位置 ${index} 加 ${delta}`,
  }),
  apply: (s, { index, delta }, trace, on, sides) =>
    update(s, index, delta, trace, on, sides),
});

const rangeSumOp = op({
  name: 'range-sum',
  title: { en: 'range sum', zh: '区间和' },
  summary: {
    en: 'Computes the closed 1-based range sum [l, r] as prefixSum(r) - prefixSum(l - 1).',
    zh: '利用两个前缀和相减计算闭区间 [l, r]（1 起下标）的元素和。',
  },
  args: {
    l: OneBasedIndex.describe('1-based left endpoint (1 to n).'),
    r: OneBasedIndex.describe('1-based right endpoint (l to n).'),
  },
  examples: [
    { from: SAMPLE, l: 3, r: 6 },
    { from: SAMPLE, l: 1, r: 8 },
  ],
  code: FENWICK_RANGE_SUM,
  titleOf: ({ l, r }) => ({
    en: `range sum ${l} ${r}`,
    zh: `区间和 [${l}, ${r}]`,
  }),
  apply: (s, { l, r }, trace, on, sides) => rangeSum(s, l, r, trace, on, sides),
});

/** Operations on a 1-based Fenwick tree (Binary Indexed Tree). */
export const fenwickTree = defineStructure<FenwickState, FenwickFrom, 'array'>({
  id: 'fenwick-tree',
  title: { en: 'Fenwick tree', zh: '树状数组' },
  topic: 'trees',
  summary: {
    en: 'Maintains prefix sums and point additions in O(log n) time using 1-based lowest-set-bit jumps (i & -i).',
    zh: '借助 1 起下标的最低位运算（i & -i），在 O(log n) 时间内完成前缀和查询、单点增加与区间求和。',
  },
  name: 'BIT',
  heading: { en: 'BIT (1-based)', zh: '树状数组 BIT（1 起）' },
  kind: 'array',
  from: FromSchema,
  examples: [
    {
      from: SAMPLE,
      ops: [
        { op: 'prefix-sum', index: 6 },
        { op: 'update', index: 3, delta: 4 },
        { op: 'range-sum', l: 3, r: 6 },
      ],
    },
  ],
  start: (from) =>
    buildFenwick(
      typeof from === 'string'
        ? parseBoundedNumbers(from, 'A Fenwick tree')
        : from,
    ),
  describe: describeFenwick,
  declare: declareBit,
  auxiliary(from, _calls, locale = 'en') {
    const values =
      typeof from === 'string'
        ? parseBoundedNumbers(from, 'A Fenwick tree')
        : from;
    const n = values.length;
    return {
      A: {
        kind: 'array',
        label: textIn({ en: 'array A', zh: '原数组 A' }, locale),
        initial: values.map((value, k) => ({ id: `a${k}`, value })),
      },
      bits: {
        kind: 'table',
        place: 'side',
        label: textIn({ en: 'bit ranges', zh: '二进制区间' }, locale),
        initial: bitTableRows(n),
        rowLabels: Array.from({ length: n }, (_, k) => k + 1),
        columnLabels: [
          textIn({ en: 'bin', zh: '二进制' }, locale),
          'i & -i',
          textIn({ en: 'range', zh: '区间' }, locale),
        ],
      },
    };
  },
  clear: clearMarks,
  operations: [prefixSumOp, updateOp, rangeSumOp],
});
