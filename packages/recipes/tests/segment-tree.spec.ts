/**
 * Tests for the `segment-tree` structure module against an independent naive
 * reference implementation: ADR 0018 invariants, edge cases (n = 1, powers of
 * two vs non-powers of two, negative numbers and zeros, boundary MAX_SIZE),
 * Proxy zero-read oversized-array rejection, Draft 2020-12 JSON Schema checks,
 * per-frame dangling-mark checks, isolated verbatim Python listing execution,
 * and fast-check random operation sequences.
 */
import { spawnSync } from 'node:child_process';

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import type { Trace } from '@algomotion/core';

import { findAlgorithm, MAX_SIZE } from '../src/index.ts';
import {
  SEG_QUERY,
  SEG_UPDATE,
} from '../src/structures/segment-tree/listings.ts';
import {
  MAX_TEXT,
  parseBoundedNumbers,
} from '../src/structures/segment-tree/notation.ts';
import {
  checkOperations,
  fuzz,
  replay,
  runError,
  runOk,
  stateOf,
} from './helpers.ts';
import {
  drawnSegmentTree,
  RefSegmentTree,
  segmentTreeProblems,
} from './segment-tree-reference.ts';

function checkNoDanglingMarks(trace: Trace): void {
  for (let f = 0; f <= trace.length; f++) {
    const tree = stateOf(trace, 'tree', 'tree', f);
    const live = new Set(tree.data.nodes.map((n) => n.id));
    for (const id of Object.keys(tree.marks.notes))
      expect(live.has(id), `frame ${f} dangling note ${id}`).toBe(true);
    for (const id of Object.keys(tree.marks.namedNotes))
      expect(live.has(id), `frame ${f} dangling namedNote ${id}`).toBe(true);
    for (const [name, target] of Object.entries(tree.marks.pointers)) {
      const refId = typeof target === 'string' ? target : target.parent;
      expect(live.has(refId), `frame ${f} dangling pointer ${name}`).toBe(true);
    }
    for (const id of tree.marks.settled)
      expect(live.has(id), `frame ${f} dangling settled ${id}`).toBe(true);
    expect(tree.marks.settled, `frame ${f} unexpected settled`).toEqual([]);
    for (const id of Object.keys(tree.marks.groups))
      expect(live.has(id), `frame ${f} dangling group ${id}`).toBe(true);
    for (const id of tree.marks.highlight)
      expect(live.has(id), `frame ${f} dangling highlight ${id}`).toBe(true);
    for (const id of Object.keys(tree.marks.edgeMarks)) {
      expect(live.has(id), `frame ${f} dangling edgeMark ${id}`).toBe(true);
      expect(tree.data.roots.includes(id), `frame ${f} root edgeMark`).toBe(
        false,
      );
    }

    const arr = stateOf(trace, 'A', 'array', f);
    const n = arr.data.length;
    for (const idx of arr.marks.highlight)
      expect(idx >= 0 && idx < n, `frame ${f} A highlight ${idx}`).toBe(true);
    for (const [name, idx] of Object.entries(arr.marks.pointers))
      expect(idx >= 0 && idx <= n, `frame ${f} A pointer ${name}`).toBe(true);
  }
  // Final frame leaves zero dangling pointers.
  expect(stateOf(trace, 'tree', 'tree').marks.pointers).toEqual({});
  expect(stateOf(trace, 'A', 'array').marks.pointers).toEqual({});
}

describe('segment-tree', () => {
  it('handles n = 1, power-of-two, non-power-of-two, negatives, zeros, full and singleton queries', () => {
    // n = 1
    const q1 = runOk('segment-tree.query', { from: [7], l: 0, r: 0 });
    expect(q1.results).toEqual([7]);
    expect(q1.after).toEqual([7]);
    const t1 = replay(q1.document);
    expect(segmentTreeProblems(stateOf(t1, 'tree', 'tree'), [7])).toEqual([]);
    checkNoDanglingMarks(t1);

    const u1 = runOk('segment-tree.update', { from: [7], index: 0, value: -3 });
    expect(u1.after).toEqual([-3]);
    const tu1 = replay(u1.document);
    expect(segmentTreeProblems(stateOf(tu1, 'tree', 'tree'), [-3])).toEqual([]);
    expect(stateOf(tu1, 'A', 'array').data.map((e) => e.value)).toEqual([-3]);
    checkNoDanglingMarks(tu1);

    // Power-of-two (n = 8) with negatives and zeros, full-range query [0, 7]
    const arr8 = [3, -2, 0, 5, -4, 8, 0, -1];
    const full = runOk('segment-tree.query', { from: arr8, l: 0, r: 7 });
    expect(full.results).toEqual([9]);
    checkNoDanglingMarks(replay(full.document));

    // Non-power-of-two (n = 5), single-element query [i, i]
    const arr5 = [-5, 0, 12, -7, 4];
    for (let i = 0; i < arr5.length; i++) {
      const single = runOk('segment-tree.query', { from: arr5, l: i, r: i });
      expect(single.results).toEqual([arr5[i]]);
      checkNoDanglingMarks(replay(single.document));
    }

    // String list notation agrees with array input
    const fromStr = runOk('segment-tree.query', {
      from: '2 5 1 4 9 3',
      l: 1,
      r: 4,
    });
    const fromArr = runOk('segment-tree.query', {
      from: [2, 5, 1, 4, 9, 3],
      l: 1,
      r: 4,
    });
    expect(fromStr).toEqual(fromArr);

    // Operation-list notation agrees with structured ops array
    const opsText = runOk('segment-tree', {
      from: '2 5 1 4 9 3',
      ops: 'query 1 4, update 2 10, query 1 4',
    });
    const opsJson = runOk('segment-tree', {
      from: [2, 5, 1, 4, 9, 3],
      ops: [
        { op: 'query', l: 1, r: 4 },
        { op: 'update', index: 2, value: 10 },
        { op: 'query', l: 1, r: 4 },
      ],
    });
    expect(opsText).toEqual(opsJson);
  });

  it('satisfies ADR 0018 frame-0, final-frame, and chained-vs-composed invariants', () => {
    const initial = [2, 5, 1, 4, 9, 3];
    const ops = [
      { op: 'query', l: 1, r: 4 },
      { op: 'update', index: 2, value: 10 },
      { op: 'query', l: 0, r: 5 },
      { op: 'update', index: 5, value: -6 },
      { op: 'query', l: 2, r: 5 },
    ];
    const initTrace = replay(
      runOk('segment-tree.query', { from: initial, l: 0, r: 0 }).document,
    );
    const startView = drawnSegmentTree(stateOf(initTrace, 'tree', 'tree', 0));
    checkOperations(
      'segment-tree',
      initial,
      ops,
      (tr, f) => drawnSegmentTree(stateOf(tr, 'tree', 'tree', f)),
      startView,
    );

    const whole = runOk('segment-tree', { from: initial, ops });
    expect(whole.results).toEqual([19, null, 33, null, 17]);
    expect(whole.after).toEqual([2, 5, 10, 4, 9, -6]);
    const trace = replay(whole.document);
    expect(
      segmentTreeProblems(stateOf(trace, 'tree', 'tree'), [2, 5, 10, 4, 9, -6]),
    ).toEqual([]);
    expect(stateOf(trace, 'A', 'array').data.map((e) => e.value)).toEqual([
      2, 5, 10, 4, 9, -6,
    ]);
    checkNoDanglingMarks(trace);
  });

  it('enforces MAX_SIZE boundary, rejects oversized Proxy arrays in O(1), and validates bounds cleanly', () => {
    // MAX_SIZE (32) succeeds
    const maxArr = Array.from({ length: MAX_SIZE }, (_, i) => i + 1);
    const okMax = runOk('segment-tree.query', {
      from: maxArr,
      l: 0,
      r: MAX_SIZE - 1,
    });
    expect(okMax.results).toEqual([(MAX_SIZE * (MAX_SIZE + 1)) / 2]);

    // MAX_SIZE + 1 fails cleanly
    const overArr = Array.from({ length: MAX_SIZE + 1 }, (_, i) => i);
    expect(
      runError('segment-tree.query', { from: overArr, l: 0, r: 0 }).message,
    ).toMatch(/at most 32/);

    // Empty array fails cleanly
    expect(
      runError('segment-tree.query', { from: [], l: 0, r: 0 }).message,
    ).toMatch(/at least 1/);

    // Proxy zero-out-of-bounds-read test
    const makeProxy = (arr: unknown[]) => {
      let reads = 0;
      const proxy = new Proxy(arr, {
        get(target, prop, receiver) {
          if (typeof prop === 'string' && /^\d+$/.test(prop)) reads++;
          return Reflect.get(target, prop, receiver);
        },
      });
      return { proxy, reads: () => reads };
    };
    const pFrom = makeProxy(Array<number>(5000).fill(1));
    expect(
      runError('segment-tree.query', { from: pFrom.proxy, l: 0, r: 0 }).message,
    ).toMatch(/at most 32/);
    expect(pFrom.reads()).toBe(0);

    const pSeq = makeProxy(Array<number>(5000).fill(1));
    expect(
      runError('segment-tree', {
        from: pSeq.proxy,
        ops: [{ op: 'query', l: 0, r: 0 }],
      }).message,
    ).toMatch(/at most 32/);
    expect(pSeq.reads()).toBe(0);

    // String notation bounds: element count stops before trailing invalid token
    const overWithOops = `${'1 '.repeat(33)}oops`;
    expect(() => parseBoundedNumbers(overWithOops, 'A segment tree')).toThrow(
      /at most 32/,
    );
    expect(
      runError('segment-tree.query', { from: overWithOops, l: 0, r: 0 })
        .message,
    ).toMatch(/at most 32/);

    // String notation raw length MAX_TEXT = 4096
    const valid32 = Array.from({ length: 32 }, (_, i) => String(i)).join(' ');
    const padded = `${' '.repeat(4097 - valid32.length)}${valid32}`;
    expect(padded.length).toBe(4097);
    const paddedErr = runError('segment-tree.query', {
      from: padded,
      l: 0,
      r: 0,
    }).message;
    expect(paddedErr).toMatch(/at most 4096 characters/);
    expect(paddedErr).not.toMatch(/32 values/);

    // Index and range validation
    expect(
      runError('segment-tree.query', { from: [1, 2, 3], l: -1, r: 2 }).code,
    ).toBe('INVALID_SHAPE');
    expect(
      runError('segment-tree.query', { from: [1, 2, 3], l: 0, r: 3 }).code,
    ).toBe('INVALID_ARGUMENT');
    expect(
      runError('segment-tree.query', { from: [1, 2, 3], l: 2, r: 1 }).code,
    ).toBe('INVALID_ARGUMENT');
    expect(
      runError('segment-tree.query', { from: [1, 2, 3], l: 0.5, r: 2 }).code,
    ).toBe('INVALID_SHAPE');
    expect(
      runError('segment-tree.query', { from: [1, 2, 3], l: Number.NaN, r: 2 })
        .code,
    ).toBe('INVALID_SHAPE');
    expect(
      runError('segment-tree.update', {
        from: [1, 2, 3],
        index: 3,
        value: 5,
      }).code,
    ).toBe('INVALID_ARGUMENT');
    expect(
      runError('segment-tree.update', {
        from: [1, 2, 3],
        index: 0,
        value: Number.POSITIVE_INFINITY,
      }).code,
    ).toBe('INVALID_SHAPE');
  });

  it('exports full Draft 2020-12 JSON Schema with structured items and zero dangling refs', () => {
    const resolveRef = (
      root: Record<string, unknown>,
      ref: string,
    ): Record<string, unknown> => {
      expect(ref.startsWith('#/')).toBe(true);
      let cur: unknown = root;
      for (const seg of ref.slice(2).split('/')) {
        expect(cur && typeof cur === 'object' && seg in cur, ref).toBe(true);
        cur = (cur as Record<string, unknown>)[seg];
      }
      return cur as Record<string, unknown>;
    };
    const assertAllRefsResolve = (root: Record<string, unknown>) => {
      const seen = new Set<unknown>();
      const walk = (node: unknown) => {
        if (!node || typeof node !== 'object' || seen.has(node)) return;
        seen.add(node);
        if (Array.isArray(node)) {
          for (const item of node) walk(item);
          return;
        }
        const rec = node as Record<string, unknown>;
        if (typeof rec['$ref'] === 'string') resolveRef(root, rec['$ref']);
        for (const v of Object.values(rec)) walk(v);
      };
      walk(root);
    };

    for (const id of [
      'segment-tree.query',
      'segment-tree.update',
      'segment-tree',
    ]) {
      const alg = findAlgorithm(id)!;
      for (const opts of [
        { target: 'draft-2020-12' as const, io: 'input' as const },
        { io: 'input' as const },
      ]) {
        const schema = z.toJSONSchema(alg.input, opts) as Record<
          string,
          unknown
        >;
        assertAllRefsResolve(schema);
        const props = schema['properties'] as Record<
          string,
          Record<string, unknown>
        >;
        const fromBranches = props['from']!['anyOf'] as Record<
          string,
          unknown
        >[];
        const str = fromBranches.find((b) => b['type'] === 'string')!;
        expect(str).toBeDefined();
        expect(str['maxLength']).toBe(MAX_TEXT);
        const arr = fromBranches.find((b) => b['type'] === 'array')!;
        expect(arr).toBeDefined();
        expect(arr['minItems']).toBe(1);
        expect(arr['maxItems']).toBe(MAX_SIZE);
        expect(arr['items']).toEqual({
          type: 'integer',
          minimum: Number.MIN_SAFE_INTEGER,
          maximum: Number.MAX_SAFE_INTEGER,
        });
        if (id === 'segment-tree.update') {
          expect(props['value']!['type']).toBe('integer');
          expect(props['value']!['minimum']).toBe(Number.MIN_SAFE_INTEGER);
          expect(props['value']!['maximum']).toBe(Number.MAX_SAFE_INTEGER);
        }
      }
    }
  });

  it('clears covered-node marks and leaves zero settled marks across chained operations', () => {
    // Chained query 0 0, query 1 1 on [1, 2]
    const chainedQueries = runOk('segment-tree', {
      from: [1, 2],
      ops: 'query 0 0, query 1 1',
    });
    expect(chainedQueries.results).toEqual([1, 2]);
    const qTrace = replay(chainedQueries.document);
    checkNoDanglingMarks(qTrace);

    let sawN2Grouped = false;
    for (let f = 0; f <= qTrace.length; f++) {
      const tree = stateOf(qTrace, 'tree', 'tree', f);
      expect(tree.marks.settled).toEqual([]);
      if (tree.marks.groups['n2'] === 0) sawN2Grouped = true;
    }
    expect(sawN2Grouped).toBe(true);

    const finalQ = stateOf(qTrace, 'tree', 'tree');
    expect(finalQ.marks.settled).toEqual([]);
    expect(finalQ.marks.edgeMarks).toEqual({
      n2: 'rejected',
      n3: 'selected',
    });
    expect(finalQ.marks.groups).toEqual({ n3: 0 });
    expect(finalQ.marks.groups['n2']).toBeUndefined();

    // Query followed by update clears all covered-node marks
    const queryThenUpdate = runOk('segment-tree', {
      from: [1, 2],
      ops: 'query 0 0, update 1 5',
    });
    expect(queryThenUpdate.results).toEqual([1, null]);
    expect(queryThenUpdate.after).toEqual([1, 5]);
    const quTrace = replay(queryThenUpdate.document);
    checkNoDanglingMarks(quTrace);
    const finalQU = stateOf(quTrace, 'tree', 'tree');
    expect(finalQU.marks.settled).toEqual([]);
    expect(finalQU.marks.groups).toEqual({});
  });

  it('enforces exact safe-integer contract and overflow protection', () => {
    const M = Number.MAX_SAFE_INTEGER;

    // Sum overflow during build: [M, 2, -M] must not silently drift to 1
    const buildOverflow = runError('segment-tree.query', {
      from: [M, 2, -M],
      l: 0,
      r: 2,
    });
    expect(buildOverflow.code).toBe('INVALID_ARGUMENT');
    expect(buildOverflow.message).toMatch(/safe integer/i);

    // Sum overflow during query combine (build sums stay 0, query [1, 2] adds M + M)
    const queryOverflow = runError('segment-tree.query', {
      from: [-M, M, M, -M],
      l: 1,
      r: 2,
    });
    expect(queryOverflow.code).toBe('INVALID_ARGUMENT');
    expect(queryOverflow.message).toMatch(/safe integer/i);

    // Sum overflow during point update
    const updateOverflow = runError('segment-tree.update', {
      from: [M, 0],
      index: 1,
      value: 1,
    });
    expect(updateOverflow.code).toBe('INVALID_ARGUMENT');
    expect(updateOverflow.message).toMatch(/safe integer/i);

    // Number.MAX_VALUE rejected cleanly at schema validation (never Infinity / INVALID_ACTION)
    expect(
      runError('segment-tree.query', {
        from: [Number.MAX_VALUE, Number.MAX_VALUE],
        l: 0,
        r: 1,
      }).code,
    ).toBe('INVALID_SHAPE');
    expect(
      runError('segment-tree.update', {
        from: [1, 2],
        index: 0,
        value: Number.MAX_VALUE,
      }).code,
    ).toBe('INVALID_SHAPE');

    // Floating-point inputs rejected across array, notation string, and update value
    expect(
      runError('segment-tree.query', { from: [0.1, 0.2], l: 0, r: 1 }).code,
    ).toBe('INVALID_SHAPE');
    expect(
      runError('segment-tree.query', { from: '0.1 0.2', l: 0, r: 1 }).code,
    ).toBe('INVALID_NOTATION');
    expect(
      runError('segment-tree.update', { from: [1, 2], index: 0, value: 0.5 })
        .code,
    ).toBe('INVALID_SHAPE');
    expect(
      runError('segment-tree', {
        from: [1, 2],
        ops: 'update 0 0.5, query 0 1',
      }).code,
    ).toBe('INVALID_NOTATION');
    expect(() =>
      parseBoundedNumbers('9007199254740992 1', 'A segment tree'),
    ).toThrow(/safe integer/i);
    expect(() =>
      parseBoundedNumbers(
        '9007199254740991.0000000000000001',
        'A segment tree',
      ),
    ).toThrow(/integer/i);

    // Valid large safe integers whose sums stay safe succeed and match across after re-run
    const large = [1_000_000_000_000, -1_000_000_000_000, 5];
    const chained = runOk('segment-tree', {
      from: large,
      ops: [
        { op: 'update', index: 0, value: 2_000_000_000_000 },
        { op: 'query', l: 0, r: 2 },
      ],
    });
    expect(chained.results).toEqual([null, 1_000_000_000_005]);
    expect(Number.isSafeInteger(chained.results[1])).toBe(true);
    const rerun = runOk('segment-tree.query', {
      from: chained.after,
      l: 0,
      r: 2,
    });
    expect(rerun.results).toEqual([1_000_000_000_005]);
  });

  it('executes verbatim Python listings in isolation and matches the recipe', () => {
    const queryPy = SEG_QUERY.code.python.code;
    const updatePy = SEG_UPDATE.code.python.code;
    const harness = [
      'import json',
      queryPy,
      updatePy,
      'def build(A):',
      '    tree = [0] * (4 * len(A) + 1)',
      '    def rec(v, lo, hi):',
      '        if lo == hi:',
      '            tree[v] = A[lo]',
      '            return',
      '        mid = (lo + hi) // 2',
      '        rec(2 * v, lo, mid)',
      '        rec(2 * v + 1, mid + 1, hi)',
      '        tree[v] = tree[2 * v] + tree[2 * v + 1]',
      '    rec(1, 0, len(A) - 1)',
      '    return tree',
      'A = [2, 5, 1, 4, 9, 3]',
      'tree = build(A)',
      'q1 = query(tree, 1, 0, len(A) - 1, 1, 4)',
      'update(tree, A, 1, 0, len(A) - 1, 2, 10)',
      'q2 = query(tree, 1, 0, len(A) - 1, 0, 5)',
      'update(tree, A, 1, 0, len(A) - 1, 5, -6)',
      'q3 = query(tree, 1, 0, len(A) - 1, 2, 5)',
      'A1 = [7]',
      't1 = build(A1)',
      's1 = query(t1, 1, 0, 0, 0, 0)',
      'update(t1, A1, 1, 0, 0, 0, -3)',
      's2 = query(t1, 1, 0, 0, 0, 0)',
      'if A1 != [-3] or s1 != 7 or s2 != -3:',
      '    raise RuntimeError("singleton mismatch")',
      'print(json.dumps([q1, q2, q3, A]))',
    ].join('\n');

    const py = spawnSync('python3', ['-I', '-c', harness], {
      encoding: 'utf8',
    });
    if (py.error !== undefined) {
      const code = (py.error as NodeJS.ErrnoException).code;
      if (code === 'ENOENT' && !process.env['CI']) return;
      throw py.error;
    }
    expect(py.status, py.stderr).toBe(0);
    const [q1, q2, q3, finalA] = JSON.parse(py.stdout) as [
      number,
      number,
      number,
      number[],
    ];
    const run = runOk('segment-tree', {
      from: [2, 5, 1, 4, 9, 3],
      ops: [
        { op: 'query', l: 1, r: 4 },
        { op: 'update', index: 2, value: 10 },
        { op: 'query', l: 0, r: 5 },
        { op: 'update', index: 5, value: -6 },
        { op: 'query', l: 2, r: 5 },
      ],
    });
    expect([q1, q2, q3]).toEqual([
      run.results[0],
      run.results[2],
      run.results[4],
    ]);
    expect(finalA).toEqual(run.after);
  });

  it('agrees with the independent reference on random runs, composed and chained', () => {
    const val = fc.integer({ min: -25, max: 25 });
    fc.assert(
      fc.property(
        fc.array(val, { minLength: 1, maxLength: 16 }),
        fc.array(
          fc.oneof(
            fc.record({
              op: fc.constant('query' as const),
              a: fc.nat(15),
              b: fc.nat(15),
            }),
            fc.record({
              op: fc.constant('update' as const),
              i: fc.nat(15),
              value: val,
            }),
          ),
          { minLength: 1, maxLength: 8 },
        ),
        (init, raw) => {
          const n = init.length;
          const ref = new RefSegmentTree(init);
          const ops: Record<string, unknown>[] = [];
          const expected: (number | null)[] = [];
          for (const c of raw) {
            if (c.op === 'query') {
              const i1 = c.a % n;
              const i2 = c.b % n;
              const l = Math.min(i1, i2);
              const r = Math.max(i1, i2);
              ops.push({ op: 'query', l, r });
              expected.push(ref.query(l, r));
            } else {
              const index = c.i % n;
              ops.push({ op: 'update', index, value: c.value });
              ref.update(index, c.value);
              expected.push(null);
            }
          }
          const { document, results, after } = runOk('segment-tree', {
            from: init,
            ops,
          });
          expect(results).toEqual(expected);
          expect(after).toEqual(ref.values);
          const trace = replay(document);
          expect(
            segmentTreeProblems(stateOf(trace, 'tree', 'tree'), ref.values),
          ).toEqual([]);
          expect(stateOf(trace, 'A', 'array').data.map((e) => e.value)).toEqual(
            ref.values,
          );
          checkNoDanglingMarks(trace);
          const startView = drawnSegmentTree(stateOf(trace, 'tree', 'tree', 0));
          checkOperations(
            'segment-tree',
            init,
            ops,
            (tr, f) => drawnSegmentTree(stateOf(tr, 'tree', 'tree', f)),
            startView,
          );
        },
      ),
      fuzz,
    );
  });
});
