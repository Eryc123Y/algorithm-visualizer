/**
 * Tests for the `fenwick-tree` structure module against an independent naive
 * reference implementation: ADR 0018 invariants, edge cases (n = 1, power of
 * two vs non-power of two, negative numbers and zeros, boundary MAX_SIZE),
 * Proxy zero-read oversized-array rejection, Draft 2020-12 JSON Schema checks,
 * per-frame dangling-mark checks across `BIT`, `A`, and `bits`, isolated
 * verbatim Python listing execution, and fast-check random operation runs.
 */
import { spawnSync } from 'node:child_process';

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import type { Trace } from '@algomotion/core';

import { findAlgorithm, MAX_SIZE } from '../src/index.ts';
import {
  FENWICK_PREFIX_SUM,
  FENWICK_RANGE_SUM,
  FENWICK_UPDATE,
} from '../src/structures/fenwick-tree/listings.ts';
import { parseBoundedNumbers } from '../src/structures/segment-tree/notation.ts';
import {
  drawnBit,
  fenwickProblems,
  RefFenwickTree,
} from './fenwick-tree-reference.ts';
import {
  checkOperations,
  fuzz,
  replay,
  runError,
  runOk,
  stateOf,
} from './helpers.ts';

function checkNoDanglingMarks(trace: Trace): void {
  for (let f = 0; f <= trace.length; f++) {
    const bit = stateOf(trace, 'BIT', 'array', f);
    const bitLen = bit.data.length;
    for (const idx of bit.marks.highlight)
      expect(idx >= 0 && idx < bitLen, `frame ${f} BIT highlight ${idx}`).toBe(
        true,
      );
    for (const [name, idx] of Object.entries(bit.marks.pointers))
      expect(idx >= 0 && idx <= bitLen, `frame ${f} BIT pointer ${name}`).toBe(
        true,
      );
    const liveBitIds = new Set(bit.data.map((e) => e.id));
    for (const id of bit.marks.settled)
      expect(liveBitIds.has(id), `frame ${f} BIT settled ${id}`).toBe(true);

    const arr = stateOf(trace, 'A', 'array', f);
    const n = arr.data.length;
    expect(bitLen).toBe(n + 1);
    for (const idx of arr.marks.highlight)
      expect(idx >= 0 && idx < n, `frame ${f} A highlight ${idx}`).toBe(true);
    for (const [name, idx] of Object.entries(arr.marks.pointers))
      expect(idx >= 0 && idx <= n, `frame ${f} A pointer ${name}`).toBe(true);

    const table = stateOf(trace, 'bits', 'table', f);
    expect(table.data.length).toBe(n);
    for (const [r, c] of [...table.marks.highlight, ...table.marks.settled]) {
      expect(
        r >= 0 && r < n && c >= 0 && c < 3,
        `frame ${f} bits [${r},${c}]`,
      ).toBe(true);
    }
  }
  // Final frame leaves zero dangling pointers.
  expect(stateOf(trace, 'BIT', 'array').marks.pointers).toEqual({});
  expect(stateOf(trace, 'A', 'array').marks.pointers).toEqual({});
}

describe('fenwick-tree', () => {
  it('handles n = 1, power-of-two, non-power-of-two, negatives, zeros, full and singleton queries', () => {
    // n = 1
    const p1 = runOk('fenwick-tree.prefix-sum', { from: [9], index: 1 });
    expect(p1.results).toEqual([9]);
    expect(p1.after).toEqual([9]);
    const tp1 = replay(p1.document);
    expect(fenwickProblems(stateOf(tp1, 'BIT', 'array'), [9])).toEqual([]);
    checkNoDanglingMarks(tp1);

    const u1 = runOk('fenwick-tree.update', {
      from: [9],
      index: 1,
      delta: -12,
    });
    expect(u1.after).toEqual([-3]);
    const tu1 = replay(u1.document);
    expect(fenwickProblems(stateOf(tu1, 'BIT', 'array'), [-3])).toEqual([]);
    expect(stateOf(tu1, 'A', 'array').data.map((e) => e.value)).toEqual([-3]);
    checkNoDanglingMarks(tu1);

    const r1 = runOk('fenwick-tree.range-sum', { from: [9], l: 1, r: 1 });
    expect(r1.results).toEqual([9]);
    checkNoDanglingMarks(replay(r1.document));

    // Power-of-two (n = 8) full range [1, 8]
    const arr8 = [3, 2, -1, 6, 5, 4, -3, 3];
    const full = runOk('fenwick-tree.range-sum', { from: arr8, l: 1, r: 8 });
    expect(full.results).toEqual([19]);
    checkNoDanglingMarks(replay(full.document));

    // Non-power-of-two (n = 5) with negatives and zeros, single-element [i, i]
    const arr5 = [-5, 0, 12, -7, 4];
    for (let i = 1; i <= arr5.length; i++) {
      const single = runOk('fenwick-tree.range-sum', {
        from: arr5,
        l: i,
        r: i,
      });
      expect(single.results).toEqual([arr5[i - 1]]);
      checkNoDanglingMarks(replay(single.document));
    }

    // String list notation agrees with array input
    const fromStr = runOk('fenwick-tree.prefix-sum', {
      from: '3 2 -1 6 5 4 -3 3',
      index: 6,
    });
    const fromArr = runOk('fenwick-tree.prefix-sum', {
      from: arr8,
      index: 6,
    });
    expect(fromStr).toEqual(fromArr);

    // Operation-list notation agrees with structured ops array
    const opsText = runOk('fenwick-tree', {
      from: '3 2 -1 6 5 4 -3 3',
      ops: 'prefix-sum 6, update 3 4, range-sum 3 6',
    });
    const opsJson = runOk('fenwick-tree', {
      from: arr8,
      ops: [
        { op: 'prefix-sum', index: 6 },
        { op: 'update', index: 3, delta: 4 },
        { op: 'range-sum', l: 3, r: 6 },
      ],
    });
    expect(opsText).toEqual(opsJson);
  });

  it('satisfies ADR 0018 frame-0, final-frame, and chained-vs-composed invariants', () => {
    const initial = [3, 2, -1, 6, 5, 4, -3, 3];
    const ops = [
      { op: 'prefix-sum', index: 6 },
      { op: 'update', index: 3, delta: 4 },
      { op: 'range-sum', l: 3, r: 6 },
      { op: 'update', index: 8, delta: -5 },
      { op: 'range-sum', l: 1, r: 8 },
    ];
    const ref = new RefFenwickTree(initial);
    checkOperations(
      'fenwick-tree',
      initial,
      ops,
      (tr, f) => drawnBit(stateOf(tr, 'BIT', 'array', f)),
      ref.expectedBit(),
    );

    const whole = runOk('fenwick-tree', { from: initial, ops });
    expect(whole.results).toEqual([19, null, 18, null, 18]);
    expect(whole.after).toEqual([3, 2, 3, 6, 5, 4, -3, -2]);
    const trace = replay(whole.document);
    expect(
      fenwickProblems(
        stateOf(trace, 'BIT', 'array'),
        [3, 2, 3, 6, 5, 4, -3, -2],
      ),
    ).toEqual([]);
    expect(stateOf(trace, 'A', 'array').data.map((e) => e.value)).toEqual([
      3, 2, 3, 6, 5, 4, -3, -2,
    ]);
    checkNoDanglingMarks(trace);
  });

  it('enforces MAX_SIZE boundary, rejects oversized Proxy arrays in O(1), and validates bounds cleanly', () => {
    // MAX_SIZE (32) succeeds
    const maxArr = Array.from({ length: MAX_SIZE }, (_, i) => i + 1);
    const okMax = runOk('fenwick-tree.prefix-sum', {
      from: maxArr,
      index: MAX_SIZE,
    });
    expect(okMax.results).toEqual([(MAX_SIZE * (MAX_SIZE + 1)) / 2]);

    // MAX_SIZE + 1 fails cleanly
    const overArr = Array.from({ length: MAX_SIZE + 1 }, (_, i) => i);
    expect(
      runError('fenwick-tree.prefix-sum', { from: overArr, index: 1 }).message,
    ).toMatch(/at most 32/);

    // Empty array fails cleanly
    expect(
      runError('fenwick-tree.prefix-sum', { from: [], index: 1 }).message,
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
      runError('fenwick-tree.prefix-sum', { from: pFrom.proxy, index: 1 })
        .message,
    ).toMatch(/at most 32/);
    expect(pFrom.reads()).toBe(0);

    const pSeq = makeProxy(Array<number>(5000).fill(1));
    expect(
      runError('fenwick-tree', {
        from: pSeq.proxy,
        ops: [{ op: 'prefix-sum', index: 1 }],
      }).message,
    ).toMatch(/at most 32/);
    expect(pSeq.reads()).toBe(0);

    // String notation bounds
    const overWithOops = `${'1 '.repeat(33)}oops`;
    expect(() => parseBoundedNumbers(overWithOops, 'A Fenwick tree')).toThrow(
      /at most 32/,
    );
    expect(
      runError('fenwick-tree.prefix-sum', { from: overWithOops, index: 1 })
        .message,
    ).toMatch(/at most 32/);

    const valid32 = Array.from({ length: 32 }, (_, i) => String(i)).join(' ');
    const padded = `${' '.repeat(4097 - valid32.length)}${valid32}`;
    expect(padded.length).toBe(4097);
    const paddedErr = runError('fenwick-tree.prefix-sum', {
      from: padded,
      index: 1,
    }).message;
    expect(paddedErr).toMatch(/at most 4096 characters/);
    expect(paddedErr).not.toMatch(/32 values/);

    // Index & range validation (1-based)
    expect(
      runError('fenwick-tree.prefix-sum', { from: [1, 2, 3], index: 0 }).code,
    ).toBe('INVALID_SHAPE');
    expect(
      runError('fenwick-tree.prefix-sum', { from: [1, 2, 3], index: -1 }).code,
    ).toBe('INVALID_SHAPE');
    expect(
      runError('fenwick-tree.prefix-sum', { from: [1, 2, 3], index: 4 }).code,
    ).toBe('INVALID_ARGUMENT');
    expect(
      runError('fenwick-tree.range-sum', { from: [1, 2, 3], l: 3, r: 1 }).code,
    ).toBe('INVALID_ARGUMENT');
    expect(
      runError('fenwick-tree.range-sum', { from: [1, 2, 3], l: 1.5, r: 2 })
        .code,
    ).toBe('INVALID_SHAPE');
    expect(
      runError('fenwick-tree.update', {
        from: [1, 2, 3],
        index: 1,
        delta: Number.NaN,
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
      'fenwick-tree.prefix-sum',
      'fenwick-tree.update',
      'fenwick-tree.range-sum',
      'fenwick-tree',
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
        const arr = fromBranches.find((b) => b['type'] === 'array')!;
        expect(arr).toBeDefined();
        expect(arr['minItems']).toBe(1);
        expect(arr['maxItems']).toBe(MAX_SIZE);
        expect(arr['items']).toEqual({ type: 'number' });
      }
    }
  });

  it('executes verbatim Python listings in isolation and matches the recipe', () => {
    const prefixPy = FENWICK_PREFIX_SUM.code.python.code;
    const updatePy = FENWICK_UPDATE.code.python.code;
    const rangePy = FENWICK_RANGE_SUM.code.python.code;
    const harness = [
      'import json',
      prefixPy,
      updatePy,
      rangePy,
      'def build(A):',
      '    n = len(A)',
      '    BIT = [0] * (n + 1)',
      '    for i in range(1, n + 1):',
      '        BIT[i] += A[i - 1]',
      '        p = i + (i & -i)',
      '        if p <= n:',
      '            BIT[p] += BIT[i]',
      '    return BIT',
      'A = [3, 2, -1, 6, 5, 4, -3, 3]',
      'BIT = build(A)',
      'p1 = prefix_sum(BIT, 6)',
      'update(BIT, A, len(A), 3, 4)',
      'r1 = range_sum(BIT, 3, 6)',
      'update(BIT, A, len(A), 8, -5)',
      'r2 = range_sum(BIT, 1, 8)',
      'A1 = [9]',
      'B1 = build(A1)',
      's1 = prefix_sum(B1, 1)',
      'update(B1, A1, 1, 1, -12)',
      's2 = range_sum(B1, 1, 1)',
      'if A1 != [-3] or s1 != 9 or s2 != -3:',
      '    raise RuntimeError("singleton mismatch")',
      'print(json.dumps([p1, r1, r2, A, BIT[1:]]))',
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
    const [p1, r1, r2, finalA, bitTail] = JSON.parse(py.stdout) as [
      number,
      number,
      number,
      number[],
      number[],
    ];
    const run = runOk('fenwick-tree', {
      from: [3, 2, -1, 6, 5, 4, -3, 3],
      ops: [
        { op: 'prefix-sum', index: 6 },
        { op: 'update', index: 3, delta: 4 },
        { op: 'range-sum', l: 3, r: 6 },
        { op: 'update', index: 8, delta: -5 },
        { op: 'range-sum', l: 1, r: 8 },
      ],
    });
    expect([p1, r1, r2]).toEqual([
      run.results[0],
      run.results[2],
      run.results[4],
    ]);
    expect(finalA).toEqual(run.after);
    const finalBit = drawnBit(stateOf(replay(run.document), 'BIT', 'array'));
    expect(finalBit).toEqual(['-', ...bitTail]);
  });

  it('agrees with the independent reference on random runs, composed and chained', () => {
    const val = fc.integer({ min: -25, max: 25 });
    fc.assert(
      fc.property(
        fc.array(val, { minLength: 1, maxLength: 16 }),
        fc.array(
          fc.oneof(
            fc.record({
              op: fc.constant('prefix-sum' as const),
              i: fc.nat(15),
            }),
            fc.record({
              op: fc.constant('update' as const),
              i: fc.nat(15),
              delta: val,
            }),
            fc.record({
              op: fc.constant('range-sum' as const),
              a: fc.nat(15),
              b: fc.nat(15),
            }),
          ),
          { minLength: 1, maxLength: 8 },
        ),
        (init, raw) => {
          const n = init.length;
          const ref = new RefFenwickTree(init);
          const ops: Record<string, unknown>[] = [];
          const expected: (number | null)[] = [];
          for (const c of raw) {
            if (c.op === 'prefix-sum') {
              const index = (c.i % n) + 1;
              ops.push({ op: 'prefix-sum', index });
              expected.push(ref.prefixSum(index));
            } else if (c.op === 'update') {
              const index = (c.i % n) + 1;
              ops.push({ op: 'update', index, delta: c.delta });
              ref.update(index, c.delta);
              expected.push(null);
            } else {
              const i1 = (c.a % n) + 1;
              const i2 = (c.b % n) + 1;
              const l = Math.min(i1, i2);
              const r = Math.max(i1, i2);
              ops.push({ op: 'range-sum', l, r });
              expected.push(ref.rangeSum(l, r));
            }
          }
          const { document, results, after } = runOk('fenwick-tree', {
            from: init,
            ops,
          });
          expect(results).toEqual(expected);
          expect(after).toEqual(ref.values);
          const trace = replay(document);
          expect(
            fenwickProblems(stateOf(trace, 'BIT', 'array'), ref.values),
          ).toEqual([]);
          expect(stateOf(trace, 'A', 'array').data.map((e) => e.value)).toEqual(
            ref.values,
          );
          checkNoDanglingMarks(trace);
          checkOperations(
            'fenwick-tree',
            init,
            ops,
            (tr, f) => drawnBit(stateOf(tr, 'BIT', 'array', f)),
            new RefFenwickTree(init).expectedBit(),
          );
        },
      ),
      fuzz,
    );
  });
});
