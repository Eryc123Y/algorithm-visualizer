/**
 * Tests for the `binomial-heap` structure module against an independent
 * pointer-based reference implementation: ADR 0018 invariants, multi-carry
 * merges, 3-of-a-kind consolidation, equal keys and deterministic tie-breaking,
 * edge cases, per-frame dangling-mark checks, verbatim Python listing
 * execution, and fast-check random sequences.
 */
import { spawnSync } from 'node:child_process';

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import type { Trace, TreeState } from '@algomotion/core';

import { findAlgorithm } from '../src/index.ts';

import {
  BINOMIAL_DECREASE_KEY,
  BINOMIAL_DELETE,
  BINOMIAL_EXTRACT_MIN,
  BINOMIAL_INSERT,
  BINOMIAL_UNION,
} from '../src/structures/binomial-heap/listings.ts';
import { buildHeap } from '../src/structures/binomial-heap/model.ts';
import { parseForest } from '../src/structures/binomial-heap/notation.ts';
import {
  binomialProblems,
  drawnBinomialHeap,
  RefBinomialHeap,
} from './binomial-heap-reference.ts';
import {
  checkOperations,
  fuzz,
  replay,
  runError,
  runOk,
  stateOf,
} from './helpers.ts';

const SAMPLE = '10 7(25) 1(18(37) 28)';

const heapAt = (trace: Trace, frame?: number): TreeState =>
  stateOf(trace, 'H', 'tree', frame);

function checkNoDanglingMarks(trace: Trace, structureName = 'H'): void {
  for (let f = 0; f <= trace.length; f++) {
    const state = stateOf(trace, structureName, 'tree', f);
    const live = new Set(state.data.nodes.map((n) => n.id));
    for (const id of Object.keys(state.marks.notes))
      expect(live.has(id), `frame ${f} dangling note ${id}`).toBe(true);
    for (const id of Object.keys(state.marks.namedNotes))
      expect(live.has(id), `frame ${f} dangling namedNote ${id}`).toBe(true);
    for (const [name, target] of Object.entries(state.marks.pointers)) {
      const refId = typeof target === 'string' ? target : target.parent;
      expect(live.has(refId), `frame ${f} dangling pointer ${name}`).toBe(true);
    }
    for (const id of state.marks.settled)
      expect(live.has(id), `frame ${f} dangling settled ${id}`).toBe(true);
    for (const id of state.marks.highlight)
      expect(live.has(id), `frame ${f} dangling highlight ${id}`).toBe(true);
    if (state.marks.compare !== null)
      for (const id of state.marks.compare)
        expect(live.has(id), `frame ${f} dangling compare ${id}`).toBe(true);
  }
}

describe('binomial-heap', () => {
  it('handles empty and singleton heaps across all operations', () => {
    const insEmpty = runOk('binomial-heap.insert', { from: '', key: 12 });
    expect(insEmpty.after).toBe('12');
    expect(binomialProblems(heapAt(replay(insEmpty.document)))).toEqual([]);

    const extSingle = runOk('binomial-heap.extract-min', { from: '12' });
    expect(extSingle.results).toEqual([12]);
    expect(extSingle.after).toBe('');
    expect(heapAt(replay(extSingle.document)).data.nodes).toEqual([]);
    checkNoDanglingMarks(replay(extSingle.document));

    const decSingle = runOk('binomial-heap.decrease-key', {
      from: '12',
      key: 12,
      to: 3,
    });
    expect(decSingle.after).toBe('3');
    expect(decSingle.document.steps.map((s) => s.meta?.id)).toEqual([
      'decrease',
    ]);

    const delSingle = runOk('binomial-heap.delete', { from: '12', key: 12 });
    expect(delSingle.after).toBe('');
    checkNoDanglingMarks(replay(delSingle.document));

    const uniLeftEmpty = runOk('binomial-heap.union', {
      from: '',
      with: '5 2(9)',
    });
    expect(uniLeftEmpty.after).toBe('5 2(9)');
    const uniRightEmpty = runOk('binomial-heap.union', {
      from: '5 2(9)',
      with: '',
    });
    expect(uniRightEmpty.after).toBe('5 2(9)');
    const uniBothEmpty = runOk('binomial-heap.union', { from: '', with: '' });
    expect(uniBothEmpty.after).toBe('');
  });

  it('performs multi-carry binomial merges (0+0->1, 1+1->2, 2+2->3)', () => {
    // 7-node heap (B0, B1, B2) + 1 insert cascades all the way to a single B3.
    const ins = runOk('binomial-heap.insert', { from: SAMPLE, key: 4 });
    const ref = RefBinomialHeap.parse(SAMPLE);
    ref.insert(4);
    expect(ins.after).toBe(ref.print());
    const trace = replay(ins.document);
    expect(drawnBinomialHeap(heapAt(trace))).toBe(ref.print());
    expect(binomialProblems(heapAt(trace))).toEqual([]);
    const stepIds = ins.document.steps.map((s) => s.meta?.id);
    const links = stepIds.filter(
      (id) => id === 'link-left' || id === 'link-right',
    );
    expect(links).toHaveLength(3);
    expect(heapAt(trace).data.roots).toHaveLength(1);
    checkNoDanglingMarks(trace);
  });

  it('handles 3-of-a-kind degree consolidation during union and extract-min', () => {
    const h1 = '12 7(25) 15(28(41) 33)';
    const h2 = '18 3(37) 6(8(29) 10)';
    const uni = runOk('binomial-heap.union', { from: h1, with: h2 });
    const ref = RefBinomialHeap.parse(h1);
    ref.union(RefBinomialHeap.parse(h2));
    expect(uni.after).toBe(ref.print());
    const trace = replay(uni.document);
    expect(drawnBinomialHeap(heapAt(trace))).toBe(ref.print());
    expect(binomialProblems(heapAt(trace))).toEqual([]);
    expect(stateOf(trace, 'H2', 'tree').data.nodes).toEqual([]);
    const ids = uni.document.steps.map((s) => s.meta?.id);
    expect(ids).toContain('advance');
    expect(ids).toContain('link-right');
    expect(ids).toContain('link-left');
    checkNoDanglingMarks(trace, 'H');
    checkNoDanglingMarks(trace, 'H2');

    // extract-min on SAMPLE removes B2 root 1, reverses its children [28, 18(37)],
    // producing 3-of-a-kind degree-1 trees after linking 10 and 28.
    const ext = runOk('binomial-heap.extract-min', { from: SAMPLE });
    const refExt = RefBinomialHeap.parse(SAMPLE);
    expect(ext.results).toEqual([refExt.extractMin()]);
    expect(ext.after).toBe(refExt.print());
    expect(ext.document.steps.map((s) => s.meta?.id)).toContain('advance');
    expect(binomialProblems(heapAt(replay(ext.document)))).toEqual([]);
  });

  it('handles equal keys with deterministic tie-breaking across all operations', () => {
    const ops = [
      { op: 'insert', key: 5 },
      { op: 'insert', key: 5 },
      { op: 'insert', key: 5 },
      { op: 'union', with: [5, 5] },
      { op: 'decrease-key', key: 5, to: 2 },
      { op: 'extract-min' },
      { op: 'extract-min' },
      { op: 'delete', key: 5 },
    ] as const;
    const from = [5, 5];
    const run = runOk('binomial-heap', { from, ops });
    const ref = RefBinomialHeap.fromKeys(from);
    const expected: (number | null)[] = [];
    for (const c of ops) {
      if (c.op === 'insert') {
        ref.insert(c.key);
        expected.push(null);
      } else if (c.op === 'union') {
        ref.union(RefBinomialHeap.fromKeys(c.with));
        expected.push(null);
      } else if (c.op === 'decrease-key') {
        ref.decreaseKey(c.key, c.to);
        expected.push(null);
      } else if (c.op === 'extract-min') {
        expected.push(ref.extractMin());
      } else {
        ref.delete(c.key);
        expected.push(null);
      }
    }
    expect(run.results).toEqual(expected);
    expect(run.after).toBe(ref.print());
    const trace = replay(run.document);
    expect(binomialProblems(heapAt(trace))).toEqual([]);
    checkNoDanglingMarks(trace, 'H');
    checkNoDanglingMarks(trace, 'H2');
    checkOperations(
      'binomial-heap',
      from,
      ops,
      (tr, frame) => drawnBinomialHeap(heapAt(tr, frame)),
      RefBinomialHeap.fromKeys(from).print(),
    );
  });

  it('handles decrease-key on root vs non-root and delete of min vs non-min', () => {
    // Root decrease: no swap.
    const decRoot = runOk('binomial-heap.decrease-key', {
      from: SAMPLE,
      key: 1,
      to: -5,
    });
    expect(decRoot.document.steps.map((s) => s.meta?.id)).toEqual(['decrease']);

    // Non-root decrease that stays >= parent: no swap.
    const decStay = runOk('binomial-heap.decrease-key', {
      from: SAMPLE,
      key: 37,
      to: 20,
    });
    expect(decStay.document.steps.map((s) => s.meta?.id)).toEqual(['decrease']);

    // Non-root decrease that bubbles all the way to the root.
    const decBubble = runOk('binomial-heap.decrease-key', {
      from: SAMPLE,
      key: 37,
      to: 0,
    });
    const refDec = RefBinomialHeap.parse(SAMPLE);
    refDec.decreaseKey(37, 0);
    expect(decBubble.after).toBe(refDec.print());
    expect(
      decBubble.document.steps.filter((s) => s.meta?.id === 'bubble'),
    ).toHaveLength(2);

    // Delete minimum root (1) vs non-minimum internal node (18).
    for (const target of [1, 18, 25, 10]) {
      const del = runOk('binomial-heap.delete', { from: SAMPLE, key: target });
      const refDel = RefBinomialHeap.parse(SAMPLE);
      refDel.delete(target);
      expect(del.after).toBe(refDel.print());
      const trace = replay(del.document);
      expect(binomialProblems(heapAt(trace))).toEqual([]);
      checkNoDanglingMarks(trace);
    }
  });

  it('supports two unions in one sequence by refilling H2', () => {
    const ops = [
      { op: 'union', with: '2(8)' },
      { op: 'union', with: '3 4(9)' },
    ] as const;
    const run = runOk('binomial-heap', { from: '10', ops });
    const ref = RefBinomialHeap.parse('10');
    ref.union(RefBinomialHeap.parse('2(8)'));
    ref.union(RefBinomialHeap.parse('3 4(9)'));
    expect(run.after).toBe(ref.print());
    const trace = replay(run.document);
    expect(binomialProblems(heapAt(trace))).toEqual([]);
    expect(stateOf(trace, 'H2', 'tree').data.nodes).toEqual([]);
    checkNoDanglingMarks(trace, 'H');
    checkNoDanglingMarks(trace, 'H2');
  });

  it('refuses invalid operations and malformed binomial forests', () => {
    const msg = (id: string, input: object) => runError(id, input).message;
    expect(msg('binomial-heap.extract-min', { from: '' })).toMatch(/empty/);
    expect(
      msg('binomial-heap.decrease-key', { from: SAMPLE, key: 18, to: 18 }),
    ).toMatch(/smaller key/);
    expect(
      msg('binomial-heap.decrease-key', { from: SAMPLE, key: 18, to: 50 }),
    ).toMatch(/smaller key/);
    expect(
      msg('binomial-heap.decrease-key', { from: SAMPLE, key: 99, to: 1 }),
    ).toMatch(/does not hold 99/);
    expect(msg('binomial-heap.delete', { from: SAMPLE, key: 99 })).toMatch(
      /does not hold 99/,
    );
    // Duplicate root degrees in explicit forest notation.
    expect(msg('binomial-heap.insert', { from: '5 7', key: 1 })).toMatch(
      /strictly increasing degrees/,
    );
    // Non-increasing root degrees.
    expect(msg('binomial-heap.insert', { from: '1(2) 3', key: 0 })).toMatch(
      /strictly increasing degrees/,
    );
    // Invalid binomial tree child degrees (root has two degree-0 children).
    expect(msg('binomial-heap.insert', { from: '1(2 3)', key: 0 })).toMatch(
      /expected 1 for a binomial tree of degree 2/,
    );
    // Heap-order violation.
    expect(msg('binomial-heap.insert', { from: '5(3)', key: 1 })).toMatch(
      /below 5/,
    );
    // Syntax errors.
    expect(msg('binomial-heap.insert', { from: '5(', key: 1 })).toMatch(
      /not closed/,
    );
    expect(msg('binomial-heap.insert', { from: '5()', key: 1 })).toMatch(
      /no children/,
    );
    expect(msg('binomial-heap.insert', { from: '5)', key: 1 })).toMatch(
      /Unexpected/,
    );
    const deep = `${'1('.repeat(40)}2${')'.repeat(40)}`;
    expect(msg('binomial-heap.insert', { from: deep, key: 0 })).toMatch(
      /nest too deep/,
    );
    // Capacity limits, including early O(1) rejection of oversized flat arrays and explicit trees.
    const full = Array.from({ length: 32 }, (_, i) => i);
    expect(msg('binomial-heap.insert', { from: full, key: 99 })).toMatch(
      /at most 32/,
    );
    expect(
      msg('binomial-heap.insert', {
        from: Array.from({ length: 33 }, (_, i) => i),
        key: 99,
      }),
    ).toMatch(/at most 32/);
    const huge = Array<number>(3000).fill(1);
    expect(() => buildHeap(huge)).toThrow(/at most 32/);
    expect(msg('binomial-heap.extract-min', { from: huge })).toMatch(
      /at most 32/,
    );
    expect(msg('binomial-heap.union', { from: [1], with: huge })).toMatch(
      /at most 32/,
    );
    expect(
      msg('binomial-heap.extract-min', {
        from: [{ key: 1, children: Array<number>(3000).fill(2) }],
      }),
    ).toMatch(/at most 32/);
    expect(
      msg('binomial-heap.union', {
        from: Array.from({ length: 20 }, (_, i) => i),
        with: Array.from({ length: 13 }, (_, i) => i + 100),
      }),
    ).toMatch(/at most 32/);
    expect(
      runError('binomial-heap.insert', { from: [], key: Number.NaN }),
    ).toMatchObject({ code: 'INVALID_SHAPE', path: '$.input.key' });
    expect(runError('binomial-heap', { from: [], ops: [] })).toMatchObject({
      code: 'INVALID_SHAPE',
      path: '$.input.ops',
    });
  });

  it('rejects deeply nested JSON trees, oversized Proxy arrays in O(1), and oversized forest strings', () => {
    // Deeply nested JSON tree (3000 levels): must return structured diagnostic without stack overflow.
    let deepTree: Record<string, unknown> = { key: 1 };
    for (let i = 0; i < 3000; i++) deepTree = { key: 1, children: [deepTree] };
    expect(
      runError('binomial-heap.extract-min', { from: [deepTree] }).message,
    ).toMatch(/at most 32/);
    expect(
      runError('binomial-heap.union', { from: [1], with: [deepTree] }).message,
    ).toMatch(/at most 32/);
    expect(
      runError('binomial-heap', {
        from: [1],
        ops: [{ op: 'union', with: [deepTree] }],
      }).message,
    ).toMatch(/at most 32/);

    // Proxy element-access checks: oversized arrays must reject without scanning 3000 elements.
    const makeProxy = <T>(items: T[]) => {
      let reads = 0;
      const proxy = new Proxy(items, {
        get(target, prop, receiver) {
          if (typeof prop === 'string' && /^\d+$/.test(prop)) reads++;
          return Reflect.get(target, prop, receiver);
        },
      });
      return { proxy, reads: () => reads };
    };

    const pFrom = makeProxy(Array<number>(3000).fill(1));
    expect(
      runError('binomial-heap.extract-min', { from: pFrom.proxy }).message,
    ).toMatch(/at most 32/);
    expect(pFrom.reads()).toBe(0);

    const pWith = makeProxy(Array<number>(3000).fill(1));
    expect(
      runError('binomial-heap.union', { from: [1], with: pWith.proxy }).message,
    ).toMatch(/at most 32/);
    expect(pWith.reads()).toBe(0);

    const pSeqWith = makeProxy(Array<number>(3000).fill(1));
    expect(
      runError('binomial-heap', {
        from: [1],
        ops: [{ op: 'union', with: pSeqWith.proxy }],
      }).message,
    ).toMatch(/at most 32/);
    expect(pSeqWith.reads()).toBe(0);

    const pRoots = makeProxy(Array.from({ length: 3000 }, () => ({ key: 1 })));
    expect(
      runError('binomial-heap.extract-min', { from: pRoots.proxy }).message,
    ).toMatch(/at most 32/);
    expect(pRoots.reads()).toBe(0);

    const pChildren = makeProxy(Array<number>(3000).fill(2));
    expect(
      runError('binomial-heap.extract-min', {
        from: [{ key: 1, children: pChildren.proxy }],
      }).message,
    ).toMatch(/at most 32/);
    expect(pChildren.reads()).toBe(0);

    // Cyclic JSON object: must return structured diagnostic without stack overflow.
    const cyclic: Record<string, unknown> = { key: 1, children: [] };
    (cyclic['children'] as unknown[]).push(cyclic);
    expect(
      runError('binomial-heap.extract-min', { from: [cyclic] }).message,
    ).toMatch(/at most 32/);

    // Oversized forest strings: fail on size limit before scanning trailing invalid tokens.
    const overWithOops = `${'1 '.repeat(33)}oops`;
    expect(() => parseForest(overWithOops)).toThrow(/at most 32/);
    expect(
      runError('binomial-heap.extract-min', { from: overWithOops }).message,
    ).toMatch(/at most 32/);
    expect(
      runError('binomial-heap.union', { from: [1], with: overWithOops })
        .message,
    ).toMatch(/at most 32/);
    expect(
      runError('binomial-heap.extract-min', { from: '1 '.repeat(1000) })
        .message,
    ).toMatch(/at most 32/);

    // Whitespace-padded valid 32-node forest exceeding 4096 characters reports text-length limit.
    const valid32 = RefBinomialHeap.fromKeys(
      Array.from({ length: 32 }, (_, i) => i),
    ).print();
    const padded = `${' '.repeat(4097 - valid32.length)}${valid32}`;
    expect(padded.length).toBe(4097);
    const paddedErr = runError('binomial-heap.extract-min', {
      from: padded,
    }).message;
    expect(paddedErr).toMatch(/at most 4096 characters/);
    expect(paddedErr).not.toMatch(/32 keys/);
    expect(
      runError('binomial-heap.extract-min', { from: '1 '.repeat(3000) })
        .message,
    ).toMatch(/at most 4096 characters/);
  });

  it('exports full recursive JSON Schema for from, union.with, and sequence ops with valid refs', () => {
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
    const assertForestSchema = (
      root: Record<string, unknown>,
      field: Record<string, unknown>,
    ) => {
      const branches = field['anyOf'] as Record<string, unknown>[];
      const arr = branches.find((b) => b['type'] === 'array')!;
      expect(arr).toBeDefined();
      expect(arr['maxItems']).toBe(32);
      const items = arr['items'] as Record<string, unknown>;
      expect(items).not.toEqual({});
      const entry =
        typeof items['$ref'] === 'string'
          ? resolveRef(root, items['$ref'])
          : items;
      const entryBranches = entry['anyOf'] as Record<string, unknown>[];
      expect(entryBranches.some((b) => b['type'] === 'number')).toBe(true);
      const obj = entryBranches.find((b) => b['type'] === 'object')!;
      expect(obj['additionalProperties']).toBe(false);
      expect(obj['required']).toEqual(['key']);
      const props = obj['properties'] as Record<
        string,
        Record<string, unknown>
      >;
      expect(props['key']!['type']).toBe('number');
      expect(props['children']!['type']).toBe('array');
      expect(props['children']!['maxItems']).toBe(32);
      expect(props['children']!['items']).not.toEqual({});
    };

    for (const id of [
      'binomial-heap.insert',
      'binomial-heap.extract-min',
      'binomial-heap.union',
      'binomial-heap',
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
        assertForestSchema(schema, props['from']!);
        if (id === 'binomial-heap.union')
          assertForestSchema(schema, props['with']!);
        if (id === 'binomial-heap') {
          const opsAnyOf = props['ops']!['anyOf'] as Record<string, unknown>[];
          const opsArr = opsAnyOf.find((b) => b['type'] === 'array')!;
          const opsItems = opsArr['items'] as Record<string, unknown>;
          const variants = (opsItems['oneOf'] ?? opsItems['anyOf']) as Record<
            string,
            unknown
          >[];
          const unionCall = variants.find(
            (v) =>
              (v['properties'] as Record<string, Record<string, unknown>>)[
                'op'
              ]!['const'] === 'union',
          )!;
          assertForestSchema(
            schema,
            (
              unionCall['properties'] as Record<string, Record<string, unknown>>
            )['with']!,
          );
        }
      }
    }
  });

  it('executes the Python listings cleanly and matches the recipe on representative inputs', () => {
    // Combine the unique definitions from the listings verbatim.
    const insertPy = BINOMIAL_INSERT.code.python.code;
    const unionPy = BINOMIAL_UNION.code.python.code;
    const extractPy = BINOMIAL_EXTRACT_MIN.code.python.code;
    const decreasePy = BINOMIAL_DECREASE_KEY.code.python.code;
    const deletePy = BINOMIAL_DELETE.code.python.code;

    expect(unionPy).toContain('H2.head = None');
    expect(extractPy).toContain('child.p = None');
    expect(extractPy).toContain('z.degree = 0');
    expect(decreasePy).toContain('y.key, z.key = z.key, y.key');

    const extractPyLines = extractPy.split('\n');
    expect(
      extractPyLines[
        BINOMIAL_EXTRACT_MIN.code.python.anchors.get('find-min')! - 1
      ]!.trim(),
    ).toBe('while cur is not None:');
    expect(
      extractPyLines[
        BINOMIAL_EXTRACT_MIN.code.python.anchors.get('remove')! - 1
      ]!.trim(),
    ).toBe('if min_prev is None:');

    const harness = [
      'import json',
      'class Node:',
      '    def __init__(self, key):',
      '        self.key = key; self.degree = 0; self.p = None; self.child = None; self.sibling = None',
      'class Heap:',
      '    def __init__(self): self.head = None',
      'def merge_roots(H1, H2):',
      '    dummy = Node(0); tail = dummy; a, b = H1.head, H2.head',
      '    while a is not None and b is not None:',
      '        if a.degree <= b.degree:',
      '            tail.sibling, a = a, a.sibling',
      '        else:',
      '            tail.sibling, b = b, b.sibling',
      '        tail = tail.sibling',
      '    tail.sibling = a if a is not None else b',
      '    return dummy.sibling',
      insertPy,
      extractPy,
      unionPy,
      decreasePy,
      deletePy,
      'def find(node, key):',
      '    cur = node',
      '    while cur is not None:',
      '        if cur.key == key: return cur',
      '        sub = find(cur.child, key)',
      '        if sub is not None: return sub',
      '        cur = cur.sibling',
      '    return None',
      'def verify_tree(n, parent):',
      '    if n.p is not parent: raise RuntimeError(f"bad parent on {n.key}")',
      '    kids = []',
      '    c = n.child',
      '    while c is not None:',
      '        if c.key < n.key: raise RuntimeError("heap order violated")',
      '        kids.append(c); c = c.sibling',
      '    if len(kids) != n.degree: raise RuntimeError("degree mismatch")',
      '    for i, ch in enumerate(kids):',
      '        if verify_tree(ch, n) != n.degree - 1 - i:',
      '            raise RuntimeError("binomial child degree mismatch")',
      '    return n.degree',
      'def verify_heap(H):',
      '    prev_d = -1; r = H.head',
      '    while r is not None:',
      '        d = verify_tree(r, None)',
      '        if d <= prev_d: raise RuntimeError("roots not strictly increasing")',
      '        prev_d = d; r = r.sibling',
      'def fmt(n):',
      '    kids = []; c = n.child',
      '    while c is not None:',
      '        kids.append(fmt(c)); c = c.sibling',
      '    s = str(n.key)',
      '    return f"{s}({\' \'.join(kids)})" if kids else s',
      'def dump(H):',
      '    verify_heap(H)',
      '    out = []; r = H.head',
      '    while r is not None:',
      '        out.append(fmt(r)); r = r.sibling',
      '    return " ".join(out)',
      'H = Heap()',
      'for k in [10, 7, 25, 1, 18, 37, 28]: insert(H, k)',
      's1 = dump(H)',
      'H2 = Heap()',
      'for k in [12, 3, 6, 8, 29, 10]: insert(H2, k)',
      'union(H, H2)',
      'if H2.head is not None: raise RuntimeError("H2 not emptied")',
      's2 = dump(H)',
      'min_before = find(H.head, 1)',
      'if min_before is None or min_before.degree == 0: raise RuntimeError("expected min root with degree > 0")',
      'm = extract_min(H)',
      'if m.degree != 0 or m.p is not None or m.child is not None or m.sibling is not None: raise RuntimeError("extracted node not cleanly detached")',
      's3 = dump(H)',
      'x = find(H.head, 37)',
      'if x is None: raise RuntimeError("37 missing")',
      'decrease_key(H, x, 0)',
      's4 = dump(H)',
      'd = find(H.head, 18)',
      'if d is None: raise RuntimeError("18 missing")',
      'delete(H, d)',
      's5 = dump(H)',
      'print(json.dumps([s1, s2, m.key, s3, s4, s5]))',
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
    const [s1, s2, mKey, s3, s4, s5] = JSON.parse(py.stdout) as [
      string,
      string,
      number,
      string,
      string,
      string,
    ];
    const base = [10, 7, 25, 1, 18, 37, 28];
    const r1 = runOk('binomial-heap.insert', {
      from: base.slice(0, -1),
      key: base.at(-1)!,
    });
    expect(s1).toBe(r1.after);
    const r2 = runOk('binomial-heap.union', {
      from: s1,
      with: [12, 3, 6, 8, 29, 10],
    });
    expect(s2).toBe(r2.after);
    const r3 = runOk('binomial-heap.extract-min', { from: s2 });
    expect(mKey).toBe(r3.results[0]);
    expect(s3).toBe(r3.after);
    const r4 = runOk('binomial-heap.decrease-key', {
      from: s3,
      key: 37,
      to: 0,
    });
    expect(s4).toBe(r4.after);
    const r5 = runOk('binomial-heap.delete', { from: s4, key: 18 });
    expect(s5).toBe(r5.after);
  });

  it('executes BINOMIAL_UNION in isolation without shadowing from other listings', () => {
    const unionPy = BINOMIAL_UNION.code.python.code;
    const harness = [
      'import json',
      'class Node:',
      '    def __init__(self, key):',
      '        self.key = key; self.degree = 0; self.p = None; self.child = None; self.sibling = None',
      'class Heap:',
      '    def __init__(self): self.head = None',
      'def merge_roots(H1, H2):',
      '    dummy = Node(0); tail = dummy; a, b = H1.head, H2.head',
      '    while a is not None and b is not None:',
      '        if a.degree <= b.degree:',
      '            tail.sibling, a = a, a.sibling',
      '        else:',
      '            tail.sibling, b = b, b.sibling',
      '        tail = tail.sibling',
      '    tail.sibling = a if a is not None else b',
      '    return dummy.sibling',
      unionPy,
      'def make_b0(k): return Node(k)',
      'def make_b1(k, c0):',
      '    r = Node(k); a = Node(c0); a.p = r; r.child = a; r.degree = 1; return r',
      'def make_b2(k, b1_root, c0):',
      '    r = Node(k); a = Node(c0); b1_root.p = r; a.p = r; b1_root.sibling = a; r.child = b1_root; r.degree = 2; return r',
      'def make_heap(roots):',
      '    H = Heap(); H.head = roots[0] if roots else None',
      '    for i in range(len(roots) - 1): roots[i].sibling = roots[i + 1]',
      '    return H',
      'def verify_tree(n, parent):',
      '    if n.p is not parent: raise RuntimeError(f"bad parent on {n.key}")',
      '    kids = []; c = n.child',
      '    while c is not None:',
      '        if c.key < n.key: raise RuntimeError("heap order violated")',
      '        kids.append(c); c = c.sibling',
      '    if len(kids) != n.degree: raise RuntimeError("degree mismatch")',
      '    for i, ch in enumerate(kids):',
      '        if verify_tree(ch, n) != n.degree - 1 - i: raise RuntimeError("binomial child degree mismatch")',
      '    return n.degree',
      'def dump(H):',
      '    prev_d = -1; out = []; r = H.head',
      '    while r is not None:',
      '        d = verify_tree(r, None)',
      '        if d <= prev_d: raise RuntimeError("roots not strictly increasing")',
      '        prev_d = d',
      '        def fmt(n):',
      '            kids = []; c = n.child',
      '            while c is not None: kids.append(fmt(c)); c = c.sibling',
      '            return f"{n.key}({\' \'.join(kids)})" if kids else str(n.key)',
      '        out.append(fmt(r)); r = r.sibling',
      '    return " ".join(out)',
      'H1 = make_heap([make_b0(12), make_b1(7, 25), make_b2(15, make_b1(28, 41), 33)])',
      'H2 = make_heap([make_b0(18), make_b1(3, 37), make_b2(6, make_b1(8, 29), 10)])',
      'union(H1, H2)',
      'if H2.head is not None: raise RuntimeError("H2 not emptied")',
      'print(json.dumps(dump(H1)))',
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
    const out = JSON.parse(py.stdout) as string;
    const expected = runOk('binomial-heap.union', {
      from: '12 7(25) 15(28(41) 33)',
      with: '18 3(37) 6(8(29) 10)',
    });
    expect(out).toBe(expected.after);
  });

  it('agrees with the independent reference on random runs, composed and chained', () => {
    const key = fc.integer({ min: 0, max: 30 });
    const call = fc.oneof(
      fc.record({ op: fc.constant('insert' as const), key }),
      fc.record({ op: fc.constant('extract-min' as const) }),
      fc.record({
        op: fc.constant('decrease-key' as const),
        key,
        by: fc.integer({ min: 1, max: 15 }),
      }),
      fc.record({ op: fc.constant('delete' as const), key }),
      fc.record({
        op: fc.constant('union' as const),
        keys: fc.array(fc.integer({ min: 0, max: 30 }), { maxLength: 6 }),
      }),
    );
    fc.assert(
      fc.property(
        fc.array(key, { maxLength: 14 }),
        fc.array(call, { minLength: 1, maxLength: 8 }),
        (initKeys, raw) => {
          const ref = RefBinomialHeap.fromKeys(initKeys);
          const fromStr = ref.print();
          const ops: Record<string, unknown>[] = [];
          const expected: (number | null)[] = [];
          for (const c of raw) {
            const held = ref.keys();
            if (c.op === 'insert') {
              if (held.length >= 32) continue;
              ref.insert(c.key);
              ops.push({ op: 'insert', key: c.key });
              expected.push(null);
            } else if (c.op === 'union') {
              if (held.length + c.keys.length > 32) continue;
              const other = RefBinomialHeap.fromKeys(c.keys);
              ops.push({ op: 'union', with: other.print() });
              ref.union(other);
              expected.push(null);
            } else if (c.op === 'extract-min') {
              if (held.length === 0) continue;
              expected.push(ref.extractMin());
              ops.push({ op: 'extract-min' });
            } else {
              if (held.length === 0) continue;
              const k = held[Math.abs(c.key) % held.length]!;
              if (c.op === 'delete') {
                ref.delete(k);
                ops.push({ op: 'delete', key: k });
              } else {
                const to = k - c.by;
                ref.decreaseKey(k, to);
                ops.push({ op: 'decrease-key', key: k, to });
              }
              expected.push(null);
            }
          }
          if (ops.length === 0) return;
          const fromParsed = parseForest(fromStr);
          const { document, results, after } = runOk('binomial-heap', {
            from: fromParsed,
            ops,
          });
          expect(results).toEqual(expected);
          expect(after).toBe(ref.print());
          const trace = replay(document);
          expect(drawnBinomialHeap(heapAt(trace))).toBe(ref.print());
          for (const { start } of (trace.visualization.sections ?? []).slice(1))
            expect(binomialProblems(heapAt(trace, start))).toEqual([]);
          expect(binomialProblems(heapAt(trace))).toEqual([]);
          checkNoDanglingMarks(trace, 'H');
          checkOperations(
            'binomial-heap',
            fromParsed,
            ops,
            (tr, frame) => drawnBinomialHeap(heapAt(tr, frame)),
            fromStr,
          );
        },
      ),
      fuzz,
    );
  });
});
