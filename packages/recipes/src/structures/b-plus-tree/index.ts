/**
 * B+ trees (ADR 0046): `b-plus-tree.search`, `b-plus-tree.range-search`,
 * `b-plus-tree.insert`, `b-plus-tree.delete` and the sequence
 * `b-plus-tree`, drawn with the `btree` kind and its protocol 1.1 leaf
 * links. A tree of minimum degree `t` (2 to 5, default 3) starts from
 * distinct safe integer keys inserted one by one or from the notation
 * `[30] ([10 20] [30 40])`; `after` is `{ t, tree }` in that notation.
 */
import { z } from 'zod';

import { defineStructure, MAX_SIZE, operationsOf } from '../../structure.ts';
import { silentHandle } from '../../trace.ts';
import { stepsOf } from '../red-black/engine.ts';
import {
  BP_DELETE,
  BP_INSERT,
  BP_RANGE_SEARCH,
  BP_SEARCH,
} from './listings.ts';
import {
  buildTree,
  emptyTree,
  isLeaf,
  nodeOf,
  printTree,
  size,
  type BPlusTree,
} from './model.ts';
import { parseIn } from '../../notation/error.ts';
import {
  KeyArray,
  KEYS_FORM,
  Keys,
  parseKeys,
  parseTree,
  safeKey,
  SafeKey,
  textOf,
  TREE_FORM,
  TreeText,
} from './notation.ts';
import {
  insert,
  rangeSearch,
  remove,
  search,
  type BRun,
} from './operations.ts';

export type { BPlusTree } from './model.ts';
export { MAX_TEXT as B_PLUS_TREE_MAX_TEXT } from './notation.ts';

/** A starting tree: its minimum degree and its keys or shape. */
export interface BPlusDescribed {
  readonly t: number;
  /** Keys inserted one by one. */
  readonly keys?: readonly number[];
  /** A tree in the notation. */
  readonly tree?: string;
}

/**
 * A starting tree as `from` gives it: keys inserted one by one into a
 * tree with t = 3, as an array or as text, a tree in the notation, or a
 * described tree with its own `t`.
 */
export type BPlusFrom = readonly number[] | string | BPlusDescribed;

/** The described form of any starting tree. */
function described(from: BPlusFrom): BPlusDescribed {
  if (typeof from === 'string')
    return from.includes('(')
      ? { t: 3, tree: from }
      : { t: 3, keys: parseKeys(from) };
  if (Array.isArray(from)) return { t: 3, keys: from as readonly number[] };
  return from as BPlusDescribed;
}

const T = z.int().min(2).max(5);

const FromSchema = z
  .union([
    // A string with parentheses is a tree; any other string is keys.
    textOf('A tree or key list')
      .transform((s, ctx): BPlusFrom => {
        if (!s.includes('('))
          return {
            t: 3,
            keys: parseIn(s, ctx, parseKeys, `Write ${KEYS_FORM}.`),
          };
        parseIn(s, ctx, parseTree, `Write ${TREE_FORM}.`);
        return { t: 3, tree: s };
      })
      .describe(`Keys as text (${KEYS_FORM}) or a tree (${TREE_FORM}).`),
    KeyArray.transform((keys): BPlusFrom => ({ t: 3, keys })),
    z.strictObject({
      t: T.default(3).describe('The minimum degree t, from 2 to 5.'),
      keys: Keys.optional().describe(`Keys inserted one by one: ${KEYS_FORM}.`),
      tree: TreeText.optional().describe(`A tree: ${TREE_FORM}.`),
    }),
  ])
  .describe(
    `The starting B+ tree: distinct safe integer keys inserted one by one into a tree with t = 3 (${KEYS_FORM}), a tree in the notation (${TREE_FORM}), or { "t", "keys" | "tree" } for another minimum degree. \`after\` is { "t", "tree" }.`,
  ) as unknown as z.ZodType<BPlusFrom, unknown>;

const silent: BRun = { step: () => undefined, on: silentHandle('btree') };

function start(given: BPlusFrom): BPlusTree {
  const from = described(given);
  if (from.keys !== undefined && from.tree !== undefined)
    throw new RangeError('Give `keys` or `tree`, not both');
  if (from.tree !== undefined) {
    const tree = buildTree(parseTree(from.tree), from.t);
    if (size(tree) > MAX_SIZE)
      throw new RangeError(`A tree holds at most ${MAX_SIZE} keys`);
    return tree;
  }
  const keys = (from.keys ?? []).map((k) => safeKey(k));
  const seen = new Set<number>();
  for (const k of keys) {
    if (seen.has(k)) throw new RangeError(`The key ${k} is given twice`);
    seen.add(k);
  }
  return keys.reduce((b, k) => insert(b, k, silent), emptyTree(from.t));
}

/** The declaration: nodes in preorder, with leaf links (protocol 1.1). */
function declare(b: BPlusTree) {
  const order: string[] = [];
  const walk = (id: string) => {
    order.push(id);
    nodeOf(b, id).children.forEach(walk);
  };
  walk(b.root);
  return {
    kind: 'btree' as const,
    leafLinks: true,
    nodes: order.map((id) => {
      const n = nodeOf(b, id);
      return {
        id,
        keys: n.keys.map((k) => ({ id: k.id, value: k.value })),
        ...(isLeaf(n) ? {} : { children: [...n.children] }),
      };
    }),
    root: b.root,
  };
}

const runOf = (
  trace: Parameters<typeof stepsOf>[0],
  on: BRun['on'],
  listing: Parameters<typeof stepsOf>[1],
): BRun => ({ step: stepsOf(trace, listing), on });

const DEEP: BPlusFrom = {
  t: 2,
  tree: '[40] ([20] ([10] [20 30]) [60] ([40 50] [60 70 80]))',
};
const FULL_LEAF: BPlusFrom = { t: 2, tree: '[30] ([10 20 25] [30 40])' };
/** Keys inserted one by one with t = 3: [30 50] ([10 20] [30 40] [50 … 90]). */
const NINE = [10, 20, 30, 40, 50, 60, 70, 80, 90];

const op = operationsOf<BPlusTree, BPlusFrom, 'btree'>();

const key = (what: string) => SafeKey.describe(what);

/** B+ trees: search, range search, and one-pass insertion and deletion. */
export const bPlusTree = defineStructure<BPlusTree, BPlusFrom, 'btree'>({
  id: 'b-plus-tree',
  title: { en: 'B+ tree', zh: 'B+ 树' },
  topic: 'trees',
  summary: {
    en: 'A B-tree that keeps every key in a leaf and links the leaves left to right: inner nodes hold separators that only route a search, so a range search finds its first key once and then walks along the leaves.',
    zh: '一种把所有关键字都放在叶子中、并把叶子从左到右链接起来的 B 树：内部节点只存放引导查找的分隔关键字，所以范围查找只需找到第一个关键字，然后沿叶子往右走。',
  },
  name: 'T',
  kind: 'btree',
  from: FromSchema,
  examples: [
    {
      from: { t: 2, keys: [10, 20, 30] },
      ops: [
        { op: 'insert', key: 40 },
        { op: 'insert', key: 50 },
        { op: 'range-search', lo: 15, hi: 45 },
        { op: 'delete', key: 10 },
        { op: 'search', key: 40 },
      ],
    },
  ],
  start,
  describe: (b) => ({ t: b.t, tree: printTree(b) }),
  declare,
  clear(on) {
    on.pointer({ name: 'x', node: null });
  },
  operations: [
    op({
      name: 'search',
      title: { en: 'search', zh: '查找' },
      summary: {
        en: 'Walks down from the root, going right of every separator at most the key, to the one leaf that can hold it, and compares the key with that leaf’s keys.',
        zh: '从根往下走，越过每个不大于关键字的分隔关键字，到达唯一可能存放它的叶子，再把关键字和这个叶子的关键字比较。',
      },
      args: { key: key('The safe integer key to find.') },
      examples: [
        { from: NINE, key: 40 },
        { from: NINE, key: 45 },
      ],
      code: BP_SEARCH,
      titleOf: ({ key: k }) => ({ en: `search ${k}`, zh: `查找 ${k}` }),
      apply: (s, { key: k }, trace, on) => ({
        state: s,
        result: search(s, safeKey(k), runOf(trace, on, BP_SEARCH)),
      }),
    }),
    op({
      name: 'range-search',
      title: { en: 'range search', zh: '范围查找' },
      summary: {
        en: 'Walks down to the leaf where the lower bound belongs, then along the leaf chain, reporting every key in the range until a key above it or the end of the chain.',
        zh: '先走到下界所在的叶子，再沿叶子链表往右走，报告范围内的每个关键字，直到遇到比上界大的关键字或链表结束。',
      },
      args: {
        lo: key('The lower bound, a safe integer.'),
        hi: key('The upper bound, a safe integer at least lo.'),
      },
      examples: [
        { from: NINE, lo: 15, hi: 55 },
        { from: DEEP, lo: 25, hi: 65 },
      ],
      code: BP_RANGE_SEARCH,
      titleOf: ({ lo, hi }) => ({
        en: `range search ${lo} to ${hi}`,
        zh: `范围查找 ${lo} 到 ${hi}`,
      }),
      apply: (s, { lo, hi }, trace, on) => {
        const [a, b] = [safeKey(lo, 'lo'), safeKey(hi, 'hi')];
        if (a > b)
          throw new RangeError(
            `The range is empty: lo = ${a} is greater than hi = ${b}`,
          );
        return {
          state: s,
          result: rangeSearch(s, a, b, runOf(trace, on, BP_RANGE_SEARCH)),
        };
      },
    }),
    op({
      name: 'insert',
      title: { en: 'insert', zh: '插入' },
      summary: {
        en: 'Inserts a key into its leaf in one pass down, splitting every full node first: a full leaf keeps every key and copies the new leaf’s first key up as a separator.',
        zh: '一趟向下把关键字插入它所在的叶子，先分裂遇到的每个满节点：满的叶子保留所有关键字，并把新叶子第一个关键字的副本作为分隔关键字升上去。',
      },
      args: { key: key('The safe integer key to insert.') },
      examples: [
        { from: FULL_LEAF, key: 22 },
        { from: { t: 2, keys: [10, 20, 30] }, key: 40 },
      ],
      code: BP_INSERT,
      titleOf: ({ key: k }) => ({ en: `insert ${k}`, zh: `插入 ${k}` }),
      apply: (s, { key: k }, trace, on) => ({
        state: insert(s, safeKey(k), runOf(trace, on, BP_INSERT)),
        result: null,
      }),
    }),
    op({
      name: 'delete',
      title: { en: 'delete', zh: '删除' },
      summary: {
        en: 'Deletes a key from its leaf in one pass down, borrowing or merging so that every node it enters has at least t keys; between leaves a borrow relabels the separator and a merge drops it.',
        zh: '一趟向下从叶子中删除关键字，通过借或合并使进入的每个节点至少有 t 个关键字；在叶子之间，借关键字时改写分隔关键字，合并时去掉分隔关键字。',
      },
      args: { key: key('The safe integer key to delete.') },
      examples: [
        { from: NINE, key: 10 },
        { from: DEEP, key: 10 },
      ],
      code: BP_DELETE,
      titleOf: ({ key: k }) => ({ en: `delete ${k}`, zh: `删除 ${k}` }),
      apply: (s, { key: k }, trace, on) => ({
        state: remove(s, safeKey(k), runOf(trace, on, BP_DELETE)),
        result: null,
      }),
    }),
  ],
});
