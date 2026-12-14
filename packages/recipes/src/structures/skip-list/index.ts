/**
 * Skip lists (ADR 0047): `skip-list.search`, `skip-list.insert`,
 * `skip-list.delete` and the sequence `skip-list`, drawn with the
 * protocol 1.2 `skipList` kind.
 */
import { z } from 'zod';

import { defineStructure, operationsOf } from '../../structure.ts';
import { stepsOf } from '../red-black/engine.ts';
import { safeKey, SafeKey } from '../b-plus-tree/notation.ts';
import { SL_DELETE, SL_INSERT, SL_SEARCH } from './listings.ts';
import {
  buildFromKeys,
  buildFromTowers,
  describeList,
  emptyList,
  MAX_LEVEL,
  type SkipList,
} from './model.ts';
import {
  described,
  SkipListFromSchema,
  type SkipListFrom,
} from './notation.ts';
import { insert, remove, search, type SLRun } from './operations.ts';

export type { SkipList, SkipNode } from './model.ts';
export {
  defaultHeight as skipListDefaultHeight,
  MAX_LEVEL as SKIP_LIST_MAX_LEVEL,
} from './model.ts';
export {
  parseSkipListKeys,
  parseTowers,
  SKIP_LIST_MAX_TEXT,
  type SkipListDescribed,
  type SkipListFrom,
} from './notation.ts';

function start(given: SkipListFrom): SkipList {
  const from = described(given);
  if (from.keys !== undefined && from.towers !== undefined)
    throw new RangeError('Give `keys` or `towers`, not both');
  if (from.towers !== undefined)
    return buildFromTowers(from.maxLevel, from.towers);
  if (from.keys !== undefined) return buildFromKeys(from.maxLevel, from.keys);
  return emptyList(from.maxLevel);
}

function declare(list: SkipList) {
  return {
    kind: 'skipList' as const,
    maxLevel: list.maxLevel,
    nodes: list.nodes.map((n) => ({
      id: n.id,
      value: n.key,
      height: n.height,
    })),
  };
}

const runOf = (
  trace: Parameters<typeof stepsOf>[0],
  on: SLRun['on'],
  listing: Parameters<typeof stepsOf>[1],
): SLRun => ({ step: stepsOf(trace, listing), on });

const SAMPLE: SkipListFrom = [
  [10, 1],
  [20, 3],
  [30, 1],
  [40, 2],
  [50, 1],
  [60, 4],
  [70, 2],
];

const op = operationsOf<SkipList, SkipListFrom, 'skipList'>();

/** Skip lists: search, insert and delete across multi-level express lanes. */
export const skipList = defineStructure<SkipList, SkipListFrom, 'skipList'>({
  id: 'skip-list',
  title: { en: 'Skip list', zh: '跳表' },
  topic: 'lists',
  summary: {
    en: 'A sorted linked list with multi-level express lanes: each search starts at the top level of the head, jumps forward while the next key is smaller, and drops a level until level 0.',
    zh: '一种带多层快速通道的有序链表：每次查找从头节点的最高层出发，在下一个关键字更小时向前跳跃，否则下降一层直到第 0 层。',
  },
  name: 'S',
  kind: 'skipList',
  from: SkipListFromSchema,
  examples: [
    {
      from: {
        maxLevel: 3,
        towers: [
          [10, 1],
          [20, 3],
          [30, 1],
          [40, 2],
        ],
      },
      ops: [
        { op: 'insert', key: 25, height: 2 },
        { op: 'search', key: 25 },
        { op: 'delete', key: 20 },
        { op: 'search', key: 20 },
      ],
    },
  ],
  start,
  describe: describeList,
  declare,
  clear(on) {
    on.pointer({ name: 'x', node: null });
  },
  operations: [
    op({
      name: 'search',
      title: { en: 'search', zh: '查找' },
      summary: {
        en: 'Starts at the top active level of the head, follows forward links while the next key is smaller, drops down to level 0, and checks whether the next key matches.',
        zh: '从头节点的最高活跃层出发，在下一个关键字更小时沿前向指针前进，逐层下降到第 0 层，并检查下一个关键字是否相等。',
      },
      args: {
        key: SafeKey.describe('The safe integer key to find.'),
      },
      examples: [
        { from: SAMPLE, key: 40 },
        { from: SAMPLE, key: 45 },
      ],
      code: SL_SEARCH,
      titleOf: ({ key }) => ({ en: `search ${key}`, zh: `查找 ${key}` }),
      apply: (s, { key }, trace, on) => ({
        state: s,
        result: search(s, safeKey(key), runOf(trace, on, SL_SEARCH)),
      }),
    }),
    op({
      name: 'insert',
      title: { en: 'insert', zh: '插入' },
      summary: {
        en: 'Walks right and down while recording each level’s predecessor, then splices a new tower of the given or deterministic default height into every level it reaches.',
        zh: '向右并向下遍历并记录每一层的前驱，然后按指定高度或默认高度把新节点的塔接入其到达的每一层。',
      },
      args: {
        key: SafeKey.describe('The safe integer key to insert.'),
        height: z
          .int()
          .min(1)
          .max(MAX_LEVEL)
          .optional()
          .describe(
            `Optional tower height from 1 to maxLevel (at most ${MAX_LEVEL}); omitted uses the key’s deterministic default height.`,
          ),
      },
      examples: [
        { from: SAMPLE, key: 35, height: 3 },
        { from: SAMPLE, key: 25 },
      ],
      code: SL_INSERT,
      titleOf: ({ key, height }) => ({
        en:
          height === undefined
            ? `insert ${key}`
            : `insert ${key} (h=${height})`,
        zh:
          height === undefined
            ? `插入 ${key}`
            : `插入 ${key}（高度 ${height}）`,
      }),
      apply: (s, { key, height }, trace, on) => ({
        state: insert(s, safeKey(key), height, runOf(trace, on, SL_INSERT)),
        result: null,
      }),
    }),
    op({
      name: 'delete',
      title: { en: 'delete', zh: '删除' },
      summary: {
        en: 'Walks right and down to find each level’s predecessor, then removes the target tower and bypasses it at every level it reached.',
        zh: '向右并向下查找每一层的前驱，然后删除目标塔并在其到达的每一层绕过它重新连接前向指针。',
      },
      args: {
        key: SafeKey.describe('The safe integer key to delete.'),
      },
      examples: [
        { from: SAMPLE, key: 20 },
        { from: SAMPLE, key: 60 },
      ],
      code: SL_DELETE,
      titleOf: ({ key }) => ({ en: `delete ${key}`, zh: `删除 ${key}` }),
      apply: (s, { key }, trace, on) => ({
        state: remove(s, safeKey(key), runOf(trace, on, SL_DELETE)),
        result: null,
      }),
    }),
  ],
});
