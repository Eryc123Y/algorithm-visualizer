/**
 * B+ trees (ADR 0046) against an independent reference: the ADR's cases
 * step by step, search and range results, the exact tree after each
 * operation of random runs, the leaf chain and the B+ tree invariants in
 * every drawn frame, refusals of bad input (safe integers, `-0`, bounded
 * text and arrays read in O(1)), the JSON Schema of every module, marks
 * that never outlive what they name, Chinese narrations, and the emitted
 * Python run as it stands in `python3 -I` and `python3 -I -O`.
 */
import { spawnSync } from 'node:child_process';

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { leavesInOrder, type BTreeState, type Trace } from '@algomotion/core';

import { findAlgorithm } from '../src/index.ts';
import { MAX_TEXT, parseTree } from '../src/structures/b-plus-tree/notation.ts';
import { bPlusProblems, drawn, RefBPlusTree } from './b-plus-tree-reference.ts';
import {
  checkOperations,
  fuzz,
  replay,
  runError,
  runOk,
  stateOf,
} from './helpers.ts';

const treeOf = (trace: Trace, frame?: number) =>
  stateOf(trace, 'T', 'btree', frame);

/** Step names, without the listing prefix a sequence gives anchors. */
const names = (trace: Trace) =>
  trace.visualization.steps.map((s) => s.meta?.id ?? s.meta?.at ?? '');

/** Marks that name something no longer in the tree, or outlive their step. */
function markProblems(s: BTreeState): string[] {
  const nodes = new Set(s.data.nodes.map((n) => n.id));
  const keys = new Set(s.data.nodes.flatMap((n) => n.keys.map((k) => k.id)));
  const problems: string[] = [];
  for (const k of [...s.marks.keys, ...s.marks.settled])
    if (!keys.has(k)) problems.push(`a mark names the gone key ${k}`);
  for (const n of [
    ...s.marks.nodes,
    ...(s.marks.links ?? []),
    ...Object.values(s.marks.pointers),
    ...Object.keys(s.marks.notes),
  ])
    if (!nodes.has(n)) problems.push(`a mark names the gone node ${n}`);
  for (const name of Object.keys(s.marks.pointers))
    if (name !== 'x') problems.push(`an unexpected pointer ${name}`);
  return problems;
}

/** Checks every frame of a trace: shape, invariants and marks. */
function checkFrames(trace: Trace, t: number): void {
  const steps = names(trace);
  const starts = new Set(
    (trace.visualization.sections ?? []).map((s) => s.start),
  );
  for (let f = 0; f <= trace.length; f++) {
    const s = treeOf(trace, f);
    expect(markProblems(s), `frame ${f}`).toEqual([]);
    // Highlighted links last one step, the step that follows a link, so
    // none is left at the start of the next operation.
    if (s.marks.links !== undefined)
      expect(steps[f - 1], `frame ${f} links`).toMatch(/next$/);
    if (starts.has(f - 1))
      expect(
        s.marks.links,
        `frame ${f} links at a section start`,
      ).toBeUndefined();
  }
  // Between operations the tree is a B+ tree.
  for (const start of [0, ...starts].filter((x) => x > 0))
    expect(bPlusProblems(treeOf(trace, start), t)).toEqual([]);
  expect(bPlusProblems(treeOf(trace), t)).toEqual([]);
}

/** The pointer `x` an operation leaves is cleared by the next one's first step. */
function checkPointerHandOff(trace: Trace): void {
  const sections = trace.visualization.sections ?? [];
  for (const { start } of sections.slice(1)) {
    const before = treeOf(trace, start);
    const after = treeOf(trace, start + 1);
    const first = trace.visualization.steps[start]!
      .actions as readonly Readonly<Record<string, unknown>>[];
    const set = first.some(
      (a) => a['type'] === 'pointer' && a['name'] === 'x' && a['node'] !== null,
    );
    const cleared = first.some(
      (a) => a['type'] === 'pointer' && a['name'] === 'x' && a['node'] === null,
    );
    if (before.marks.pointers['x'] !== undefined)
      expect(cleared || set).toBe(true);
    if (!set) expect(after.marks.pointers['x']).toBeUndefined();
  }
}

const ADR = '[30] ([10 20 25] [30 40])';

describe('b-plus-tree', () => {
  it('declares a tree with leaf links, in a document of protocol 1.1', () => {
    const { document } = runOk('b-plus-tree.search', { from: ADR, key: 25 });
    expect(document.version).toBe('1.1');
    expect(document.structures['T']).toMatchObject({
      kind: 'btree',
      leafLinks: true,
      root: 'n0',
    });
    // Nodes n…, leaf keys k… and separators s…, in the notation's order.
    const trace = replay(document);
    expect(treeOf(trace, 0).data.nodes.map((n) => n.id)).toEqual([
      'n0',
      'n1',
      'n2',
    ]);
    expect(treeOf(trace, 0).data.nodes[0]!.keys.map((k) => k.id)).toEqual([
      's0',
    ]);
    expect(treeOf(trace, 0).data.nodes[1]!.keys.map((k) => k.id)).toEqual([
      'k0',
      'k1',
      'k2',
    ]);
  });

  it('splits a full leaf with a copy, and a full root leaf under a new root', () => {
    const { document, after } = runOk('b-plus-tree.insert', {
      from: { t: 2, tree: ADR },
      key: 22,
    });
    expect((after as { tree: string }).tree).toBe(
      '[20 30] ([10] [20 22 25] [30 40])',
    );
    const trace = replay(document);
    expect(names(trace)).toEqual(['split-leaf', 'down', 'leaf']);
    // The copy is a new separator; 20 itself stays in the new leaf.
    const root = treeOf(trace).data.nodes.find((n) => n.id === 'n0')!;
    expect(root.keys.map((k) => [k.id, k.value])).toEqual([
      ['s1', 20],
      ['s0', 30],
    ]);
    const grown = runOk('b-plus-tree.insert', {
      from: { t: 2, keys: [10, 20, 30] },
      key: 40,
    });
    expect(names(replay(grown.document))).toEqual(['grow', 'down', 'leaf']);
    expect((grown.after as { tree: string }).tree).toBe(
      '[20] ([10] [20 30 40])',
    );
    const present = runOk('b-plus-tree.insert', { from: ADR, key: 25 });
    expect(names(replay(present.document))).toEqual(['present']);
  });

  it('splits a full inner node as a B-tree does', () => {
    const { document, after } = runOk('b-plus-tree.insert', {
      from: {
        t: 2,
        tree: '[20 40 60] ([10] [20] [40] [60 70])',
      },
      key: 80,
    });
    expect(names(replay(document))).toEqual(['grow', 'down', 'down', 'leaf']);
    expect((after as { tree: string }).tree).toBe(
      '[40] ([20] ([10] [20]) [60] ([40] [60 70 80]))',
    );
    const deeper = runOk('b-plus-tree.insert', {
      from: {
        t: 2,
        tree: '[50] ([20 30 40] ([10] [20] [30] [40 45]) [60] ([50] [60]))',
      },
      key: 46,
    });
    expect(names(replay(deeper.document))).toContain('split');
    expect((deeper.after as { tree: string }).tree).toBe(
      '[30 50] ([20] ([10] [20]) [40] ([30] [40 45 46]) [60] ([50] [60]))',
    );
  });

  it('deletes through a leaf borrow from each side, a leaf merge and a shrink', () => {
    const cases: [string, number, string, string[]][] = [
      // Borrow from the left: 25 moves over, the separator becomes 25.
      ['[30] ([10 20 25] [30])', 30, '[25] ([10 20] [25])', ['borrow-leaf']],
      // Borrow from the right: 30 moves over, the separator becomes 40.
      ['[30] ([10] [30 40 50])', 10, '[40] ([30] [40 50])', ['borrow-leaf']],
      // Merge two leaves and drop their separator; the root shrinks.
      ['[30] ([10] [30])', 30, '[10]', ['merge-leaves', 'shrink', 'remove']],
      // Merge with the left sibling when the child is the last one.
      [
        '[20 30] ([10] [20] [30])',
        30,
        '[20] ([10] [20])',
        ['merge-leaves', 'remove'],
      ],
      // Inner nodes merge and borrow as in a B-tree.
      [
        '[40] ([20] ([10] [20 30]) [60] ([40 50] [60 70 80]))',
        10,
        '[30 40 60] ([20] [30] [40 50] [60 70 80])',
        ['merge', 'shrink', 'borrow-leaf', 'remove'],
      ],
      [
        '[40] ([20] ([10] [20]) [60 80] ([40] [60] [80 90]))',
        10,
        '[60] ([40] ([20] [40]) [80] ([60] [80 90]))',
        ['borrow', 'merge-leaves', 'remove'],
      ],
      ['[30] ([10 20] [30 40])', 15, '[30] ([10 20] [30 40])', ['missing']],
    ];
    for (const [tree, key, expected, steps] of cases) {
      const { document, after } = runOk('b-plus-tree.delete', {
        from: { t: 2, tree },
        key,
      });
      const got = names(replay(document));
      expect((after as { tree: string }).tree, `${tree} − ${key}`).toBe(
        expected,
      );
      for (const step of steps) expect(got, `${tree} − ${key}`).toContain(step);
    }
  });

  it('keeps a separator equal to a deleted key, and says so', () => {
    const { document, after } = runOk('b-plus-tree.delete', {
      from: { t: 2, tree: '[30] ([10 20] [30 40])' },
      key: 30,
    });
    expect((after as { tree: string }).tree).toBe('[30] ([10 20] [40])');
    const narration = document.steps.at(-1)!.meta!.narration as string;
    expect(narration).toMatch(/separator 30 above stays/);
  });

  it('searches and range-searches along the leaf chain', () => {
    const from = { t: 2, tree: '[30 50] ([10 20] [30 40] [50 60 70])' };
    expect(runOk('b-plus-tree.search', { from, key: 40 }).results).toEqual([
      true,
    ]);
    expect(runOk('b-plus-tree.search', { from, key: 45 }).results).toEqual([
      false,
    ]);
    const range = runOk('b-plus-tree.range-search', { from, lo: 15, hi: 55 });
    expect(range.results).toEqual([[20, 30, 40, 50]]);
    const trace = replay(range.document);
    expect(names(trace)).toEqual([
      'down',
      'leaf',
      'report',
      'next',
      'report',
      'next',
      'report',
      'done',
    ]);
    // Each `next` step highlights the link it follows, and only then.
    const links = Array.from(
      { length: trace.length },
      (_, k) => treeOf(trace, k + 1).marks.links ?? [],
    );
    expect(links).toEqual([[], [], [], ['n1'], [], ['n2'], [], []]);
    // To the end of the chain, and an empty range.
    expect(
      runOk('b-plus-tree.range-search', { from, lo: 35, hi: 99 }).results,
    ).toEqual([[40, 50, 60, 70]]);
    expect(
      runOk('b-plus-tree.range-search', { from, lo: 41, hi: 49 }).results,
    ).toEqual([[]]);
    expect(
      runOk('b-plus-tree.range-search', {
        from: { t: 2, keys: [] },
        lo: 1,
        hi: 2,
      }).results,
    ).toEqual([[]]);
  });

  it('refuses what a B+ tree cannot be or do', () => {
    const msg = (input: object) =>
      runError('b-plus-tree.insert', { key: 1, ...input }).message;
    expect(msg({ from: { t: 3, tree: '[30] ([10] [30 40])' } })).toMatch(
      /at least t − 1 = 2/,
    );
    expect(msg({ from: { t: 2, tree: '[30] ([1 2 3 4] [30 40])' } })).toMatch(
      /at most 2t − 1 = 3/,
    );
    expect(msg({ from: { t: 2, tree: '[30] ([10] [30] [40])' } })).toMatch(
      /needs 2/,
    );
    expect(
      msg({ from: { t: 2, tree: '[30] ([10] [30] ([31] [32]))' } }),
    ).toMatch(/needs 2|one depth/);
    expect(
      msg({ from: { t: 2, tree: '[20] ([10] ([5] [10]) [30])' } }),
    ).toMatch(/one depth/);
    expect(msg({ from: { t: 2, tree: '[30] ([10 40] [50 60])' } })).toMatch(
      /not less than the separator 30/,
    );
    expect(msg({ from: { t: 2, tree: '[30] ([10 20] [25 40])' } })).toMatch(
      /less than the separator 30/,
    );
    expect(msg({ from: { t: 2, tree: '[30 20] ([10] [25] [40])' } })).toMatch(
      /strictly increasing/,
    );
    expect(msg({ from: { t: 2, tree: '[30] ([20 10] [30 40])' } })).toMatch(
      /strictly increasing/,
    );
    expect(msg({ from: { t: 2, tree: '[] ([10] [20])' } })).toMatch(/no keys/);
    expect(msg({ from: { t: 6, keys: [] } })).toMatch(/5/);
    expect(msg({ from: '[30] ([A B] [30 40])' })).toMatch(/integer/);
    expect(msg({ from: '[30] ([1.5] [30 40])' })).toMatch(/integer/);
    expect(msg({ from: '[30] ([10 20] [30 40' })).toMatch(/not closed/);
    expect(msg({ from: { t: 2, keys: [10, 10] } })).toMatch(/twice/);
    expect(msg({ from: { t: 2, keys: [10, 20], tree: ADR } })).toMatch(
      /not both/,
    );
    expect(msg({ from: { t: 2, keys: [1.5] } })).toMatch(/int/i);
    expect(
      runError('b-plus-tree.range-search', { from: ADR, lo: 5, hi: 4 }).message,
    ).toMatch(/lo = 5 is greater than hi = 4/);
    // A full tree takes no new key.
    const full = Array.from({ length: 32 }, (_, k) => k);
    expect(msg({ from: { t: 5, keys: full }, key: 99 })).toMatch(/at most 32/);
    expect(msg({ from: { t: 5, keys: [...full, 99] } })).toMatch(/at most 32/);
  });

  it('takes only safe integers, and reads -0 as 0', () => {
    for (const bad of [
      Number.MAX_SAFE_INTEGER + 1,
      Number.MIN_SAFE_INTEGER - 1,
      0.5,
      Number.NaN,
      Infinity,
    ]) {
      expect(() =>
        runError('b-plus-tree.search', { from: ADR, key: bad }),
      ).not.toThrow();
      expect(() =>
        runError('b-plus-tree', {
          from: { t: 2, keys: [bad] },
          ops: [{ op: 'search', key: 1 }],
        }),
      ).not.toThrow();
    }
    expect(
      runError('b-plus-tree.insert', { from: '10 9007199254740992', key: 1 })
        .message,
    ).toMatch(/9007199254740992.*safe integer/);
    const big = runOk('b-plus-tree.insert', {
      from: { t: 2, keys: [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER] },
      key: 0,
    });
    expect((big.after as { tree: string }).tree).toBe(
      `[${Number.MIN_SAFE_INTEGER} 0 ${Number.MAX_SAFE_INTEGER}]`,
    );
    // -0 is 0 in the declaration, the narration, the result and `after`.
    const zero = runOk('b-plus-tree', {
      from: { t: 2, keys: [-0, 5] },
      ops: [
        { op: 'search', key: -0 },
        { op: 'range-search', lo: -0, hi: 0 },
        { op: 'insert', key: -0 },
      ],
    });
    expect(zero.results).toEqual([true, [0], null]);
    expect(Object.is((zero.results[1] as number[])[0], 0)).toBe(true);
    const texts = [
      zero.document.title ?? '',
      ...zero.document.steps.map((st) => String(st.meta?.narration ?? '')),
    ].join('\n');
    expect(texts).not.toMatch(/(?<![\w-])-0\b/);
    const values = (doc: typeof zero.document) =>
      (
        doc.structures['T'] as { nodes: { keys: { value: number }[] }[] }
      ).nodes.flatMap((n) => n.keys.map((k) => k.value));
    expect(values(zero.document).some((v) => Object.is(v, -0))).toBe(false);
    expect((zero.after as { tree: string }).tree).toBe('[0 5]');
    const text = runOk('b-plus-tree.search', { from: '-0 3', key: 3 });
    expect(values(text.document).some((v) => Object.is(v, -0))).toBe(false);
    const tree = runOk('b-plus-tree.search', {
      from: { t: 2, tree: '[3] ([-0] [3])' },
      key: 3,
    });
    expect(values(tree.document).some((v) => Object.is(v, -0))).toBe(false);
  });

  it('bounds text and arrays, reading no element of an oversized array', () => {
    const proxied = (length: number) => {
      let reads = 0;
      const proxy = new Proxy(
        Array.from({ length }, (_, k) => k),
        {
          get(target, prop, receiver) {
            if (typeof prop === 'string' && /^\d+$/.test(prop)) reads++;
            return Reflect.get(target, prop, receiver);
          },
        },
      );
      return { proxy, reads: () => reads };
    };
    for (const [id, args] of [
      ['b-plus-tree.search', { key: 1 }],
      ['b-plus-tree.range-search', { lo: 1, hi: 2 }],
      ['b-plus-tree.insert', { key: 1 }],
      ['b-plus-tree.delete', { key: 1 }],
      ['b-plus-tree', { ops: [{ op: 'search', key: 1 }] }],
    ] as const) {
      for (const from of ['keys', 'object'] as const) {
        const p = proxied(5000);
        const input = from === 'keys' ? p.proxy : { t: 2, keys: p.proxy };
        expect(runError(id, { from: input, ...args }).message).toMatch(
          /at most 32 keys/,
        );
        expect(p.reads(), `${id} ${from}`).toBe(0);
      }
    }
    // Text: 4,096 characters at most, said truthfully.
    const padded = `${' '.repeat(MAX_TEXT - 1)}10`;
    expect(padded.length).toBe(MAX_TEXT + 1);
    const long = runError('b-plus-tree.search', { from: padded, key: 1 });
    expect(long.message).toMatch(/at most 4096 characters/);
    expect(long.message).not.toMatch(/32 keys/);
    const longTree = `[30] ([10] [30])${' '.repeat(MAX_TEXT)}`;
    expect(
      runError('b-plus-tree.search', { from: { t: 2, tree: longTree }, key: 1 })
        .message,
    ).toMatch(/at most 4096 characters/);
    expect(() => parseTree(longTree)).toThrow(/at most 4096 characters/);
    // A key list stops at its 33rd key, before a bad token after it.
    const many = `${Array.from({ length: 33 }, (_, k) => k).join(' ')} x`;
    expect(
      runError('b-plus-tree.search', { from: many, key: 1 }).message,
    ).toMatch(/at most 32 keys/);
  });

  it('exports Draft 2020-12 JSON Schema with integer keys, bounded text and resolvable refs', () => {
    const resolve = (root: Record<string, unknown>, ref: string) => {
      expect(ref.startsWith('#/'), ref).toBe(true);
      let at: unknown = root;
      for (const seg of ref.slice(2).split('/')) {
        expect(at !== null && typeof at === 'object' && seg in at, ref).toBe(
          true,
        );
        at = (at as Record<string, unknown>)[seg];
      }
    };
    const nodes = (root: unknown): Record<string, unknown>[] => {
      const out: Record<string, unknown>[] = [];
      const seen = new Set<unknown>();
      const walk = (n: unknown) => {
        if (n === null || typeof n !== 'object' || seen.has(n)) return;
        seen.add(n);
        if (Array.isArray(n)) return n.forEach(walk);
        out.push(n as Record<string, unknown>);
        Object.values(n).forEach(walk);
      };
      walk(root);
      return out;
    };
    const integer = {
      type: 'integer',
      minimum: Number.MIN_SAFE_INTEGER,
      maximum: Number.MAX_SAFE_INTEGER,
    };
    for (const id of [
      'b-plus-tree.search',
      'b-plus-tree.range-search',
      'b-plus-tree.insert',
      'b-plus-tree.delete',
      'b-plus-tree',
    ]) {
      for (const opts of [
        { target: 'draft-2020-12' as const, io: 'input' as const },
        { io: 'input' as const },
      ]) {
        const schema = z.toJSONSchema(findAlgorithm(id)!.input, opts) as Record<
          string,
          unknown
        >;
        const all = nodes(schema);
        for (const n of all)
          if (typeof n['$ref'] === 'string') resolve(schema, n['$ref']);
        // Every array has a non-empty item schema.
        for (const n of all.filter((n) => n['type'] === 'array'))
          expect(Object.keys(n['items'] as object).length, id).toBeGreaterThan(
            0,
          );
        // Every string is bounded: the notations at 4,096 characters.
        const strings = all.filter(
          (n) => n['type'] === 'string' && n['maxLength'] !== undefined,
        );
        expect(strings.map((n) => n['maxLength'])).toContain(MAX_TEXT);
        // The keys of a list are safe integers, at most 32.
        const keyArrays = all.filter(
          (n) =>
            n['type'] === 'array' &&
            (n['items'] as Record<string, unknown>)['type'] === 'integer',
        );
        expect(keyArrays.length, id).toBeGreaterThan(0);
        for (const a of keyArrays) {
          expect(a['maxItems']).toBe(32);
          expect(a['items']).toMatchObject(integer);
        }
        const props = schema['properties'] as Record<string, unknown>;
        for (const arg of ['key', 'lo', 'hi'])
          if (props[arg] !== undefined)
            expect(props[arg]).toMatchObject(integer);
      }
    }
  });

  it('writes Chinese narrations with the terms of the Chinese CLRS', () => {
    const runs = [
      runOk(
        'b-plus-tree',
        {
          from: { t: 2, keys: [10, 20, 30] },
          ops: [
            { op: 'insert', key: 40 },
            { op: 'insert', key: 50 },
            { op: 'range-search', lo: 15, hi: 45 },
            { op: 'delete', key: 10 },
            { op: 'search', key: 40 },
            { op: 'search', key: 41 },
          ],
        },
        'zh',
      ),
      runOk(
        'b-plus-tree.delete',
        {
          from: {
            t: 2,
            tree: '[40] ([20] ([10] [20 30]) [60] ([40 50] [60 70 80]))',
          },
          key: 10,
        },
        'zh',
      ),
      runOk(
        'b-plus-tree.delete',
        {
          from: {
            t: 2,
            tree: '[40] ([20] ([10] [20]) [60 80] ([40] [60] [80 90]))',
          },
          key: 10,
        },
        'zh',
      ),
    ];
    const text = runs
      .flatMap((r) => r.document.steps.map((s) => s.meta?.narration ?? ''))
      .join('\n');
    expect(text).not.toMatch(/[A-Za-z]{2,}/);
    for (const term of [
      '叶子',
      '分隔关键字',
      '叶子链表',
      '分裂',
      '合并',
      '借',
      '关键字',
    ])
      expect(text, term).toContain(term);
    expect(runs[0]!.document.title).toContain('B+ 树');
    expect(runs[0]!.document.title).toMatch(/范围查找/);
  });

  it('reaches every step name, and keeps marks to what they name', () => {
    const seen = new Set<string>();
    const pick = fc.sample(
      fc.tuple(
        fc.integer({ min: 2, max: 3 }),
        fc.uniqueArray(fc.integer({ min: 0, max: 40 }), { maxLength: 24 }),
        fc.array(
          fc.record({
            op: fc.constantFrom('insert', 'delete', 'search', 'range-search'),
            key: fc.integer({ min: 0, max: 40 }),
            span: fc.integer({ min: 0, max: 20 }),
          }),
          { minLength: 1, maxLength: 8 },
        ),
      ),
      { numRuns: 120, seed: 46 },
    );
    type Run = [number, number[], Record<string, unknown>[]];
    // Random runs, and one that deletes a tree down to nothing.
    const runs: Run[] = [
      ...pick.map(([t, keys, calls]): Run => [
        t,
        keys,
        calls.map(({ op, key, span }) =>
          op === 'range-search' ? { op, lo: key, hi: key + span } : { op, key },
        ),
      ]),
      [
        2,
        [1, 2, 3, 4, 5, 6, 7, 8],
        [1, 2, 3, 4, 5, 6, 7, 8].map((key) => ({ op: 'delete', key })),
      ],
    ];
    for (const [t, keys, ops] of runs) {
      const trace = replay(
        runOk('b-plus-tree', { from: { t, keys }, ops }).document,
      );
      for (const n of names(trace))
        seen.add(n.replace(/^(search|range-search|insert|delete)-/, ''));
      checkFrames(trace, t);
      checkPointerHandOff(trace);
    }
    expect([...seen].sort()).toEqual(
      [
        'borrow',
        'borrow-leaf',
        'done',
        'down',
        'found',
        'grow',
        'leaf',
        'merge',
        'merge-leaves',
        'missing',
        'next',
        'present',
        'remove',
        'report',
        'shrink',
        'split',
        'split-leaf',
      ].sort(),
    );
  });

  it('never leaves a settled mark on a key that is gone', () => {
    const { document } = runOk('b-plus-tree', {
      from: { t: 2, tree: '[30] ([10 20] [30 40])' },
      ops: [
        { op: 'range-search', lo: 10, hi: 40 },
        { op: 'delete', key: 20 },
        { op: 'delete', key: 30 },
        { op: 'delete', key: 10 },
        { op: 'search', key: 40 },
      ],
    });
    const trace = replay(document);
    for (let f = 0; f <= trace.length; f++)
      expect(markProblems(treeOf(trace, f)), `frame ${f}`).toEqual([]);
    expect(treeOf(trace).marks.settled.length).toBeGreaterThan(0);
  });

  it('agrees with the reference on random runs', { timeout: 600_000 }, () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 5 }),
        // At most 24 keys and 8 operations, so a tree never passes 32 keys.
        fc.uniqueArray(fc.integer({ min: -30, max: 60 }), { maxLength: 24 }),
        fc.array(
          fc.record({
            op: fc.constantFrom('insert', 'delete', 'search', 'range-search'),
            key: fc.integer({ min: -30, max: 60 }),
            span: fc.integer({ min: 0, max: 40 }),
          }),
          { minLength: 1, maxLength: 8 },
        ),
        (t, keys, calls) => {
          const ref = new RefBPlusTree(t);
          for (const k of keys) ref.insert(k);
          const start = ref.print();
          const ops = calls.map(({ op, key, span }) =>
            op === 'range-search'
              ? { op, lo: key, hi: key + span }
              : { op, key },
          );
          const snapshots: string[] = [];
          const expected = calls.map(({ op, key, span }) => {
            const result =
              op === 'search'
                ? ref.has(key)
                : op === 'range-search'
                  ? ref.range(key, key + span)
                  : null;
            if (op === 'insert') ref.insert(key);
            if (op === 'delete') ref.delete(key);
            snapshots.push(ref.print());
            return result;
          });
          const { document, results, after } = runOk('b-plus-tree', {
            from: { t, keys },
            ops,
          });
          expect(results).toEqual(expected);
          expect((after as { tree: string }).tree).toBe(ref.print());
          const trace = replay(document);
          const sections = trace.visualization.sections ?? [];
          expect(sections).toHaveLength(ops.length);
          sections.slice(1).forEach(({ start: s }, k) => {
            expect(drawn(treeOf(trace, s))).toBe(snapshots[k]);
          });
          expect(drawn(treeOf(trace))).toBe(ref.print());
          const chain = leavesInOrder(treeOf(trace).data).flatMap((id) =>
            treeOf(trace)
              .data.nodes.find((n) => n.id === id)!
              .keys.map((k) => k.value),
          );
          expect(chain).toEqual(ref.chain());
          checkFrames(trace, t);
          checkOperations(
            'b-plus-tree',
            { t, keys },
            ops,
            (tr, frame) => drawn(treeOf(tr, frame)),
            start,
          );
        },
      ),
      fuzz,
    );
  });
});

describe('b-plus-tree Python', () => {
  const HARNESS = [
    'import json',
    'class HNode:',
    '    def __init__(self, keys, c):',
    '        self.keys = keys',
    '        self.c = c',
    '        self.next = None',
    'class HTree:',
    '    def __init__(self, root, t):',
    '        self.root = root',
    '        self.t = t',
    'def build(shape, t):',
    '    leaves = []',
    '    def make(s):',
    '        n = HNode(list(s["keys"]), [make(k) for k in s.get("children", [])])',
    '        if not n.c:',
    '            leaves.append(n)',
    '        return n',
    '    root = make(shape)',
    '    for a, b in zip(leaves, leaves[1:]):',
    '        a.next = b',
    '    return HTree(root, t)',
    'def show(x):',
    '    keys = "[" + " ".join(str(k) for k in x.keys) + "]"',
    '    if not x.c:',
    '        return keys',
    '    return keys + " (" + " ".join(show(c) for c in x.c) + ")"',
    'def chain(tree):',
    '    x = tree.root',
    '    while x.c:',
    '        x = x.c[0]',
    '    linked = []',
    '    while x is not None:',
    '        linked.append(x)',
    '        x = x.next',
    '    def walk(n):',
    '        return [n] if not n.c else [m for c in n.c for m in walk(c)]',
    '    if [id(m) for m in walk(tree.root)] != [id(m) for m in linked]:',
    '        raise RuntimeError("leaf links do not follow the leaves")',
    '    return [k for m in linked for k in m.keys]',
  ].join('\n');

  type Op =
    | { op: 'search' | 'insert' | 'delete'; key: number }
    | { op: 'range-search'; lo: number; hi: number };

  const callOf = (o: Op): string => {
    switch (o.op) {
      case 'search':
        return `results.append(bplus_search(tree, ${o.key}) is not None)`;
      case 'range-search':
        return `results.append(bplus_range_search(tree, ${o.lo}, ${o.hi}))`;
      case 'insert':
        return `bplus_insert(tree, ${o.key})\nresults.append(None)`;
      case 'delete':
        return `bplus_delete(tree, ${o.key})\nresults.append(None)`;
    }
  };

  const runPy = (flags: readonly string[], script: string): string | null => {
    const py = spawnSync('python3', [...flags, '-c', script], {
      encoding: 'utf8',
    });
    if (py.error !== undefined) {
      const code = (py.error as NodeJS.ErrnoException).code;
      if (code === 'ENOENT' && !process.env['CI']) return null;
      throw py.error;
    }
    expect(py.status, `python3 ${flags.join(' ')}: ${py.stderr}`).toBe(0);
    return py.stdout;
  };

  /** Runs the emitted Python of a run on its starting tree, both ways. */
  function check(id: string, from: { t: number; tree: string }, ops: Op[]) {
    const input =
      id === 'b-plus-tree'
        ? { from, ops }
        : {
            from,
            ...Object.fromEntries(
              Object.entries(ops[0]!).filter(([k]) => k !== 'op'),
            ),
          };
    const run = runOk(id, input);
    const python = run.document.sources!.find(
      (s) => s.language === 'python',
    )!.code;
    const script = [
      HARNESS,
      python,
      `tree = build(json.loads(${JSON.stringify(JSON.stringify(parseTree(from.tree)))}), ${from.t})`,
      'results = []',
      ...ops.map(callOf),
      'print(json.dumps({"tree": show(tree.root), "chain": chain(tree), "results": results}))',
    ].join('\n');
    for (const flags of [['-I'], ['-I', '-O']]) {
      const out = runPy(flags, script);
      if (out === null) return;
      const got = JSON.parse(out) as {
        tree: string;
        chain: number[];
        results: unknown[];
      };
      const after = (run.after as { tree: string }).tree;
      expect(got.tree, `${id} ${flags.join(' ')}`).toBe(after);
      expect(got.results).toEqual(run.results);
      expect(got.chain).toEqual(
        after.match(/\[[^\]]*\](?! \()/g)!.flatMap((leaf) =>
          leaf
            .slice(1, -1)
            .split(' ')
            .filter((x) => x !== '')
            .map(Number),
        ),
      );
    }
  }

  const DEEP = {
    t: 2,
    tree: '[40] ([20] ([10] [20 30]) [60] ([40 50] [60 70 80]))',
  };

  it('runs the emitted standalone search and range search as they stand', () => {
    check('b-plus-tree.search', DEEP, [{ op: 'search', key: 50 }]);
    check('b-plus-tree.search', DEEP, [{ op: 'search', key: 55 }]);
    check('b-plus-tree.range-search', DEEP, [
      { op: 'range-search', lo: 15, hi: 65 },
    ]);
    check('b-plus-tree.range-search', DEEP, [
      { op: 'range-search', lo: 75, hi: 99 },
    ]);
  });

  it('runs the emitted standalone insert and delete as they stand', () => {
    check('b-plus-tree.insert', { t: 2, tree: '[30] ([10 20 25] [30 40])' }, [
      { op: 'insert', key: 22 },
    ]);
    check('b-plus-tree.insert', { t: 2, tree: '[10 20 30]' }, [
      { op: 'insert', key: 40 },
    ]);
    check(
      'b-plus-tree.insert',
      { t: 2, tree: '[20 40 60] ([10] [20] [40] [60 70])' },
      [{ op: 'insert', key: 80 }],
    );
    check('b-plus-tree.delete', DEEP, [{ op: 'delete', key: 10 }]);
    check(
      'b-plus-tree.delete',
      {
        t: 2,
        tree: '[40] ([20] ([10] [20]) [60 80] ([40] [60] [80 90]))',
      },
      [{ op: 'delete', key: 10 }],
    );
    check('b-plus-tree.delete', { t: 2, tree: '[30] ([10 20 25] [30])' }, [
      { op: 'delete', key: 30 },
    ]);
    check('b-plus-tree.delete', { t: 2, tree: '[30] ([10] [30])' }, [
      { op: 'delete', key: 30 },
    ]);
  });

  it('runs the emitted code of a chained sequence as it stands', () => {
    check('b-plus-tree', { t: 2, tree: '[10 20 30]' }, [
      { op: 'insert', key: 40 },
      { op: 'insert', key: 50 },
      { op: 'range-search', lo: 15, hi: 45 },
      { op: 'delete', key: 10 },
      { op: 'search', key: 40 },
      { op: 'delete', key: 50 },
      { op: 'insert', key: 5 },
      { op: 'range-search', lo: 0, hi: 99 },
    ]);
  });

  it('agrees with the module on random sequences', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 4 }),
        fc.uniqueArray(fc.integer({ min: 0, max: 50 }), { maxLength: 20 }),
        fc.array(
          fc.record({
            op: fc.constantFrom('insert', 'delete', 'search', 'range-search'),
            key: fc.integer({ min: 0, max: 50 }),
          }),
          { minLength: 1, maxLength: 8 },
        ),
        (t, keys, calls) => {
          const tree = (
            runOk('b-plus-tree.search', { from: { t, keys }, key: 0 })
              .after as {
              tree: string;
            }
          ).tree;
          const ops: Op[] = calls.map(({ op, key }) =>
            op === 'range-search' ? { op, lo: key, hi: key + 10 } : { op, key },
          );
          if (keys.length + ops.length > 32) return;
          check('b-plus-tree', { t, tree }, ops);
        },
      ),
      { ...fuzz, numRuns: Math.min(fuzz.numRuns, 25) },
    );
  });
});
