/**
 * Tests for the `skipList` kind in `@algomotion/core` (ADR 0047):
 * reducer transitions, error ordering, 1,000-cell capacity boundary,
 * same-step mark pruning, `forwardLinks`, and layout geometry.
 */
import { parseVisualization, SKIP_LIST_HEAD } from '@algomotion/spec';
import { describe, expect, it } from 'vitest';

import {
  compileTrace,
  defaultLayoutOptions,
  forwardLinks,
  layoutTrace,
  reduceSkipList,
  skipListKind,
  type SceneItem,
  type SkipListState,
} from '../src/index.ts';
import { extent, fitProblems, sceneProblems } from './scene-check.ts';

const baseState = (): SkipListState =>
  skipListKind.init({
    kind: 'skipList',
    maxLevel: 3,
    nodes: [
      { id: 'n0', value: 10, height: 1 },
      { id: 'n1', value: 20, height: 3 },
      { id: 'n2', value: 30, height: 1 },
      { id: 'n3', value: 40, height: 2 },
    ],
  });

const apply = (
  state: SkipListState,
  action: Parameters<typeof reduceSkipList>[1],
): SkipListState => {
  const res = reduceSkipList(state, action);
  if (!res.ok) throw new Error(JSON.stringify(res.error));
  return res.value;
};

describe('skipList reducer (ADR 0047)', () => {
  it('computes forwardLinks matching the definition of next(u, l)', () => {
    const state = baseState();
    expect(forwardLinks(state.data)).toEqual([
      { from: 'head', level: 0, to: 'n0' },
      { from: 'n0', level: 0, to: 'n1' },
      { from: 'n1', level: 0, to: 'n2' },
      { from: 'n2', level: 0, to: 'n3' },
      { from: 'n3', level: 0, to: null },
      { from: 'head', level: 1, to: 'n1' },
      { from: 'n1', level: 1, to: 'n3' },
      { from: 'n3', level: 1, to: null },
      { from: 'head', level: 2, to: 'n1' },
      { from: 'n1', level: 2, to: null },
    ]);

    const empty = skipListKind.init({
      kind: 'skipList',
      maxLevel: 3,
      nodes: [],
    });
    expect(forwardLinks(empty.data)).toEqual([
      { from: 'head', level: 0, to: null },
      { from: 'head', level: 1, to: null },
      { from: 'head', level: 2, to: null },
    ]);
  });

  it('inserts, settles, points, highlights and removes nodes', () => {
    let s = baseState();
    s = apply(s, {
      type: 'insert',
      index: 2,
      element: { id: 'n4', value: 25 },
      height: 2,
    });
    expect(s.data.nodes.map((n) => [n.id, n.value, n.height])).toEqual([
      ['n0', 10, 1],
      ['n1', 20, 3],
      ['n4', 25, 2],
      ['n2', 30, 1],
      ['n3', 40, 2],
    ]);

    s = apply(s, { type: 'settle', node: 'n4' });
    // Settling an already settled node is a no-op.
    expect(apply(s, { type: 'settle', node: 'n4' })).toBe(s);
    expect(s.marks.settled).toEqual(['n4']);

    s = apply(s, { type: 'pointer', name: 'x', node: 'head' });
    expect(s.marks.pointers).toEqual({ x: 'head' });
    s = apply(s, { type: 'pointer', name: 'x', node: 'n4' });
    expect(s.marks.pointers).toEqual({ x: 'n4' });
    // Removing a pointer that is not set is a no-op.
    expect(apply(s, { type: 'pointer', name: 'missing', node: null })).toBe(s);

    s = apply(s, {
      type: 'highlight',
      nodes: ['n4'],
      cells: [{ node: 'head', level: 2 }],
      links: [{ node: 'n4', level: 1 }],
    });
    expect(s.marks.nodes).toEqual(['n4']);
    expect(s.marks.cells).toEqual([{ node: 'head', level: 2 }]);
    expect(s.marks.links).toEqual([{ node: 'n4', level: 1 }]);

    // beginStep clears nodes, cells, links and keeps settled and pointers.
    const next = skipListKind.beginStep(s);
    expect(next.marks).toEqual({
      settled: ['n4'],
      pointers: { x: 'n4' },
    });
    expect('nodes' in next.marks).toBe(false);
    expect('cells' in next.marks).toBe(false);
    expect('links' in next.marks).toBe(false);
    // Calling beginStep when already clean returns the same object.
    expect(skipListKind.beginStep(next)).toBe(next);
  });

  it('prunes all marks on same-step highlight + remove and omits empty sets', () => {
    let s = baseState();
    s = apply(s, { type: 'settle', node: 'n1' });
    s = apply(s, { type: 'pointer', name: 'x', node: 'n1' });
    s = apply(s, { type: 'pointer', name: 'y', node: 'head' });
    s = apply(s, {
      type: 'highlight',
      nodes: ['n1'],
      cells: [
        { node: 'n1', level: 2 },
        { node: 'head', level: 2 },
      ],
      links: [{ node: 'n1', level: 0 }],
    });

    s = apply(s, { type: 'remove', node: 'n1' });
    expect(s.data.nodes.map((n) => n.id)).toEqual(['n0', 'n2', 'n3']);
    expect('nodes' in s.marks).toBe(false);
    expect(s.marks.cells).toEqual([{ node: 'head', level: 2 }]);
    expect('links' in s.marks).toBe(false);
    expect(s.marks.settled).toEqual([]);
    expect(s.marks.pointers).toEqual({ y: 'head' });

    // Empty arrays in highlight omit the properties.
    s = apply(s, { type: 'highlight', nodes: [], cells: [], links: [] });
    expect('nodes' in s.marks).toBe(false);
    expect('cells' in s.marks).toBe(false);
    expect('links' in s.marks).toBe(false);
  });

  it('enforces error ordering and exact 1,000-cell capacity boundary', () => {
    const empty = skipListKind.init({
      kind: 'skipList',
      maxLevel: 4,
      nodes: [],
    });

    // remove and settle on "head" give INVALID_OPERATION even on an empty list.
    expect(reduceSkipList(empty, { type: 'remove', node: 'head' })).toEqual({
      ok: false,
      error: {
        code: 'INVALID_OPERATION',
        path: ['node'],
        message: 'The head cannot be removed',
        hint: 'Remove a data node instead of the head.',
      },
    });
    expect(reduceSkipList(empty, { type: 'settle', node: 'head' })).toEqual({
      ok: false,
      error: {
        code: 'INVALID_OPERATION',
        path: ['node'],
        message: 'The head holds no key',
        hint: 'Settle a data node instead of the head.',
      },
    });

    // Direct reduceSkipList checks DUPLICATE_ID for "head" and existing node ids.
    const s = baseState();
    expect(
      reduceSkipList(s, {
        type: 'insert',
        index: 0,
        element: { id: SKIP_LIST_HEAD, value: 5 },
        height: 1,
      }),
    ).toMatchObject({
      ok: false,
      error: { code: 'DUPLICATE_ID', path: ['element', 'id'] },
    });
    expect(
      reduceSkipList(s, {
        type: 'insert',
        index: 0,
        element: { id: 'n1', value: 5 },
        height: 1,
      }),
    ).toMatchObject({
      ok: false,
      error: { code: 'DUPLICATE_ID', path: ['element', 'id'] },
    });

    // index and height out of range.
    expect(
      reduceSkipList(s, {
        type: 'insert',
        index: 5,
        element: { id: 'n9', value: 5 },
        height: 1,
      }),
    ).toMatchObject({
      ok: false,
      error: { code: 'OUT_OF_RANGE', path: ['index'] },
    });
    expect(
      reduceSkipList(s, {
        type: 'insert',
        index: 0,
        element: { id: 'n9', value: 5 },
        height: 4,
      }),
    ).toEqual({
      ok: false,
      error: {
        code: 'OUT_OF_RANGE',
        path: ['height'],
        message: 'height=4 is out of range for a skip list whose maxLevel is 3',
        hint: 'Valid values are 1 to 3.',
      },
    });

    // Capacity: 249 * 4 = 996 cells -> insert height 4 succeeds (1000);
    // 997 cells -> insert height 4 fails with LIMIT_EXCEEDED (1001).
    const at996 = skipListKind.init({
      kind: 'skipList',
      maxLevel: 4,
      nodes: Array.from({ length: 249 }, (_, k) => ({
        id: `m${k}`,
        value: k,
        height: 4,
      })),
    });
    expect(
      reduceSkipList(at996, {
        type: 'insert',
        index: 0,
        element: { id: 'fit', value: 1 },
        height: 4,
      }).ok,
    ).toBe(true);

    const at997 = apply(at996, {
      type: 'insert',
      index: 0,
      element: { id: 'one', value: 1 },
      height: 1,
    });
    expect(
      reduceSkipList(at997, {
        type: 'insert',
        index: 0,
        element: { id: 'overflow', value: 2 },
        height: 4,
      }),
    ).toMatchObject({
      ok: false,
      error: { code: 'LIMIT_EXCEEDED', path: [] },
    });

    // Highlight errors: missing node and level out of range.
    expect(
      reduceSkipList(s, { type: 'highlight', nodes: ['missing'] }),
    ).toMatchObject({
      ok: false,
      error: { code: 'NOT_FOUND', path: ['nodes', 0] },
    });
    expect(
      reduceSkipList(s, {
        type: 'highlight',
        cells: [{ node: 'n0', level: 1 }],
      }),
    ).toMatchObject({
      ok: false,
      error: {
        code: 'OUT_OF_RANGE',
        path: ['cells', 0, 'level'],
        hint: 'Valid values are 0 to 0.',
      },
    });
    expect(
      reduceSkipList(s, {
        type: 'highlight',
        links: [{ node: 'head', level: 3 }],
      }),
    ).toMatchObject({
      ok: false,
      error: {
        code: 'OUT_OF_RANGE',
        path: ['links', 0, 'level'],
        hint: 'Valid values are 0 to 2.',
      },
    });
  });
});

function buildScene(input: unknown) {
  const parsed = parseVisualization(input);
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.error));
  const trace = compileTrace(parsed.value);
  if (!trace.ok) throw new Error(JSON.stringify(trace.error));
  return { trace: trace.value, layout: layoutTrace(trace.value) };
}

function rectsOverlap(
  a: readonly [number, number, number, number],
  b: readonly [number, number, number, number],
): boolean {
  return a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
}

describe('skipList layout (ADR 0047)', () => {
  it('passes sceneProblems and fitProblems across empty, multi-level, long values, long badges and layouts', () => {
    const doc = {
      version: '1.2',
      title: 'Skip list checks',
      structures: {
        S: {
          kind: 'skipList',
          label: 'Skip list S',
          maxLevel: 4,
          nodes: [
            { id: 'n0', value: -9999999, height: 1 },
            { id: 'n1', value: 20, height: 4 },
            { id: 'n2', value: 30, height: 2 },
          ],
        },
      },
      steps: [
        {
          actions: [
            {
              target: 'S',
              type: 'pointer',
              name: 'predecessor_head',
              node: 'head',
            },
            { target: 'S', type: 'settle', node: 'n1' },
            {
              target: 'S',
              type: 'highlight',
              cells: [{ node: 'n1', level: 3 }],
              links: [{ node: 'head', level: 3 }],
            },
          ],
        },
        {
          actions: [
            {
              target: 'S',
              type: 'pointer',
              name: 'predecessor_head',
              node: null,
            },
          ],
        },
      ],
    };

    const parsed = parseVisualization(doc);
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.error));
    const trace = compileTrace(parsed.value);
    if (!trace.ok) throw new Error(JSON.stringify(trace.error));

    for (const layoutMode of ['wide', 'narrow'] as const) {
      for (const showIndices of [true, false]) {
        const tl = layoutTrace(trace.value, {
          ...defaultLayoutOptions,
          layout: layoutMode,
          showIndices,
        });
        const s0 = tl.sceneAt(0);
        const s1 = tl.sceneAt(1);
        const s2 = tl.sceneAt(2);
        // Fixed canvas size across frames with and without pointers.
        expect(s1.width).toBe(s0.width);
        expect(s1.height).toBe(s0.height);
        expect(s2.width).toBe(s0.width);
        expect(s2.height).toBe(s0.height);
        for (const scene of [s0, s1, s2]) {
          expect(sceneProblems(scene)).toEqual([]);
          expect(fitProblems(scene)).toEqual([]);
        }
      }
    }

    // Empty list with pointer on head.
    const empty = buildScene({
      version: '1.2',
      structures: { S: { kind: 'skipList', maxLevel: 3, nodes: [] } },
      steps: [
        {
          actions: [
            {
              target: 'S',
              type: 'pointer',
              name: 'veryLongHeadPtr',
              node: 'head',
            },
          ],
        },
      ],
    });
    for (let i = 0; i <= empty.trace.length; i++) {
      const scene = empty.layout.sceneAt(i);
      expect(sceneProblems(scene)).toEqual([]);
      expect(fitProblems(scene)).toEqual([]);
    }
  });

  it('never crosses a box with a forward link or overlaps text/badges on random lists', () => {
    let seed = 0x12345678;
    const next = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed;
    };

    for (let trial = 0; trial < 20; trial++) {
      const maxLevel = 1 + (next() % 10);
      const count = next() % 12;
      const nodes = Array.from({ length: count }, (_, k) => ({
        id: `n${k}`,
        value: k * 10 + (next() % 10),
        height: 1 + (next() % maxLevel),
      }));
      const ptrTarget = count === 0 ? 'head' : `n${next() % count}`;
      const { layout } = buildScene({
        version: '1.2',
        structures: { S: { kind: 'skipList', maxLevel, nodes } },
        steps: [
          {
            actions: [
              { target: 'S', type: 'pointer', name: 'x', node: 'head' },
              { target: 'S', type: 'pointer', name: 'curr', node: ptrTarget },
            ],
          },
        ],
      });
      const scene = layout.sceneAt(1);
      expect(sceneProblems(scene)).toEqual([]);
      expect(fitProblems(scene)).toEqual([]);

      const boxes = scene.items.filter(
        (i): i is Extract<SceneItem, { type: 'box' }> => i.type === 'box',
      );
      const edges = scene.items.filter(
        (i): i is Extract<SceneItem, { type: 'edge' }> => i.type === 'edge',
      );
      const textsAndBadges = scene.items.filter(
        (i): i is Extract<SceneItem, { type: 'text' | 'badge' }> =>
          i.type === 'text' || i.type === 'badge',
      );

      // No forward link passes through the interior of any box.
      for (const edge of edges) {
        expect(edge.y1).toBe(edge.y2);
        for (const box of boxes) {
          const yInside = edge.y1 > box.y && edge.y1 < box.y + box.height;
          const xCrosses = edge.x1 < box.x + box.width && edge.x2 > box.x;
          expect(yInside && xCrosses).toBe(false);
        }
      }

      // No text or badge overlaps any box, edge, or other text/badge.
      const tbExtents = textsAndBadges.map(extent);
      for (let i = 0; i < tbExtents.length; i++) {
        for (const box of boxes) {
          expect(rectsOverlap(tbExtents[i]!, extent(box))).toBe(false);
        }
        for (const edge of edges) {
          const e = [edge.x1, edge.y1 - 1, edge.x2, edge.y2 + 1] as const;
          expect(rectsOverlap(tbExtents[i]!, e)).toBe(false);
        }
        for (let j = i + 1; j < tbExtents.length; j++) {
          expect(rectsOverlap(tbExtents[i]!, tbExtents[j]!)).toBe(false);
        }
      }
    }
  });
});
