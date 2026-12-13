/**
 * Tests for the `treap` structure module against an independent textbook
 * reference implementation (ADR 0018 invariants, rotations, deterministic
 * priorities, chaining, edge cases, and random sequences).
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { TreeState } from '@algomotion/core';
import type { VisualizationInput } from '@algomotion/spec';

import type { TreapFrom } from '../src/structures/treap/index.ts';
import { fuzz, replay, runError, runOk, stateOf } from './helpers.ts';
import { drawnTreapShape, RefTreap, treapProblems } from './treap-reference.ts';

type TreapCall =
  | { readonly op: 'search'; readonly key: number }
  | {
      readonly op: 'insert';
      readonly key: number;
      readonly priority?: number;
    }
  | { readonly op: 'delete'; readonly key: number };

const treeAt = (doc: VisualizationInput, frame?: number): TreeState =>
  stateOf(replay(doc), 'treap', 'tree', frame);

const names = (doc: VisualizationInput) =>
  doc.steps.map((s) => s.meta?.id ?? '');

function reference(from: TreapFrom, ops: readonly TreapCall[] = []) {
  const t = new RefTreap();
  for (const entry of from) {
    if (Array.isArray(entry)) t.insert(entry[0] as number, entry[1] as number);
    else t.insert(entry as number);
  }
  const results = ops.map((call) => {
    if (call.op === 'search') return t.search(call.key);
    if (call.op === 'insert') {
      t.insert(call.key, call.priority);
      return null;
    }
    return t.delete(call.key);
  });
  return { ref: t, results };
}

const EXPLICIT: readonly (readonly [number, number])[] = [
  [10, 15],
  [5, 35],
  [15, 25],
  [3, 60],
  [7, 45],
  [12, 50],
  [18, 40],
];

describe('treap', () => {
  it('starts from frame 0 matching start(from) without animating the build', () => {
    const { document } = runOk('treap.search', { from: EXPLICIT, key: 7 });
    expect(drawnTreapShape(treeAt(document, 0), false)).toEqual(
      reference(EXPLICIT).ref.shapeKeysOnly(),
    );
    expect(drawnTreapShape(treeAt(document), true)).toEqual(
      reference(EXPLICIT).ref.shape(),
    );
    expect(treapProblems(treeAt(document))).toEqual([]);
  });

  it('searches found and missing keys, settling a found node', () => {
    const found = runOk('treap.search', { from: EXPLICIT, key: 7 });
    expect(found.results).toEqual([true]);
    const finalTree = treeAt(found.document);
    expect(finalTree.marks.settled).toHaveLength(1);
    expect(treapProblems(finalTree)).toEqual([]);

    const missing = runOk('treap.search', { from: EXPLICIT, key: 9 });
    expect(missing.results).toEqual([false]);
    expect(names(missing.document).at(-1)).toBe('missing');

    const empty = runOk('treap.search', { from: [], key: 1 });
    expect(empty.results).toEqual([false]);
    expect(names(empty.document)).toEqual(['missing']);
  });

  it('inserts with explicit priority, rotating both left and right up to root', () => {
    const run = runOk('treap.insert', {
      from: EXPLICIT,
      key: 6,
      priority: 5,
    });
    const { ref } = reference(EXPLICIT, [
      { op: 'insert', key: 6, priority: 5 },
    ]);
    expect(drawnTreapShape(treeAt(run.document))).toEqual(ref.shape());
    expect(treapProblems(treeAt(run.document))).toEqual([]);
    expect(names(run.document)).toContain('rotate-right');
    expect(names(run.document)).toContain('rotate-left');

    // Empty tree insertion is a single step.
    const rootOnly = runOk('treap.insert', { from: [], key: 42, priority: 10 });
    expect(rootOnly.document.steps).toHaveLength(1);
    expect(rootOnly.after).toEqual([[42, 10]]);
  });

  it('skips duplicate keys on insert without changing the tree', () => {
    const run = runOk('treap.insert', {
      from: EXPLICIT,
      key: 7,
      priority: 1,
    });
    expect(names(run.document).at(-1)).toBe('present');
    expect(drawnTreapShape(treeAt(run.document))).toEqual(
      reference(EXPLICIT).ref.shape(),
    );
  });

  it.each([
    ['root with two children', 10],
    ['internal node with two children', 5],
    ['node with two children (right smaller priority)', 15],
    ['leaf', 3],
    ['missing key', 99],
  ])('deletes %s', (_, key) => {
    const run = runOk('treap.delete', { from: EXPLICIT, key });
    const { ref, results } = reference(EXPLICIT, [{ op: 'delete', key }]);
    expect(run.results).toEqual(results);
    expect(drawnTreapShape(treeAt(run.document))).toEqual(ref.shape());
    expect(treapProblems(treeAt(run.document))).toEqual([]);
  });

  it('handles deleting from an empty tree and a single-node tree', () => {
    const empty = runOk('treap.delete', { from: [], key: 5 });
    expect(empty.results).toEqual([false]);
    expect(empty.after).toEqual([]);

    const single = runOk('treap.delete', { from: [[5, 10]], key: 5 });
    expect(single.results).toEqual([true]);
    expect(single.after).toEqual([]);
    expect(treeAt(single.document).data.nodes).toEqual([]);
  });

  it('preserves priorities through `after` so chained runs match composed runs', () => {
    const ops: TreapCall[] = [
      { op: 'insert', key: 6, priority: 5 },
      { op: 'insert', key: 13 },
      { op: 'delete', key: 10 },
      { op: 'search', key: 13 },
    ];
    const whole = runOk('treap', { from: EXPLICIT, ops });
    let after: unknown = EXPLICIT;
    for (const call of ops) {
      const step = runOk('treap', { from: after, ops: [call] });
      expect(drawnTreapShape(treeAt(step.document, 0), false)).toEqual(
        reference(after as TreapFrom).ref.shapeKeysOnly(),
      );
      after = step.after;
    }
    expect(whole.after).toEqual(after);
    // Final frame matches declare(start(after)).
    const probe = runOk('treap.search', { from: whole.after, key: 999 });
    expect(drawnTreapShape(treeAt(probe.document, 0), false)).toEqual(
      drawnTreapShape(treeAt(whole.document), false),
    );
    // Determinism.
    expect(runOk('treap', { from: EXPLICIT, ops })).toEqual(whole);
  });

  it('enforces MAX_SIZE and rejects invalid inputs', () => {
    const full = Array.from({ length: 32 }, (_, k) => k);
    expect(runError('treap.insert', { from: full, key: 99 })).toMatchObject({
      code: 'INVALID_ARGUMENT',
      message: 'The tree is full: it holds at most 32 keys',
    });
    // Existing key is allowed even when full (no-op).
    expect(runOk('treap.insert', { from: full, key: 0 }).after).toHaveLength(
      32,
    );

    const nine = Array.from({ length: 9 }, () => ({ op: 'search', key: 1 }));
    expect(runError('treap', { from: [], ops: [] })).toMatchObject({
      code: 'INVALID_SHAPE',
      path: '$.input.ops',
    });
    expect(runError('treap', { from: [], ops: nine })).toMatchObject({
      code: 'INVALID_SHAPE',
      path: '$.input.ops',
    });
    expect(
      runError('treap.insert', { from: [], key: Number.NaN }),
    ).toMatchObject({
      code: 'INVALID_SHAPE',
      path: '$.input.key',
    });
    expect(
      runError('treap.insert', { from: [], key: 1, priority: Infinity }),
    ).toMatchObject({
      code: 'INVALID_SHAPE',
      path: '$.input.priority',
    });
  });

  it('matches the independent reference on random operations, composed and chained', () => {
    const key = fc.integer({ min: -20, max: 20 });
    const priority = fc.integer({ min: 1, max: 50 });
    const call: fc.Arbitrary<TreapCall> = fc.oneof(
      key.map((k): TreapCall => ({ op: 'search', key: k })),
      fc.record({
        op: fc.constant('insert' as const),
        key,
        priority,
      }),
      key.map((k): TreapCall => ({ op: 'insert', key: k })),
      key.map((k): TreapCall => ({ op: 'delete', key: k })),
    );
    fc.assert(
      fc.property(
        fc.oneof(
          fc.uniqueArray(key, { maxLength: 16 }),
          fc.uniqueArray(fc.tuple(key, priority), {
            maxLength: 16,
            selector: ([k]) => k,
          }),
        ),
        fc.array(call, { minLength: 2, maxLength: 6 }),
        (from, ops) => {
          const whole = runOk('treap', { from, ops });
          const { ref, results } = reference(from, ops);
          expect(whole.results).toEqual(results);
          expect(drawnTreapShape(treeAt(whole.document))).toEqual(ref.shape());
          expect(treapProblems(treeAt(whole.document))).toEqual([]);

          // Chaining through `after` agrees with the composed run.
          let cur: unknown = from;
          for (const op of ops)
            cur = runOk('treap', { from: cur, ops: [op] }).after;
          expect(cur).toEqual(whole.after);
        },
      ),
      fuzz,
    );
  });
});
