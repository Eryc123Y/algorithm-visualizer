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
import {
  MAX_TEXT,
  parseBoundedNumbers,
} from '../src/structures/segment-tree/notation.ts';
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
        if (id === 'fenwick-tree.update') {
          expect(props['delta']!['type']).toBe('integer');
          expect(props['delta']!['minimum']).toBe(Number.MIN_SAFE_INTEGER);
          expect(props['delta']!['maximum']).toBe(Number.MAX_SAFE_INTEGER);
        }
      }
    }
  });

  it('enforces exact safe-integer contract and overflow protection', () => {
    const M = Number.MAX_SAFE_INTEGER;

    // Sum overflow during build: [M, 2] must not silently drift BIT[2] to 1
    const seqOverflow = runError('fenwick-tree', {
      from: [M, 2],
      ops: `update 1 ${-M}, prefix-sum 2`,
    });
    expect(seqOverflow.code).toBe('INVALID_ARGUMENT');
    expect(seqOverflow.message).toMatch(/safe integer/i);

    const rangeBuildOverflow = runError('fenwick-tree.range-sum', {
      from: [M, 2],
      l: 2,
      r: 2,
    });
    expect(rangeBuildOverflow.code).toBe('INVALID_ARGUMENT');
    expect(rangeBuildOverflow.message).toMatch(/safe integer/i);

    // Sum overflow during prefix-sum (build BIT = [-, M, M, M] is safe, prefix-sum 3 adds M + M)
    const prefixOverflow = runError('fenwick-tree.prefix-sum', {
      from: [M, 0, M],
      index: 3,
    });
    expect(prefixOverflow.code).toBe('INVALID_ARGUMENT');
    expect(prefixOverflow.message).toMatch(/safe integer/i);

    // Difference overflow during range-sum (BIT = [-, -M, 0, M] is safe, range-sum 2 3 computes M - (-M))
    const rangeSubOverflow = runError('fenwick-tree.range-sum', {
      from: [-M, M, M],
      l: 2,
      r: 3,
    });
    expect(rangeSubOverflow.code).toBe('INVALID_ARGUMENT');
    expect(rangeSubOverflow.message).toMatch(/safe integer/i);

    // Sum overflow during point update
    const updateOverflow = runError('fenwick-tree.update', {
      from: [M, 0],
      index: 1,
      delta: 1,
    });
    expect(updateOverflow.code).toBe('INVALID_ARGUMENT');
    expect(updateOverflow.message).toMatch(/safe integer/i);

    // Number.MAX_VALUE rejected cleanly at schema validation (never Infinity / INVALID_ACTION)
    expect(
      runError('fenwick-tree.update', {
        from: [1, 2],
        index: 1,
        delta: Number.MAX_VALUE,
      }).code,
    ).toBe('INVALID_SHAPE');
    expect(
      runError('fenwick-tree.prefix-sum', {
        from: [Number.MAX_VALUE, Number.MAX_VALUE],
        index: 2,
      }).code,
    ).toBe('INVALID_SHAPE');

    // Floating-point inputs rejected across array, notation string, and update delta
    expect(
      runError('fenwick-tree', {
        from: [0.1, 0.2],
        ops: 'update 1 -0.1, prefix-sum 2',
      }).code,
    ).toBe('INVALID_SHAPE');
    expect(
      runError('fenwick-tree', {
        from: [1, 2],
        ops: 'update 1 -0.1, prefix-sum 2',
      }).code,
    ).toBe('INVALID_NOTATION');
    expect(
      runError('fenwick-tree.prefix-sum', { from: '0.1 0.2', index: 2 }).code,
    ).toBe('INVALID_NOTATION');
    expect(
      runError('fenwick-tree.update', { from: [1, 2], index: 1, delta: -0.1 })
        .code,
    ).toBe('INVALID_SHAPE');

    // Valid large safe integers whose sums stay safe succeed and match across after re-run
    const large = [1_000_000_000_000, -1_000_000_000_000, 5];
    const chained = runOk('fenwick-tree', {
      from: large,
      ops: [
        { op: 'update', index: 1, delta: 1_000_000_000_000 },
        { op: 'prefix-sum', index: 3 },
        { op: 'range-sum', l: 2, r: 3 },
      ],
    });
    expect(chained.results).toEqual([
      null,
      1_000_000_000_005,
      -999_999_999_995,
    ]);
    expect(Number.isSafeInteger(chained.results[1])).toBe(true);
    expect(Number.isSafeInteger(chained.results[2])).toBe(true);
    const rerunPrefix = runOk('fenwick-tree.prefix-sum', {
      from: chained.after,
      index: 3,
    });
    const rerunRange = runOk('fenwick-tree.range-sum', {
      from: chained.after,
      l: 2,
      r: 3,
    });
    expect(rerunPrefix.results).toEqual([1_000_000_000_005]);
    expect(rerunRange.results).toEqual([-999_999_999_995]);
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

  it('executes standalone emitted range-sum, chained prefix+range, and guarded update Python listings in isolation', () => {
    const buildPy = [
      'def build(A):',
      '    n = len(A)',
      '    BIT = [0] * (n + 1)',
      '    for i in range(1, n + 1):',
      '        BIT[i] += A[i - 1]',
      '        p = i + (i & -i)',
      '        if p <= n:',
      '            BIT[p] += BIT[i]',
      '    return BIT',
    ].join('\n');

    // 1. Standalone fenwick-tree.range-sum emitted Python source (no prepended prefix_sum)
    const standaloneRun = runOk('fenwick-tree.range-sum', {
      from: [3, 2, -1, 6, 5, 4, -3, 3],
      l: 3,
      r: 6,
    });
    const standaloneRangePy = standaloneRun.document.sources!.find(
      (s) => s.language === 'python',
    )!.code;
    const standaloneHarness = [
      'import json',
      standaloneRangePy,
      buildPy,
      'A = [3, 2, -1, 6, 5, 4, -3, 3]',
      'BIT = build(A)',
      'print(json.dumps([range_sum(BIT, 3, 6), range_sum(BIT, 1, 8), range_sum(BIT, 1, 1)]))',
    ].join('\n');
    const pyStandalone = spawnSync('python3', ['-I', '-c', standaloneHarness], {
      encoding: 'utf8',
    });
    if (pyStandalone.error !== undefined) {
      const code = (pyStandalone.error as NodeJS.ErrnoException).code;
      if (code === 'ENOENT' && !process.env['CI']) return;
      throw pyStandalone.error;
    }
    expect(pyStandalone.status, pyStandalone.stderr).toBe(0);
    expect(JSON.parse(pyStandalone.stdout)).toEqual([14, 19, 3]);

    // 2. Chained sequence emitting BOTH prefix-sum and range-sum runs cleanly with no clash
    const chainedRun = runOk('fenwick-tree', {
      from: [3, 2, -1, 6],
      ops: 'prefix-sum 2, range-sum 1 2',
    });
    const chainedPy = chainedRun.document.sources!.find(
      (s) => s.language === 'python',
    )!.code;
    const chainedHarness = [
      'import json',
      chainedPy,
      buildPy,
      'BIT = build([3, 2, -1, 6])',
      'print(json.dumps([prefix_sum(BIT, 2), range_sum(BIT, 1, 2), range_sum(BIT, 2, 4)]))',
    ].join('\n');
    const pyChained = spawnSync('python3', ['-I', '-c', chainedHarness], {
      encoding: 'utf8',
    });
    expect(pyChained.status, pyChained.stderr).toBe(0);
    expect(JSON.parse(pyChained.stdout)).toEqual([5, 5, 7]);
    expect(chainedRun.results).toEqual([5, 5]);

    // 3. Emitted update listing raises ValueError on i < 1 even under -O (PYTHONOPTIMIZE=1)
    const updateRun = runOk('fenwick-tree.update', {
      from: [3, 2, -1],
      index: 1,
      delta: 1,
    });
    const updatePy = updateRun.document.sources!.find(
      (s) => s.language === 'python',
    )!.code;
    const guardHarness = [
      updatePy,
      buildPy,
      'A = [3, 2, -1]',
      'BIT = build(A)',
      'for bad_i in (0, -1):',
      '    try:',
      '        update(BIT, A, len(A), bad_i, 1)',
      '        raise RuntimeError(f"expected ValueError for i={bad_i}")',
      '    except ValueError:',
      '        pass',
    ].join('\n');
    const pyGuard = spawnSync('python3', ['-I', '-O', '-c', guardHarness], {
      encoding: 'utf8',
    });
    expect(pyGuard.status, pyGuard.stderr).toBe(0);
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
