/**
 * Bottom-up splay tree operations: `splay-tree.search`, `splay-tree.insert`,
 * `splay-tree.delete` and the sequence `splay-tree`.
 *
 * Every operation restructures the tree via bottom-up splaying (`zig`,
 * `zig-zig`, `zig-zag`). Starting states accept keys in insertion order or
 * an explicit `{ levelOrder }` binary search tree; `after` returns
 * `{ levelOrder }` so chained runs preserve the exact splayed shape.
 */
import type { TreeNode } from '@algomotion/spec';
import { z } from 'zod';

import { listField } from '../../notation/schema.ts';
import { defineStructure, MAX_SIZE, operationsOf } from '../../structure.ts';
import { silentHandle, silentTrace } from '../../trace.ts';
import { SPLAY_DELETE, SPLAY_INSERT, SPLAY_SEARCH } from './listings.ts';
import {
  buildTree,
  describeTree,
  EMPTY,
  LEVEL_ORDER_LIMIT,
  nodeOf,
  preorder,
  type DescribedSplay,
  type SplayState,
} from './model.ts';
import { clearPointers, insert, remove, search } from './operations.ts';

export type SplayFrom = readonly number[] | DescribedSplay;
export type { DescribedSplay, SplayState } from './model.ts';

const Key = z.number().describe('A key.');

const keyList = listField(
  z
    .array(z.number())
    .max(MAX_SIZE)
    .describe(
      'Keys inserted in order to build the starting splay tree, e.g. [10, 20, 30, 40, 50].',
    ),
  'number',
);

const levelList = listField(
  z.array(z.number().nullable()).max(LEVEL_ORDER_LIMIT),
  'level',
);

const FromSchema = z.union([
  keyList,
  z
    .strictObject({ levelOrder: levelList })
    .describe(
      'A binary search tree in level order, null for a gap, as LeetCode writes one. This is the form of `after`, e.g. { "levelOrder": [30, 20, 40, 10, null, null, 50] }.',
    ),
]) as unknown as z.ZodType<SplayFrom, unknown>;

function start(from: SplayFrom): SplayState {
  if (!Array.isArray(from)) return buildTree(from as DescribedSplay);
  const trace = silentTrace();
  const on = silentHandle('tree');
  return (from as readonly number[]).reduce(
    (s, key) => insert(s, key, trace, on).state,
    EMPTY,
  );
}

function declare(s: SplayState) {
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

const SPINE: readonly number[] = [10, 20, 30, 40, 50];
const ZIGZAG: readonly number[] = [10, 50, 20, 40, 30];

const op = operationsOf<SplayState, SplayFrom, 'tree'>();

const searchOp = op({
  name: 'search',
  title: { en: 'search', zh: '查找' },
  summary: {
    en: 'Searches for a key and splays the found node (or the last visited node if absent) to the root.',
    zh: '查找关键字，并将找到的节点（若未找到则为最后访问的节点）伸展到根。',
  },
  args: { key: Key.describe('The key to look for.') },
  examples: [
    { from: SPINE, key: 10 },
    { from: ZIGZAG, key: 45 },
  ],
  code: SPLAY_SEARCH,
  titleOf: ({ key }) => ({ en: `search ${key}`, zh: `查找 ${key}` }),
  apply: (s, { key }, trace, on) => search(s, key, trace, on),
});

const insertOp = op({
  name: 'insert',
  title: { en: 'insert', zh: '插入' },
  summary: {
    en: 'Inserts a key by binary search tree order and splays it to the root via zig, zig-zig and zig-zag rotations.',
    zh: '按二叉搜索树顺序插入关键字，再通过单旋、一字型双旋和之字型双旋将其伸展到根。',
  },
  args: { key: Key.describe('The key to insert.') },
  examples: [
    { from: SPINE, key: 25 },
    { from: [10, 50, 20, 40], key: 30 },
  ],
  code: SPLAY_INSERT,
  titleOf: ({ key }) => ({ en: `insert ${key}`, zh: `插入 ${key}` }),
  apply: (s, { key }, trace, on) => insert(s, key, trace, on),
});

const deleteOp = op({
  name: 'delete',
  title: { en: 'delete', zh: '删除' },
  summary: {
    en: 'Splays the target key to the root, removes it, splays the maximum of the left subtree to its root, and joins the right subtree.',
    zh: '将目标关键字伸展到根并删除，再把左子树的最大节点伸展到左子树根部并合并右子树。',
  },
  args: { key: Key.describe('The key to delete.') },
  examples: [
    { from: [10, 50, 20, 40, 30, 15], key: 30 },
    { from: SPINE, key: 30 },
  ],
  code: SPLAY_DELETE,
  titleOf: ({ key }) => ({ en: `delete ${key}`, zh: `删除 ${key}` }),
  apply: (s, { key }, trace, on) => remove(s, key, trace, on),
});

/** Operations on a bottom-up splay tree. */
export const splayTree = defineStructure<SplayState, SplayFrom, 'tree'>({
  id: 'splay-tree',
  title: { en: 'Splay tree', zh: '伸展树' },
  topic: 'trees',
  summary: {
    en: 'Searches, inserts and deletes keys in a bottom-up splay tree, moving every accessed node to the root with zig, zig-zig and zig-zag rotations.',
    zh: '在自底向上伸展树中查找、插入和删除关键字，用单旋、一字型双旋和之字型双旋将每次访问的节点移动到根。',
  },
  name: 'splay',
  heading: { en: 'splay', zh: '伸展树' },
  kind: 'tree',
  from: FromSchema,
  examples: [
    {
      from: SPINE,
      ops: [
        { op: 'search', key: 10 },
        { op: 'insert', key: 25 },
        { op: 'delete', key: 30 },
      ],
    },
    {
      from: [],
      ops: [10, 50, 20, 40, 30].map((key) => ({ op: 'insert', key })),
    },
  ],
  start,
  describe: describeTree,
  declare,
  clear: clearPointers,
  operations: [searchOp, insertOp, deleteOp],
});
