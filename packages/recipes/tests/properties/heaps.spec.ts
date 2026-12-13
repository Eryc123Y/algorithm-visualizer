/**
 * Property tests of the heap recipes (recipe-properties.ts): binomial heaps
 * and pairing heaps. Random inputs from each recipe's domain must produce a
 * document that loads, matches an independent reference implementation,
 * satisfies every heap structural invariant, lays out inside a fixed-size
 * scene in every frame, renders to clean SVG, and runs identically in Chinese.
 *
 * Run bigger with e.g. `FUZZ_RUNS=2000 npx vitest run --project recipes
 * tests/properties/heaps.spec.ts`.
 */
import fc from 'fast-check';
import { expect } from 'vitest';

import {
  binomialProblems,
  drawnBinomialHeap,
  RefBinomialHeap,
} from '../binomial-heap-reference.ts';
import { runOk, stateOf } from '../helpers.ts';
import {
  drawnPairingHeap,
  pairingProblems,
  RefPairingHeap,
} from '../pairing-heap-reference.ts';
import { recipe } from '../recipe-properties.ts';

type HeapOp =
  | { readonly op: 'insert'; readonly key: number }
  | { readonly op: 'extract-min' }
  | { readonly op: 'decrease-key'; readonly key: number; readonly to: number }
  | { readonly op: 'delete'; readonly key: number }
  | { readonly op: 'union'; readonly with: string };

const smallKey = fc.integer({ min: -10, max: 40 });

const binomialRuns = fc
  .tuple(
    fc.array(smallKey, { maxLength: 14 }),
    fc.array(
      fc.oneof(
        fc.record({ op: fc.constant('insert' as const), key: smallKey }),
        fc.record({ op: fc.constant('extract-min' as const) }),
        fc.record({
          op: fc.constant('decrease-key' as const),
          pick: fc.nat(31),
          by: fc.integer({ min: 1, max: 15 }),
        }),
        fc.record({ op: fc.constant('delete' as const), pick: fc.nat(31) }),
        fc.record({
          op: fc.constant('union' as const),
          keys: fc.array(smallKey, { maxLength: 5 }),
        }),
      ),
      { minLength: 1, maxLength: 8 },
    ),
  )
  .map(([initKeys, raw]) => {
    const ref = RefBinomialHeap.fromKeys(initKeys);
    const from = ref.print();
    const ops: HeapOp[] = [];
    for (const c of raw) {
      const held = ref.keys();
      if (c.op === 'insert') {
        if (held.length >= 32) continue;
        ref.insert(c.key);
        ops.push({ op: 'insert', key: c.key });
      } else if (c.op === 'union') {
        if (held.length + c.keys.length > 32) continue;
        const other = RefBinomialHeap.fromKeys(c.keys);
        ops.push({ op: 'union', with: other.print() });
        ref.union(other);
      } else if (c.op === 'extract-min') {
        if (held.length === 0) continue;
        ref.extractMin();
        ops.push({ op: 'extract-min' });
      } else if (c.op === 'delete') {
        if (held.length === 0) continue;
        const k = held[c.pick % held.length]!;
        ref.delete(k);
        ops.push({ op: 'delete', key: k });
      } else {
        if (held.length === 0) continue;
        const k = held[c.pick % held.length]!;
        const to = k - c.by;
        ref.decreaseKey(k, to);
        ops.push({ op: 'decrease-key', key: k, to });
      }
    }
    if (ops.length === 0) {
      ref.insert(50);
      ops.push({ op: 'insert', key: 50 });
    }
    return { from, ops, expectedPrint: ref.print() };
  });

recipe(
  'binomial-heap',
  binomialRuns,
  ({ from, ops }, locale) =>
    runOk('binomial-heap', { from, ops }, locale).document,
  (trace, { expectedPrint }) => {
    const tree = stateOf(trace, 'H', 'tree');
    expect(drawnBinomialHeap(tree)).toBe(expectedPrint);
    expect(binomialProblems(tree)).toEqual([]);
    for (const { start } of (trace.visualization.sections ?? []).slice(1))
      expect(binomialProblems(stateOf(trace, 'H', 'tree', start))).toEqual([]);
  },
);

const pairingRuns = fc
  .tuple(
    fc.array(smallKey, { maxLength: 14 }),
    fc.array(
      fc.oneof(
        fc.record({ op: fc.constant('insert' as const), key: smallKey }),
        fc.record({ op: fc.constant('extract-min' as const) }),
        fc.record({
          op: fc.constant('decrease-key' as const),
          pick: fc.nat(31),
          by: fc.integer({ min: 1, max: 15 }),
        }),
        fc.record({
          op: fc.constant('union' as const),
          keys: fc.array(smallKey, { maxLength: 5 }),
        }),
      ),
      { minLength: 1, maxLength: 8 },
    ),
  )
  .map(([initKeys, raw]) => {
    const ref = RefPairingHeap.fromKeys(initKeys);
    const from = ref.print();
    const ops: Exclude<HeapOp, { readonly op: 'delete' }>[] = [];
    for (const c of raw) {
      const held = ref.keys();
      if (c.op === 'insert') {
        if (held.length >= 32) continue;
        ref.insert(c.key);
        ops.push({ op: 'insert', key: c.key });
      } else if (c.op === 'union') {
        if (held.length + c.keys.length > 32) continue;
        const other = RefPairingHeap.fromKeys(c.keys);
        ops.push({ op: 'union', with: other.print() });
        ref.union(other);
      } else if (c.op === 'extract-min') {
        if (held.length === 0) continue;
        ref.extractMin();
        ops.push({ op: 'extract-min' });
      } else {
        if (held.length === 0) continue;
        const k = held[c.pick % held.length]!;
        const to = k - c.by;
        ref.decreaseKey(k, to);
        ops.push({ op: 'decrease-key', key: k, to });
      }
    }
    if (ops.length === 0) {
      ref.insert(50);
      ops.push({ op: 'insert', key: 50 });
    }
    return { from, ops, expectedPrint: ref.print() };
  });

recipe(
  'pairing-heap',
  pairingRuns,
  ({ from, ops }, locale) =>
    runOk('pairing-heap', { from, ops }, locale).document,
  (trace, { expectedPrint }) => {
    const tree = stateOf(trace, 'H', 'tree');
    expect(drawnPairingHeap(tree)).toBe(expectedPrint);
    expect(pairingProblems(tree)).toEqual([]);
    for (const { start } of (trace.visualization.sections ?? []).slice(1))
      expect(pairingProblems(stateOf(trace, 'H', 'tree', start))).toEqual([]);
  },
);
