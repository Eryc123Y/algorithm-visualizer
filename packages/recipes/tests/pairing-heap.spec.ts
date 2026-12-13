/**
 * Tests for the `pairing-heap` structure module against an independent
 * Fredman-Sedgewick-Sleator-Tarjan reference implementation: ADR 0018
 * invariants, odd and even child counts in two-pass merge, decrease-key on
 * root vs non-root, equal keys and deterministic tie-breaking, edge cases,
 * per-frame dangling-mark checks, verbatim Python listing execution, and
 * fast-check random sequences.
 */
import { spawnSync } from 'node:child_process';

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import type { Trace, TreeState } from '@algomotion/core';

import { findAlgorithm } from '../src/index.ts';

import {
  PAIRING_DECREASE_KEY,
  PAIRING_EXTRACT_MIN,
  PAIRING_INSERT,
  PAIRING_UNION,
} from '../src/structures/pairing-heap/listings.ts';
import { buildHeap } from '../src/structures/pairing-heap/model.ts';
import { parseForest } from '../src/structures/pairing-heap/notation.ts';
import {
  checkOperations,
  fuzz,
  replay,
  runError,
  runOk,
  stateOf,
} from './helpers.ts';
import {
  drawnPairingHeap,
  pairingProblems,
  RefPairingHeap,
} from './pairing-heap-reference.ts';

const SAMPLE = '2(15(24) 6(19 11) 9(22) 4(13) 8)';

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

describe('pairing-heap', () => {
  it('handles empty and singleton heaps across all operations', () => {
    const insEmpty = runOk('pairing-heap.insert', { from: '', key: 12 });
    expect(insEmpty.after).toBe('12');
    expect(pairingProblems(heapAt(replay(insEmpty.document)))).toEqual([]);

    const extSingle = runOk('pairing-heap.extract-min', { from: '12' });
    expect(extSingle.results).toEqual([12]);
    expect(extSingle.after).toBe('');
    expect(heapAt(replay(extSingle.document)).data.nodes).toEqual([]);
    checkNoDanglingMarks(replay(extSingle.document));

    const decSingle = runOk('pairing-heap.decrease-key', {
      from: '12',
      key: 12,
      to: 4,
    });
    expect(decSingle.after).toBe('4');
    expect(decSingle.document.steps.map((s) => s.meta?.id)).toEqual([
      'decrease',
    ]);

    const uniLeftEmpty = runOk('pairing-heap.union', {
      from: '',
      with: '3(7 9)',
    });
    expect(uniLeftEmpty.after).toBe('3(7 9)');
    const uniRightEmpty = runOk('pairing-heap.union', {
      from: '3(7 9)',
      with: '',
    });
    expect(uniRightEmpty.after).toBe('3(7 9)');
    const uniBothEmpty = runOk('pairing-heap.union', { from: '', with: '' });
    expect(uniBothEmpty.after).toBe('');
  });

  it('handles 1, 2, 3, 4, 5, 6, and 7 children in two-pass extract-min', () => {
    const cases = [
      { from: '1(5)', pairs: 0, merges: 0 },
      { from: '1(5 3)', pairs: 1, merges: 0 },
      { from: '1(8 3 6)', pairs: 1, merges: 1 },
      { from: '1(8 3 6 4)', pairs: 2, merges: 1 },
      { from: SAMPLE, pairs: 2, merges: 2 },
      { from: '1(12 4 9 3 7 5)', pairs: 3, merges: 2 },
      { from: '1(12 4 9 3 7 5 11)', pairs: 3, merges: 3 },
    ];
    for (const { from, pairs, merges } of cases) {
      const ext = runOk('pairing-heap.extract-min', { from });
      const ref = RefPairingHeap.parse(from);
      expect(ext.results).toEqual([ref.extractMin()]);
      expect(ext.after).toBe(ref.print());
      const trace = replay(ext.document);
      expect(drawnPairingHeap(heapAt(trace))).toBe(ref.print());
      expect(pairingProblems(heapAt(trace))).toEqual([]);
      const ids = ext.document.steps.map((s) => s.meta?.id);
      expect(ids.filter((id) => id === 'pair')).toHaveLength(pairs);
      expect(ids.filter((id) => id === 'merge')).toHaveLength(merges);
      checkNoDanglingMarks(trace);
    }
  });

  it('detaches decreased non-root subtrees and melds with the root', () => {
    // Non-root decrease becoming new root.
    const toNewRoot = runOk('pairing-heap.decrease-key', {
      from: SAMPLE,
      key: 19,
      to: 1,
    });
    const ref1 = RefPairingHeap.parse(SAMPLE);
    ref1.decreaseKey(19, 1);
    expect(toNewRoot.after).toBe(ref1.print());
    expect(toNewRoot.document.steps.map((s) => s.meta?.id)).toEqual([
      'decrease',
      'cut',
      'meld',
    ]);
    expect(pairingProblems(heapAt(replay(toNewRoot.document)))).toEqual([]);

    // Non-root decrease that stays >= root (still detaches and melds under root).
    const staysUnder = runOk('pairing-heap.decrease-key', {
      from: SAMPLE,
      key: 24,
      to: 5,
    });
    const ref2 = RefPairingHeap.parse(SAMPLE);
    ref2.decreaseKey(24, 5);
    expect(staysUnder.after).toBe(ref2.print());
    expect(staysUnder.document.steps.map((s) => s.meta?.id)).toEqual([
      'decrease',
      'cut',
      'meld',
    ]);
    expect(pairingProblems(heapAt(replay(staysUnder.document)))).toEqual([]);

    // Root decrease: no cut, no meld.
    const rootDec = runOk('pairing-heap.decrease-key', {
      from: SAMPLE,
      key: 2,
      to: -3,
    });
    const ref3 = RefPairingHeap.parse(SAMPLE);
    ref3.decreaseKey(2, -3);
    expect(rootDec.after).toBe(ref3.print());
    expect(rootDec.document.steps.map((s) => s.meta?.id)).toEqual(['decrease']);

    // Middle sibling with a non-empty subtree: 9(22) sits between 6(19 11) and 4(13).
    const midToRoot = runOk('pairing-heap.decrease-key', {
      from: SAMPLE,
      key: 9,
      to: 1,
    });
    const ref4 = RefPairingHeap.parse(SAMPLE);
    ref4.decreaseKey(9, 1);
    expect(midToRoot.after).toBe(ref4.print());
    expect(midToRoot.after).toContain('1(2(');
    expect(midToRoot.after).toContain('22');
    expect(pairingProblems(heapAt(replay(midToRoot.document)))).toEqual([]);
    checkNoDanglingMarks(replay(midToRoot.document));

    const midStaysUnder = runOk('pairing-heap.decrease-key', {
      from: SAMPLE,
      key: 9,
      to: 5,
    });
    const ref5 = RefPairingHeap.parse(SAMPLE);
    ref5.decreaseKey(9, 5);
    expect(midStaysUnder.after).toBe(ref5.print());
    expect(midStaysUnder.after).toMatch(/^2\(5\(22\)/);
    expect(pairingProblems(heapAt(replay(midStaysUnder.document)))).toEqual([]);
    checkNoDanglingMarks(replay(midStaysUnder.document));
  });

  it('handles equal keys with deterministic tie-breaking and multiple unions', () => {
    const ops = [
      { op: 'insert', key: 5 },
      { op: 'insert', key: 5 },
      { op: 'union', with: '5(5 8)' },
      { op: 'union', with: '2(5)' },
      { op: 'extract-min' },
      { op: 'extract-min' },
      { op: 'decrease-key', key: 8, to: 5 },
    ] as const;
    const from = [5, 5, 5];
    const run = runOk('pairing-heap', { from, ops });
    const ref = RefPairingHeap.fromKeys(from);
    const expected: (number | null)[] = [];
    for (const c of ops) {
      if (c.op === 'insert') {
        ref.insert(c.key);
        expected.push(null);
      } else if (c.op === 'union') {
        ref.union(RefPairingHeap.parse(c.with));
        expected.push(null);
      } else if (c.op === 'extract-min') {
        expected.push(ref.extractMin());
      } else {
        ref.decreaseKey(c.key, c.to);
        expected.push(null);
      }
    }
    expect(run.results).toEqual(expected);
    expect(run.after).toBe(ref.print());
    const trace = replay(run.document);
    expect(pairingProblems(heapAt(trace))).toEqual([]);
    expect(stateOf(trace, 'H2', 'tree').data.nodes).toEqual([]);
    checkNoDanglingMarks(trace, 'H');
    checkNoDanglingMarks(trace, 'H2');
    checkOperations(
      'pairing-heap',
      from,
      ops,
      (tr, frame) => drawnPairingHeap(heapAt(tr, frame)),
      RefPairingHeap.fromKeys(from).print(),
    );
  });

  it('refuses invalid operations and malformed inputs', () => {
    const msg = (id: string, input: object) => runError(id, input).message;
    expect(msg('pairing-heap.extract-min', { from: '' })).toMatch(/empty/);
    expect(
      msg('pairing-heap.decrease-key', { from: SAMPLE, key: 19, to: 19 }),
    ).toMatch(/smaller key/);
    expect(
      msg('pairing-heap.decrease-key', { from: SAMPLE, key: 19, to: 30 }),
    ).toMatch(/smaller key/);
    expect(
      msg('pairing-heap.decrease-key', { from: SAMPLE, key: 99, to: 1 }),
    ).toMatch(/does not hold 99/);
    // Multiple roots in explicit tree notation.
    expect(msg('pairing-heap.insert', { from: '3 5', key: 1 })).toMatch(
      /single tree, not 2 roots/,
    );
    // Heap-order violation.
    expect(msg('pairing-heap.insert', { from: '5(3)', key: 1 })).toMatch(
      /below 5/,
    );
    // Syntax errors.
    expect(msg('pairing-heap.insert', { from: '5(', key: 1 })).toMatch(
      /not closed/,
    );
    expect(msg('pairing-heap.insert', { from: '5()', key: 1 })).toMatch(
      /no children/,
    );
    expect(msg('pairing-heap.insert', { from: '5)', key: 1 })).toMatch(
      /Unexpected/,
    );
    const deep = `${'1('.repeat(40)}2${')'.repeat(40)}`;
    expect(msg('pairing-heap.insert', { from: deep, key: 0 })).toMatch(
      /nest too deep/,
    );
    // Capacity limits, including early O(1) rejection of oversized flat arrays and explicit trees.
    const full = Array.from({ length: 32 }, (_, i) => i);
    expect(msg('pairing-heap.insert', { from: full, key: 99 })).toMatch(
      /at most 32/,
    );
    expect(
      msg('pairing-heap.insert', {
        from: Array.from({ length: 33 }, (_, i) => i),
        key: 99,
      }),
    ).toMatch(/at most 32/);
    const huge = Array<number>(3000).fill(1);
    expect(() => buildHeap(huge)).toThrow(/at most 32/);
    expect(msg('pairing-heap.extract-min', { from: huge })).toMatch(
      /at most 32/,
    );
    expect(msg('pairing-heap.union', { from: [1], with: huge })).toMatch(
      /at most 32/,
    );
    expect(
      msg('pairing-heap.extract-min', {
        from: [{ key: 1, children: Array<number>(3000).fill(2) }],
      }),
    ).toMatch(/at most 32/);
    expect(
      msg('pairing-heap.union', {
        from: Array.from({ length: 20 }, (_, i) => i),
        with: Array.from({ length: 13 }, (_, i) => i + 100),
      }),
    ).toMatch(/at most 32/);
    expect(
      runError('pairing-heap.insert', { from: [], key: Number.NaN }),
    ).toMatchObject({ code: 'INVALID_SHAPE', path: '$.input.key' });
    expect(runError('pairing-heap', { from: [], ops: [] })).toMatchObject({
      code: 'INVALID_SHAPE',
      path: '$.input.ops',
    });
  });

  it('rejects deeply nested JSON trees, oversized Proxy arrays in O(1), and oversized forest strings', () => {
    // Deeply nested JSON tree (3000 levels): must return structured diagnostic without stack overflow.
    let deepTree: Record<string, unknown> = { key: 1 };
    for (let i = 0; i < 3000; i++) deepTree = { key: 1, children: [deepTree] };
    expect(
      runError('pairing-heap.extract-min', { from: [deepTree] }).message,
    ).toMatch(/at most 32/);
    expect(
      runError('pairing-heap.union', { from: [1], with: [deepTree] }).message,
    ).toMatch(/at most 32/);
    expect(
      runError('pairing-heap', {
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
      runError('pairing-heap.extract-min', { from: pFrom.proxy }).message,
    ).toMatch(/at most 32/);
    expect(pFrom.reads()).toBe(0);

    const pWith = makeProxy(Array<number>(3000).fill(1));
    expect(
      runError('pairing-heap.union', { from: [1], with: pWith.proxy }).message,
    ).toMatch(/at most 32/);
    expect(pWith.reads()).toBe(0);

    const pSeqWith = makeProxy(Array<number>(3000).fill(1));
    expect(
      runError('pairing-heap', {
        from: [1],
        ops: [{ op: 'union', with: pSeqWith.proxy }],
      }).message,
    ).toMatch(/at most 32/);
    expect(pSeqWith.reads()).toBe(0);

    const pRoots = makeProxy(Array.from({ length: 3000 }, () => ({ key: 1 })));
    expect(
      runError('pairing-heap.extract-min', { from: pRoots.proxy }).message,
    ).toMatch(/at most 32/);
    expect(pRoots.reads()).toBe(0);

    const pChildren = makeProxy(Array<number>(3000).fill(2));
    expect(
      runError('pairing-heap.extract-min', {
        from: [{ key: 1, children: pChildren.proxy }],
      }).message,
    ).toMatch(/at most 32/);
    expect(pChildren.reads()).toBe(0);

    // Cyclic JSON object: must return structured diagnostic without stack overflow.
    const cyclic: Record<string, unknown> = { key: 1, children: [] };
    (cyclic['children'] as unknown[]).push(cyclic);
    expect(
      runError('pairing-heap.extract-min', { from: [cyclic] }).message,
    ).toMatch(/at most 32/);

    // Oversized forest strings: fail on size limit before scanning trailing invalid tokens.
    const overWithOops = `${'1 '.repeat(33)}oops`;
    expect(() => parseForest(overWithOops)).toThrow(/at most 32/);
    expect(
      runError('pairing-heap.extract-min', { from: overWithOops }).message,
    ).toMatch(/at most 32/);
    expect(
      runError('pairing-heap.union', { from: [1], with: overWithOops }).message,
    ).toMatch(/at most 32/);
    expect(
      runError('pairing-heap.extract-min', { from: '1 '.repeat(1000) }).message,
    ).toMatch(/at most 32/);

    // Whitespace-padded valid 32-node tree exceeding 4096 characters reports text-length limit.
    const valid32 = RefPairingHeap.fromKeys(
      Array.from({ length: 32 }, (_, i) => i),
    ).print();
    const padded = `${' '.repeat(4097 - valid32.length)}${valid32}`;
    expect(padded.length).toBe(4097);
    const paddedErr = runError('pairing-heap.extract-min', {
      from: padded,
    }).message;
    expect(paddedErr).toMatch(/at most 4096 characters/);
    expect(paddedErr).not.toMatch(/32 keys/);
    expect(
      runError('pairing-heap.extract-min', { from: '1 '.repeat(3000) }).message,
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
    const assertHeapSchema = (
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
      'pairing-heap.insert',
      'pairing-heap.extract-min',
      'pairing-heap.union',
      'pairing-heap',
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
        assertHeapSchema(schema, props['from']!);
        if (id === 'pairing-heap.union')
          assertHeapSchema(schema, props['with']!);
        if (id === 'pairing-heap') {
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
          assertHeapSchema(
            schema,
            (
              unionCall['properties'] as Record<string, Record<string, unknown>>
            )['with']!,
          );
        }
      }
    }
  });

  it('executes the Python listings cleanly and verifies prev/child/sibling pointers', () => {
    const insertPy = PAIRING_INSERT.code.python.code;
    const unionPy = PAIRING_UNION.code.python.code;
    const extractPy = PAIRING_EXTRACT_MIN.code.python.code;
    const decreasePy = PAIRING_DECREASE_KEY.code.python.code;

    expect(unionPy).toContain('H2.root = None');
    expect(decreasePy).toContain('x.prev.child is x');
    expect(extractPy).toContain('paired.pop()');

    const harness = [
      'import json',
      'class Node:',
      '    def __init__(self, key):',
      '        self.key = key; self.child = None; self.sibling = None; self.prev = None',
      'class Heap:',
      '    def __init__(self): self.root = None',
      insertPy,
      unionPy,
      extractPy,
      decreasePy,
      'def find(node, key):',
      '    cur = node',
      '    while cur is not None:',
      '        if cur.key == key: return cur',
      '        sub = find(cur.child, key)',
      '        if sub is not None: return sub',
      '        cur = cur.sibling',
      '    return None',
      'def verify_node(n, expected_prev, parent_key):',
      '    if n.prev is not expected_prev: raise RuntimeError(f"bad prev on {n.key}")',
      '    if parent_key is not None and n.key < parent_key: raise RuntimeError("heap order violated")',
      '    c = n.child; prev = n',
      '    while c is not None:',
      '        verify_node(c, prev, n.key)',
      '        prev = c; c = c.sibling',
      'def verify_heap(H):',
      '    if H.root is None: return',
      '    if H.root.sibling is not None: raise RuntimeError("root has sibling")',
      '    verify_node(H.root, None, None)',
      'def fmt(n):',
      '    kids = []; c = n.child',
      '    while c is not None:',
      '        kids.append(fmt(c)); c = c.sibling',
      '    return f"{n.key}({\' \'.join(kids)})" if kids else str(n.key)',
      'def dump(H):',
      '    verify_heap(H)',
      '    return "" if H.root is None else fmt(H.root)',
      'H = Heap()',
      'for k in [8, 4, 13, 9, 22, 6, 19, 11, 15, 24, 2]: insert(H, k)',
      's1 = dump(H)',
      'H2 = Heap()',
      'for k in [5, 14, 8, 21]: insert(H2, k)',
      'union(H, H2)',
      'if H2.root is not None: raise RuntimeError("H2 not emptied")',
      's2 = dump(H)',
      'm1 = extract_min(H)',
      's3 = dump(H)',
      'x1 = find(H.root, 24)',
      'if x1 is None: raise RuntimeError("24 missing")',
      'decrease_key(H, x1, 1)',
      's4 = dump(H)',
      'x2 = find(H.root, 19)',
      'if x2 is None: raise RuntimeError("19 missing")',
      'decrease_key(H, x2, 3)',
      's5 = dump(H)',
      'm2 = extract_min(H)',
      's6 = dump(H)',
      'def build_sample():',
      '    r = Node(2)',
      '    c1 = Node(15); c1a = Node(24); c1.child = c1a; c1a.prev = c1',
      '    c2 = Node(6); c2a = Node(19); c2b = Node(11); c2.child = c2a; c2a.prev = c2; c2a.sibling = c2b; c2b.prev = c2a',
      '    c3 = Node(9); c3a = Node(22); c3.child = c3a; c3a.prev = c3',
      '    c4 = Node(4); c4a = Node(13); c4.child = c4a; c4a.prev = c4',
      '    c5 = Node(8)',
      '    r.child = c1; c1.prev = r; c1.sibling = c2; c2.prev = c1; c2.sibling = c3; c3.prev = c2; c3.sibling = c4; c4.prev = c3; c4.sibling = c5; c5.prev = c4',
      '    hs = Heap(); hs.root = r; return hs',
      'H_mid1 = build_sample()',
      'mid1 = find(H_mid1.root, 9)',
      'if mid1 is None or mid1.child is None or mid1.prev is None or mid1.prev.child is mid1 or mid1.sibling is None: raise RuntimeError("expected middle sibling with subtree")',
      'decrease_key(H_mid1, mid1, 1)',
      's7 = dump(H_mid1)',
      'H_mid2 = build_sample()',
      'mid2 = find(H_mid2.root, 9)',
      'if mid2 is None or mid2.child is None or mid2.prev is None or mid2.prev.child is mid2 or mid2.sibling is None: raise RuntimeError("expected middle sibling with subtree")',
      'decrease_key(H_mid2, mid2, 5)',
      's8 = dump(H_mid2)',
      'H7 = Heap()',
      'r7 = Node(1)',
      'c7 = [Node(k) for k in [12, 4, 9, 3, 7, 5, 11]]',
      'r7.child = c7[0]; c7[0].prev = r7',
      'for i in range(len(c7) - 1): c7[i].sibling = c7[i + 1]; c7[i + 1].prev = c7[i]',
      'H7.root = r7',
      'n7 = 0; p7 = H7.root.child',
      'while p7 is not None: n7 += 1; p7 = p7.sibling',
      'if n7 != 7: raise RuntimeError(f"expected 7 children, got {n7}")',
      'm7 = extract_min(H7)',
      's9 = dump(H7)',
      'print(json.dumps([s1, s2, m1.key, s3, s4, s5, m2.key, s6, s7, s8, m7.key, s9]))',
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
    const [s1, s2, m1Key, s3, s4, s5, m2Key, s6, s7, s8, m7Key, s9] =
      JSON.parse(py.stdout) as [
        string,
        string,
        number,
        string,
        string,
        string,
        number,
        string,
        string,
        string,
        number,
        string,
      ];
    const base = [8, 4, 13, 9, 22, 6, 19, 11, 15, 24, 2];
    const r1 = runOk('pairing-heap.insert', {
      from: base.slice(0, -1),
      key: base.at(-1)!,
    });
    expect(s1).toBe(r1.after);
    const r2 = runOk('pairing-heap.union', {
      from: s1,
      with: [5, 14, 8, 21],
    });
    expect(s2).toBe(r2.after);
    const r3 = runOk('pairing-heap.extract-min', { from: s2 });
    expect(m1Key).toBe(r3.results[0]);
    expect(s3).toBe(r3.after);
    const r4 = runOk('pairing-heap.decrease-key', {
      from: s3,
      key: 24,
      to: 1,
    });
    expect(s4).toBe(r4.after);
    const r5 = runOk('pairing-heap.decrease-key', {
      from: s4,
      key: 19,
      to: 3,
    });
    expect(s5).toBe(r5.after);
    const r6 = runOk('pairing-heap.extract-min', { from: s5 });
    expect(m2Key).toBe(r6.results[0]);
    expect(s6).toBe(r6.after);
    const r7 = runOk('pairing-heap.decrease-key', {
      from: SAMPLE,
      key: 9,
      to: 1,
    });
    expect(s7).toBe(r7.after);
    const r8 = runOk('pairing-heap.decrease-key', {
      from: SAMPLE,
      key: 9,
      to: 5,
    });
    expect(s8).toBe(r8.after);
    const r9 = runOk('pairing-heap.extract-min', {
      from: '1(12 4 9 3 7 5 11)',
    });
    expect(m7Key).toBe(r9.results[0]);
    expect(s9).toBe(r9.after);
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
          const ref = RefPairingHeap.fromKeys(initKeys);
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
              const other = RefPairingHeap.fromKeys(c.keys);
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
              const to = k - c.by;
              ref.decreaseKey(k, to);
              ops.push({ op: 'decrease-key', key: k, to });
              expected.push(null);
            }
          }
          if (ops.length === 0) return;
          const fromParsed = parseForest(fromStr);
          const { document, results, after } = runOk('pairing-heap', {
            from: fromParsed,
            ops,
          });
          expect(results).toEqual(expected);
          expect(after).toBe(ref.print());
          const trace = replay(document);
          expect(drawnPairingHeap(heapAt(trace))).toBe(ref.print());
          for (const { start } of (trace.visualization.sections ?? []).slice(1))
            expect(pairingProblems(heapAt(trace, start))).toEqual([]);
          expect(pairingProblems(heapAt(trace))).toEqual([]);
          checkNoDanglingMarks(trace, 'H');
          checkOperations(
            'pairing-heap',
            fromParsed,
            ops,
            (tr, frame) => drawnPairingHeap(heapAt(tr, frame)),
            fromStr,
          );
        },
      ),
      fuzz,
    );
  });
});
