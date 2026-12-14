/**
 * Property tests of the recipes (recipe-properties.ts): Search trees: AVL, red-black, order-statistic, interval, B-trees, B+ trees, treaps and splay trees.
 * Random inputs from each recipe's domain must give a document that loads,
 * ends with the right answer (checked against independent reference
 * implementations), lays out inside a fixed-size scene in every frame,
 * renders to clean SVG and runs the same in Chinese.
 *
 * Run bigger with e.g. `FUZZ_RUNS=2000 npx vitest run --project recipes
 * tests/properties/search-trees.spec.ts`.
 */
import fc from 'fast-check';
import { expect } from 'vitest';

import { leavesInOrder } from '@algomotion/core';

import { bPlusProblems } from '../b-plus-tree-reference.ts';
import { runOk, stateOf } from '../helpers.ts';
import { recipe } from '../recipe-properties.ts';
import {
  drawnShape,
  RefTree,
  redBlackProblems,
} from '../red-black-reference.ts';
import {
  drawnSplayShape,
  RefSplayTree,
  splayProblems,
} from '../splay-tree-reference.ts';
import {
  drawnTreapShape,
  RefTreap,
  treapProblems,
} from '../treap-reference.ts';
import {
  smallInt,
  ascending,
  inorder,
  heights,
  avlRuns,
  redBlackRuns,
  intervals,
} from './shared.ts';

recipe(
  'avl',
  avlRuns,
  (input, locale) => runOk('avl', input, locale).document,
  (trace, { from, ops }) => {
    const tree = stateOf(trace, 'avl', 'tree');
    const all = [...from, ...ops.map((o) => o.key)];
    expect(inorder(tree)).toEqual(ascending([...new Set(all)]));
    expect(tree.data.roots).toHaveLength(1);
    const h = heights(tree);
    for (const node of tree.data.nodes) {
      const [l, r] = [0, 1].map((k) => {
        const c = node.children[k] ?? null;
        return c === null ? 0 : h.get(c)!;
      });
      expect(Math.abs(l! - r!)).toBeLessThanOrEqual(1);
      expect(tree.marks.notes[node.id]).toBe(`h=${h.get(node.id)}`);
    }
  },
);

recipe(
  'red-black-tree',
  redBlackRuns,
  (input, locale) => runOk('red-black-tree', input, locale).document,
  (trace, { from, ops }) => {
    const ref = new RefTree<number>((a, b) => a < b);
    for (const key of from) ref.insert(key);
    for (const { op, key } of ops)
      if (op === 'insert') ref.insert(key);
      else ref.delete(key);
    const tree = stateOf(trace, 'T', 'tree');
    expect(drawnShape(tree)).toEqual(ref.shape());
    expect(
      redBlackProblems(tree, (a, b) => (a as number) < (b as number)),
    ).toEqual([]);
    // Each operation ends with a red–black tree and no pointer left over.
    const sections = trace.visualization.sections ?? [];
    for (const { start } of sections.slice(1)) {
      const before = stateOf(trace, 'T', 'tree', start);
      expect(
        redBlackProblems(before, (a, b) => (a as number) < (b as number)),
      ).toEqual([]);
    }
    // The successor's pointer goes once it has moved up.
    expect(Object.keys(tree.marks.pointers)).not.toContain('y');
    // Every frame, also in the middle of a deletion, draws one search
    // tree: the moves of a step leave no stray root behind.
    for (let k = 0; k <= trace.length; k++) {
      const at = stateOf(trace, 'T', 'tree', k);
      expect(at.data.roots.length, `frame ${k}`).toBeLessThanOrEqual(1);
      const keys = inorder(at) as number[];
      expect(keys, `frame ${k}`).toEqual(ascending(keys));
    }
  },
);

recipe(
  'order-statistic-tree',
  fc
    .tuple(
      fc.uniqueArray(smallInt, { minLength: 1, maxLength: 24 }),
      fc.array(
        fc.oneof(
          fc.record({
            op: fc.constantFrom('insert', 'delete', 'rank'),
            key: smallInt,
          }),
          fc.record({ op: fc.constant('select'), i: fc.constant(1) }),
        ),
        { minLength: 1, maxLength: 8 },
      ),
    )
    // Keep the first key, so that every select of rank 1 has one to find.
    .map(([from, ops]) => ({
      from,
      ops: ops.map((o) =>
        o.op === 'delete' && o.key === from[0] ? { ...o, key: o.key + 101 } : o,
      ),
    })),
  (input, locale) => runOk('order-statistic-tree', input, locale).document,
  (trace, { from, ops }) => {
    const keys = new Set(from);
    for (const o of ops)
      if (o.op === 'insert') keys.add(o.key);
      else if (o.op === 'delete') keys.delete(o.key);
    expect(inorder(stateOf(trace, 'T', 'tree'))).toEqual(ascending([...keys]));
  },
);

recipe(
  'interval-tree',
  fc
    .tuple(
      fc.uniqueArray(intervals, { maxLength: 24, selector: (i) => i.join() }),
      fc.array(
        fc.record({
          op: fc.constantFrom('insert', 'delete', 'search'),
          interval: intervals,
        }),
        { minLength: 1, maxLength: 8 },
      ),
    )
    .map(([from, ops]) => ({ from, ops })),
  (input, locale) => runOk('interval-tree', input, locale).document,
  (trace, { from, ops }) => {
    const keys = new Map(from.map((i) => [i.join(), i]));
    for (const { op, interval } of ops)
      if (op === 'insert') keys.set(interval.join(), interval);
      else if (op === 'delete') keys.delete(interval.join());
    const sorted = [...keys.values()]
      .sort((a, b) => a[0] - b[0] || a[1] - b[1])
      .map(([a, b]) => `[${a},${b}]`);
    expect(inorder(stateOf(trace, 'T', 'tree'))).toEqual(sorted);
  },
);

recipe(
  'b-tree',
  fc.record({
    from: fc.record({
      t: fc.integer({ min: 2, max: 4 }),
      keys: fc.uniqueArray(fc.integer({ min: 0, max: 60 }), { maxLength: 24 }),
    }),
    ops: fc.array(
      fc.record({
        op: fc.constantFrom('insert', 'delete', 'search'),
        key: fc.integer({ min: 0, max: 60 }),
      }),
      { minLength: 1, maxLength: 8 },
    ),
  }),
  (input, locale) => runOk('b-tree', input, locale).document,
  (trace, { from, ops }) => {
    const keys = new Set(from.keys);
    for (const { op, key } of ops)
      if (op === 'insert') keys.add(key);
      else if (op === 'delete') keys.delete(key);
    // An inorder walk of the drawn B-tree gives the keys in order.
    const s = stateOf(trace, 'T', 'btree');
    const byId = new Map(s.data.nodes.map((n) => [n.id, n]));
    const walk = (id: string): unknown[] => {
      const n = byId.get(id)!;
      if (n.children.length === 0) return n.keys.map((k) => k.value);
      return n.children.flatMap((c, i) => [
        ...walk(c),
        ...(i < n.keys.length ? [n.keys[i]!.value] : []),
      ]);
    };
    expect(walk(s.data.root)).toEqual(ascending([...keys]));
  },
);

type BPlusCall =
  | { op: 'insert' | 'delete' | 'search'; key: number }
  | { op: 'range-search'; lo: number; hi: number };

recipe(
  'b-plus-tree',
  fc.record({
    from: fc.record({
      t: fc.integer({ min: 2, max: 5 }),
      // At most 24 keys and 8 operations: never more than 32 keys.
      keys: fc.uniqueArray(fc.integer({ min: -40, max: 60 }), {
        maxLength: 24,
      }),
    }),
    ops: fc.array(
      fc.oneof(
        fc.record({
          op: fc.constantFrom('insert', 'delete', 'search'),
          key: fc.integer({ min: -40, max: 60 }),
        }),
        fc
          .tuple(
            fc.integer({ min: -45, max: 65 }),
            fc.integer({ min: 0, max: 50 }),
          )
          .map(([lo, span]) => ({
            op: 'range-search' as const,
            lo,
            hi: lo + span,
          })),
      ) as fc.Arbitrary<BPlusCall>,
      { minLength: 1, maxLength: 8 },
    ),
  }),
  (input, locale) => runOk('b-plus-tree', input, locale).document,
  (trace, input) => {
    const { from, ops } = input;
    const keys = new Set(from.keys);
    const expected = ops.map((o) => {
      if (o.op === 'insert') keys.add(o.key);
      if (o.op === 'delete') keys.delete(o.key);
      if (o.op === 'search') return keys.has(o.key);
      if (o.op === 'range-search')
        return ascending([...keys].filter((k) => k >= o.lo && k <= o.hi));
      return null;
    });
    // `range-search` returns exactly the stored keys in [lo, hi], in order.
    expect(runOk('b-plus-tree', input).results).toEqual(expected);
    // After every operation: the leaf chain holds every key and no other,
    // strictly increasing; separators bound their subtrees; leaves are
    // level; key counts are within the bounds of t.
    const after = new Set(from.keys);
    const sections = trace.visualization.sections ?? [];
    const frames = [...sections.slice(1).map((s) => s.start), trace.length];
    ops.forEach((o, k) => {
      if (o.op === 'insert') after.add(o.key);
      if (o.op === 'delete') after.delete(o.key);
      const s = stateOf(trace, 'T', 'btree', frames[k]);
      expect(bPlusProblems(s, from.t)).toEqual([]);
      const byId = new Map(s.data.nodes.map((n) => [n.id, n]));
      const chain = leavesInOrder(s.data).flatMap((id) =>
        byId.get(id)!.keys.map((key) => key.value),
      );
      expect(chain).toEqual(ascending([...after]));
    });
  },
);

recipe(
  'treap',
  fc.record({
    from: fc.uniqueArray(smallInt, { maxLength: 20 }),
    ops: fc.array(
      fc.oneof(
        fc.record({
          op: fc.constant('search' as const),
          key: smallInt,
        }),
        fc.record({
          op: fc.constant('insert' as const),
          key: smallInt,
          priority: fc.integer({ min: 1, max: 99 }),
        }),
        fc.record({
          op: fc.constant('insert' as const),
          key: smallInt,
        }),
        fc.record({
          op: fc.constant('delete' as const),
          key: smallInt,
        }),
      ),
      { minLength: 1, maxLength: 8 },
    ),
  }),
  (input, locale) => runOk('treap', input, locale).document,
  (trace, { from, ops }) => {
    const ref = new RefTreap();
    for (const key of from) ref.insert(key);
    for (const call of ops) {
      if (call.op === 'insert')
        ref.insert(call.key, 'priority' in call ? call.priority : undefined);
      else if (call.op === 'delete') ref.delete(call.key);
    }
    const tree = stateOf(trace, 'treap', 'tree');
    expect(drawnTreapShape(tree)).toEqual(ref.shape());
    expect(treapProblems(tree)).toEqual([]);
    for (let k = 0; k <= trace.length; k++) {
      const at = stateOf(trace, 'treap', 'tree', k);
      expect(at.data.roots.length, `frame ${k}`).toBeLessThanOrEqual(1);
      const ks = inorder(at) as number[];
      expect(ks, `frame ${k}`).toEqual(ascending(ks));
    }
  },
);

recipe(
  'splay-tree',
  fc.record({
    from: fc.uniqueArray(smallInt, { maxLength: 20 }),
    ops: fc.array(
      fc.record({
        op: fc.constantFrom('search', 'insert', 'delete'),
        key: smallInt,
      }),
      { minLength: 1, maxLength: 8 },
    ),
  }),
  (input, locale) => runOk('splay-tree', input, locale).document,
  (trace, { from, ops }) => {
    const ref = new RefSplayTree();
    for (const key of from) ref.insert(key);
    for (const { op, key } of ops) {
      if (op === 'search') ref.search(key);
      else if (op === 'insert') ref.insert(key);
      else ref.delete(key);
    }
    const tree = stateOf(trace, 'splay', 'tree');
    expect(drawnSplayShape(tree)).toEqual(ref.shape());
    expect(splayProblems(tree)).toEqual([]);
    // Every frame preserves strictly ascending BST order (even across [L, R] during delete split).
    for (let k = 0; k <= trace.length; k++) {
      const at = stateOf(trace, 'splay', 'tree', k);
      expect(at.data.roots.length, `frame ${k}`).toBeLessThanOrEqual(2);
      const ks = inorder(at) as number[];
      expect(ks, `frame ${k}`).toEqual(ascending(ks));
    }
  },
);
