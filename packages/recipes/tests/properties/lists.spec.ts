/**
 * Property tests of the recipes (recipe-properties.ts): Lists, stacks and queues.
 * Random inputs from each recipe's domain must give a document that loads,
 * ends with the right answer (checked against independent reference
 * implementations), lays out inside a fixed-size scene in every frame,
 * renders to clean SVG and runs the same in Chinese.
 *
 * Run bigger with e.g. `FUZZ_RUNS=2000 npx vitest run --project recipes
 * tests/properties/lists.spec.ts`.
 */
import fc from 'fast-check';
import { expect } from 'vitest';

import {
  LRU_MAX_CAPACITY,
  SKIP_LIST_MAX_LEVEL,
  skipListDefaultHeight,
  type LruCacheFrom,
  type SkipListFrom,
} from '../../src/index.ts';
import { runOk, stateOf } from '../helpers.ts';
import { lruCacheProblems, RefLruCache } from '../lru-cache-reference.ts';
import { recipe } from '../recipe-properties.ts';
import { RefSkipList, skipListStateProblems } from '../skip-list-reference.ts';
import { numberArrays, strings, isBalanced } from './shared.ts';

// ---------------------------------------------------------------------------
// Linear structures

recipe(
  'reverse-linked-list',
  numberArrays(12).filter((a) => a.length > 0),
  (values, locale) => runOk('reverse-linked-list', { values }, locale).document,
  (trace, values) => {
    const list = stateOf(trace, 'list', 'linkedList');
    const byId = new Map(list.data.map((n) => [n.id, n]));
    const walked: unknown[] = [];
    let at: string | null = list.marks.pointers['head'] ?? null;
    while (at !== null && walked.length <= values.length) {
      const node = byId.get(at)!;
      walked.push(node.value);
      at = node.next;
    }
    expect(walked).toEqual([...values].reverse());
  },
);

recipe(
  'move-to-front',
  fc
    .tuple(
      fc.uniqueArray(fc.integer({ min: 0, max: 30 }), {
        minLength: 1,
        maxLength: 12,
      }),
      fc.array(fc.nat(), { minLength: 1, maxLength: 32 }),
    )
    .map(([list, picks]) => ({
      list,
      requests: picks.map((p) => list[p % list.length]!),
    })),
  (input, locale) => runOk('move-to-front', input, locale).document,
  (trace, { list, requests }) => {
    // Each request ends at the front, so the last requests, most recent
    // first, lead the list, and the keys never requested keep their order.
    const recent = [...new Set([...requests].reverse())];
    const rest = list.filter((k) => !recent.includes(k));
    const drawn = stateOf(trace, 'L', 'linkedList').data.map((n) => n.value);
    expect(drawn).toEqual([...recent, ...rest]);
  },
);

recipe(
  'balanced-brackets',
  strings('()[]{}a ', 32).filter((t) => t.length >= 1 && t.length <= 32),
  (text, locale) => runOk('balanced-brackets', { text }, locale).document,
  (trace, text) => {
    const last = trace.visualization.steps.at(-1)?.meta?.narration ?? '';
    const balanced = isBalanced(text);
    expect(last.endsWith(': balanced.')).toBe(balanced);
    if (balanced) expect(stateOf(trace, 'stack', 'stack').data).toEqual([]);
  },
);

const lruKey = fc.integer({ min: -10, max: 20 });
const lruVal = fc.integer({ min: -50, max: 50 });

recipe(
  'lru-cache',
  fc.integer({ min: 1, max: LRU_MAX_CAPACITY }).chain((capacity) =>
    fc.record({
      capacity: fc.constant(capacity),
      entries: fc
        .uniqueArray(lruKey, {
          minLength: 0,
          maxLength: Math.min(capacity, 12),
        })
        .chain((keys) =>
          fc
            .array(lruVal, { minLength: keys.length, maxLength: keys.length })
            .map((vals) => keys.map((key, i) => ({ key, value: vals[i]! }))),
        ),
      ops: fc.array(
        fc.oneof(
          fc.record({ op: fc.constant('get' as const), key: lruKey }),
          fc.record({
            op: fc.constant('put' as const),
            key: lruKey,
            value: lruVal,
          }),
        ),
        { minLength: 1, maxLength: 8 },
      ),
    }),
  ),
  ({ capacity, entries, ops }, locale) => {
    const from: LruCacheFrom = { capacity, entries };
    return runOk('lru-cache', { from, ops }, locale).document;
  },
  (trace, { capacity, entries, ops }) => {
    const ref = new RefLruCache(capacity, entries);
    for (const op of ops) {
      if (op.op === 'get') ref.get(op.key);
      else ref.put(op.key, op.value);
    }
    expect(
      lruCacheProblems(
        stateOf(trace, 'cache', 'linkedList'),
        stateOf(trace, 'map', 'table'),
        ref.entries(),
        capacity,
      ),
    ).toEqual([]);
  },
);

const skipKey = fc.integer({ min: -30, max: 30 });

recipe(
  'skip-list',
  fc.integer({ min: 1, max: SKIP_LIST_MAX_LEVEL }).chain((maxLevel) =>
    fc.record({
      maxLevel: fc.constant(maxLevel),
      towers: fc
        .uniqueArray(skipKey, { minLength: 0, maxLength: 10 })
        .chain((keys) =>
          fc
            .array(fc.integer({ min: 1, max: maxLevel }), {
              minLength: keys.length,
              maxLength: keys.length,
            })
            .map((heights) =>
              keys.map((k, i): [number, number] => [k, heights[i]!]),
            ),
        ),
      ops: fc.array(
        fc.oneof(
          fc.record({ op: fc.constant('search' as const), key: skipKey }),
          fc.record({
            op: fc.constant('insert' as const),
            key: skipKey,
            height: fc.option(fc.integer({ min: 1, max: maxLevel }), {
              nil: undefined,
            }),
          }),
          fc.record({ op: fc.constant('delete' as const), key: skipKey }),
        ),
        { minLength: 1, maxLength: 8 },
      ),
    }),
  ),
  ({ maxLevel, towers, ops }, locale) => {
    const from: SkipListFrom = { maxLevel, towers };
    const cleanOps = ops.map((o) =>
      o.op === 'insert' && o.height === undefined
        ? { op: 'insert' as const, key: o.key }
        : o,
    );
    return runOk('skip-list', { from, ops: cleanOps }, locale).document;
  },
  (trace, { maxLevel, towers, ops }) => {
    const ref = new RefSkipList(maxLevel, towers);
    const from: SkipListFrom = { maxLevel, towers };
    const cleanOps = ops.map((o) =>
      o.op === 'insert' && o.height === undefined
        ? { op: 'insert' as const, key: o.key }
        : o,
    );

    // Chained single-op equivalence + reference equivalence + determinism.
    const seq1 = runOk('skip-list', { from, ops: cleanOps });
    const seq2 = runOk('skip-list', { from, ops: cleanOps });
    expect(seq2.document).toEqual(seq1.document);

    let chainedFrom: unknown = from;
    const expectedResults: unknown[] = [];
    for (const o of cleanOps) {
      const before = ref.towers();
      if (o.op === 'search') {
        const res = ref.search(o.key);
        expectedResults.push(res);
        const step = runOk('skip-list.search', {
          from: chainedFrom,
          key: o.key,
        });
        expect(step.results).toEqual([res]);
        chainedFrom = step.after;
      } else if (o.op === 'insert') {
        const h =
          'height' in o && o.height !== undefined
            ? o.height
            : skipListDefaultHeight(o.key, maxLevel);
        const inserted = ref.insert(o.key, h);
        expectedResults.push(null);
        const step = runOk('skip-list.insert', {
          from: chainedFrom,
          key: o.key,
          ...('height' in o && o.height !== undefined
            ? { height: o.height }
            : {}),
        });
        if (!inserted) expect(ref.towers()).toEqual(before);
        chainedFrom = step.after;
      } else {
        const deleted = ref.delete(o.key);
        expectedResults.push(null);
        const step = runOk('skip-list.delete', {
          from: chainedFrom,
          key: o.key,
        });
        if (!deleted) expect(ref.towers()).toEqual(before);
        chainedFrom = step.after;
      }
    }

    expect(seq1.results).toEqual(expectedResults);
    expect(seq1.after).toEqual(chainedFrom);
    expect(seq1.after).toEqual({ maxLevel, towers: ref.towers() });
    expect(
      skipListStateProblems(stateOf(trace, 'S', 'skipList'), ref.towers()),
    ).toEqual([]);
  },
);
