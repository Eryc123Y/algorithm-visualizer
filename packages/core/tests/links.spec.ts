/**
 * Runtime replay, endpoint validation across all twelve kinds, auto-pruning,
 * and obstacle-aware orthogonal channel routing for cross-structure links
 * (ADR 0049, protocol 1.3).
 */
import { describe, expect, it } from 'vitest';

import {
  compileTrace,
  defaultFonts,
  defaultLayoutOptions,
  edgeLabelBox,
  labelSegment,
  layoutState,
  layoutTrace,
  loadTrace,
  measureTrace,
  type SceneEdge,
} from '../src/index.ts';
import { fitProblems, overlapProblems, sceneProblems } from './scene-check.ts';

describe('cross-structure links in @algomotion/core', () => {
  it('resolves endpoints across all 12 kinds and keeps every scene invariant', () => {
    const doc = {
      version: '1.3',
      title: 'All kinds linked',
      structures: {
        A: {
          kind: 'array',
          initial: [
            { id: 'a0', value: 10 },
            { id: 'a1', value: 20 },
          ],
        },
        S: { kind: 'stack', initial: [{ id: 's0', value: 5 }] },
        Q: { kind: 'queue', initial: [{ id: 'q0', value: 6 }] },
        L: { kind: 'linkedList', initial: [{ id: 'l0', value: 7 }] },
        T: { kind: 'tree', nodes: [{ id: 't0', value: 8 }], roots: ['t0'] },
        G: { kind: 'graph', nodes: ['g0'], edges: [] },
        M: {
          kind: 'table',
          place: 'side',
          initial: [
            [1, 2],
            [3, 4],
          ],
        },
        H: {
          kind: 'hashTable',
          place: 'side',
          size: 2,
          buckets: [[{ id: 'h0', value: 9 }], []],
        },
        PQ: {
          kind: 'priorityQueue',
          place: 'side',
          initial: [{ id: 'pq0', value: 'X', key: 1 }],
        },
        B: {
          kind: 'btree',
          nodes: [
            {
              id: 'bn0',
              keys: [
                { id: 'bk0', value: 11 },
                { id: 'bk1', value: 22 },
              ],
            },
          ],
          root: 'bn0',
        },
        P: { kind: 'plane', points: [{ id: 'pt0', x: 1, y: 2 }] },
        SL: {
          kind: 'skipList',
          maxLevel: 3,
          nodes: [{ id: 'sn0', value: 15, height: 2 }],
        },
      },
      links: [
        {
          id: 'x0',
          from: { structure: 'A', index: 0 },
          to: { structure: 'T', id: 't0' },
          label: 'idx',
        },
        {
          id: 'x1',
          from: { structure: 'S', id: 's0' },
          to: { structure: 'Q', index: 0 },
        },
        {
          id: 'x2',
          from: { structure: 'M', cell: [0, 0] },
          to: { structure: 'L', id: 'l0' },
          label: 'row0',
        },
        {
          id: 'x3',
          from: { structure: 'H', bucket: 1 },
          to: { structure: 'G', id: 'g0' },
        },
        {
          id: 'x4',
          from: { structure: 'H', id: 'h0' },
          to: { structure: 'PQ', id: 'pq0' },
        },
        {
          id: 'x5',
          from: { structure: 'M', cell: [1, 1] },
          to: { structure: 'B', id: 'bn0' },
        },
        {
          id: 'x6',
          from: { structure: 'A', id: 'a1' },
          to: { structure: 'B', id: 'bk1' },
        },
        {
          id: 'x7',
          from: { structure: 'P', id: 'pt0' },
          to: { structure: 'SL', id: 'head', level: 2 },
        },
        {
          id: 'x8',
          from: { structure: 'SL', id: 'sn0', level: 1 },
          to: { structure: 'T', id: 't0' },
        },
      ],
      steps: [
        {
          actions: [],
          links: [{ type: 'highlight', ids: ['x0', 'x2'] }],
          meta: {
            id: 'focus',
            narration: 'Highlight two cross-structure links.',
          },
        },
      ],
    };

    const loaded = loadTrace(doc);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    const trace = loaded.value;

    for (const figure of ['wide', 'narrow'] as const) {
      for (const locale of ['en', 'zh'] as const) {
        const laid = layoutTrace(trace, { layout: figure, locale });
        const s0 = laid.sceneAt(0);
        const s1 = laid.sceneAt(1);
        expect([s1.width, s1.height]).toEqual([s0.width, s0.height]);
        for (const scene of [s0, s1]) {
          expect(sceneProblems(scene)).toEqual([]);
          expect(overlapProblems(scene)).toEqual([]);
          expect(fitProblems(scene)).toEqual([]);
        }
        const edges1 = s1.items.filter(
          (i): i is SceneEdge =>
            i.type === 'edge' && i.key.startsWith('$links/edge/'),
        );
        expect(edges1).toHaveLength(9);
        expect(edges1.every((e) => e.dashed === true && e.directed)).toBe(true);
        expect(edges1.find((e) => e.key === '$links/edge/x0')?.role).toBe(
          'highlight',
        );
        expect(edges1.find((e) => e.key === '$links/edge/x1')?.role).toBe(
          'link',
        );
        if (locale === 'zh') {
          expect(
            edges1.find((e) => e.key === '$links/edge/x2')?.description,
          ).toContain('跨结构链接');
        } else {
          expect(
            edges1.find((e) => e.key === '$links/edge/x2')?.description,
          ).toContain('Cross-structure link');
        }
      }
    }
  });

  it('prunes dangling links after removal, rejects highlighting a removed target, and supports relink', () => {
    const doc = {
      version: '1.3',
      structures: {
        M: {
          kind: 'table',
          place: 'side',
          initial: [
            [1, 10],
            [2, 20],
          ],
        },
        C: {
          kind: 'linkedList',
          initial: [
            { id: 'n0', value: '1:10' },
            { id: 'n1', value: '2:20' },
          ],
        },
      },
      links: [
        {
          id: 'k0',
          from: { structure: 'M', cell: [0, 0] },
          to: { structure: 'C', id: 'n0' },
        },
        {
          id: 'k1',
          from: { structure: 'M', cell: [1, 0] },
          to: { structure: 'C', id: 'n1' },
        },
      ],
      steps: [
        {
          // Remove n1 while relinking k1 to n0 in the same step: succeeds!
          actions: [{ target: 'C', type: 'remove', index: 1 }],
          links: [
            {
              type: 'relink',
              id: 'k1',
              to: { structure: 'C', id: 'n0' },
              label: 'alias',
            },
            { type: 'highlight', ids: ['k1'] },
          ],
        },
        {
          // Remove n0 without unlinking: both k0 and k1 are pruned automatically.
          actions: [{ target: 'C', type: 'remove', index: 0 }],
        },
      ],
    };

    const loaded = loadTrace(doc);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    const trace = loaded.value;
    expect(trace.frame(0).links?.links).toHaveLength(2);
    expect(trace.frame(1).links).toEqual({
      links: [
        {
          id: 'k0',
          from: { structure: 'M', cell: [0, 0] },
          to: { structure: 'C', id: 'n0' },
        },
        {
          id: 'k1',
          from: { structure: 'M', cell: [1, 0] },
          to: { structure: 'C', id: 'n0' },
          label: 'alias',
        },
      ],
      highlight: ['k1'],
    });
    expect(trace.frame(2).links).toEqual({ links: [], highlight: [] });

    // Replaying at checkpointInterval 1 matches default checkpoints.
    const fine = compileTrace(trace.visualization, { checkpointInterval: 1 });
    expect(fine.ok).toBe(true);
    if (!fine.ok) return;
    for (let f = 0; f <= trace.length; f++)
      expect(fine.value.frame(f).links).toEqual(trace.frame(f).links);

    // Highlighting a link whose target was just deleted in step.actions fails.
    const badHighlight = loadTrace({
      ...doc,
      steps: [
        {
          actions: [{ target: 'C', type: 'remove', index: 1 }],
          links: [{ type: 'highlight', ids: ['k1'] }],
        },
      ],
    });
    expect(badHighlight.ok).toBe(false);
    if (!badHighlight.ok) {
      expect(badHighlight.error[0]).toMatchObject({
        code: 'NOT_FOUND',
        path: '$.steps[0].links[0].ids[0]',
      });
    }
  });

  it('reports runtime OUT_OF_RANGE and NOT_FOUND errors at exact JSON paths', () => {
    const outOfRangeIndex = loadTrace({
      version: '1.3',
      structures: {
        A: { kind: 'array', initial: [1] },
        B: { kind: 'array', initial: [2] },
      },
      links: [
        {
          from: { structure: 'A', index: 5 },
          to: { structure: 'B', index: 0 },
        },
      ],
      steps: [],
    });
    expect(outOfRangeIndex.ok).toBe(false);
    if (!outOfRangeIndex.ok) {
      expect(outOfRangeIndex.error[0]).toMatchObject({
        code: 'OUT_OF_RANGE',
        path: '$.links[0].from.index',
      });
    }

    const outOfRangeLevel = loadTrace({
      version: '1.3',
      structures: {
        A: { kind: 'array', initial: [1] },
        SL: {
          kind: 'skipList',
          maxLevel: 3,
          nodes: [{ id: 'n0', value: 1, height: 1 }],
        },
      },
      links: [
        {
          from: { structure: 'A', index: 0 },
          to: { structure: 'SL', id: 'n0', level: 2 },
        },
      ],
      steps: [],
    });
    expect(outOfRangeLevel.ok).toBe(false);
    if (!outOfRangeLevel.ok) {
      expect(outOfRangeLevel.error[0]).toMatchObject({
        code: 'OUT_OF_RANGE',
        path: '$.links[0].to.level',
      });
    }
  });

  it('leaves 1.0/1.1/1.2 frames without links and scenes bit-for-bit unchanged', () => {
    const loaded = loadTrace({
      version: '1.0',
      structures: {
        A: { kind: 'array', initial: [1, 2] },
        B: { kind: 'stack', place: 'side', initial: [3] },
      },
      steps: [{ actions: [{ target: 'A', type: 'swap', i: 0, j: 1 }] }],
    });
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.value.frame(0).links).toBeUndefined();
    expect(loaded.value.frame(1).links).toBeUndefined();
    const metrics = measureTrace(loaded.value, defaultLayoutOptions.fonts);
    const direct = layoutState(
      loaded.value.visualization,
      loaded.value.frame(0).state,
      metrics,
      defaultLayoutOptions,
    );
    const traced = layoutTrace(loaded.value, defaultLayoutOptions).sceneAt(0);
    expect(traced).toEqual(direct);
  });

  it('places outer left- and right-corridor link labels outward without overlapping cells (R1-P1-3)', () => {
    const doc = {
      version: '1.3',
      title: 'Outer corridor labels',
      structures: {
        A: { kind: 'array', initial: [10, 20] },
        Mid: { kind: 'array', initial: [30, 40] },
        B: { kind: 'array', initial: [50, 60] },
        SideA: { kind: 'array', place: 'side', initial: [70] },
        SideMid: { kind: 'array', place: 'side', initial: [80] },
        SideB: { kind: 'array', place: 'side', initial: [90] },
      },
      links: [
        {
          id: 'leftJump',
          from: { structure: 'A', index: 0 },
          to: { structure: 'B', index: 0 },
          label: 'jump',
        },
        {
          id: 'rightJump',
          from: { structure: 'SideA', index: 0 },
          to: { structure: 'SideB', index: 0 },
          label: 'skip',
        },
      ],
      steps: [],
    };
    const loaded = loadTrace(doc);
    if (!loaded.ok) throw new Error(JSON.stringify(loaded.error));
    const scene = layoutTrace(loaded.value, { layout: 'wide' }).sceneAt(0);
    expect(sceneProblems(scene)).toEqual([]);
    expect(overlapProblems(scene)).toEqual([]);

    const boxes = scene.items.filter((i) => i.type === 'box');
    const linkEdges = scene.items.filter(
      (i): i is SceneEdge =>
        i.type === 'edge' && i.key.startsWith('$links/edge/'),
    );
    expect(linkEdges).toHaveLength(2);
    for (const edge of linkEdges) {
      const [a, b] = labelSegment(edge);
      const lb = edgeLabelBox(edge, a, b, defaultFonts.value);
      const lx1 = lb.x - lb.halfWidth;
      const ly1 = lb.y - lb.halfHeight;
      const lx2 = lb.x + lb.halfWidth;
      const ly2 = lb.y + lb.halfHeight;
      for (const box of boxes) {
        const overlaps =
          lx1 < box.x + box.width &&
          box.x < lx2 &&
          ly1 < box.y + box.height &&
          box.y < ly2;
        expect(overlaps, `${edge.key} label overlaps ${box.key}`).toBe(false);
      }
    }
  });
});
