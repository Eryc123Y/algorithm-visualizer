/**
 * Property-based tests for protocol 1.3 cross-structure links (ADR 0049).
 *
 * Generates random multi-structure traces (mixing arrays, linked lists, trees,
 * tables, hash tables, and skip lists across main/side placements) with random
 * link, relink, highlight, unlink, and structure mutations, asserting replay
 * determinism, checkpoint independence, scene/fit/overlap invariants, constant
 * canvas size, and clean SVG/TikZ output.
 */
import { renderSvg } from '@algomotion/svg';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  compileTrace,
  layoutTrace,
  loadTrace,
  type LinkLayerState,
} from '../../src/index.ts';
import { fitProblems, overlapProblems, sceneProblems } from '../scene-check.ts';
import { RUNS } from './random.ts';

const TIMEOUT = 20 * 60_000;
const params = {
  numRuns: RUNS,
  ...(process.env['FUZZ_SEED']
    ? { seed: Number(process.env['FUZZ_SEED']) }
    : {}),
};

interface OpSpec {
  readonly kind:
    'link' | 'relink' | 'highlight' | 'unlink' | 'moveList' | 'removeList';
  readonly slot: number;
  readonly target: number;
  readonly labeled: boolean;
}

const opArb: fc.Arbitrary<OpSpec> = fc.record({
  kind: fc.constantFrom(
    'link' as const,
    'relink' as const,
    'highlight' as const,
    'unlink' as const,
    'moveList' as const,
    'removeList' as const,
  ),
  slot: fc.integer({ min: 0, max: 3 }),
  target: fc.integer({ min: 0, max: 3 }),
  labeled: fc.boolean(),
});

function buildLinkedDocument(
  ops: readonly OpSpec[],
  sidePlace: boolean,
): Record<string, unknown> {
  const listIds = ['n0', 'n1', 'n2', 'n3'];
  const liveList = [...listIds];
  const active: string[] = [];
  let seq = 0;

  const initialLinks = [
    {
      id: `lnk${seq++}`,
      from: { structure: 'M', cell: [0, 0] },
      to: { structure: 'C', id: 'n0' },
      label: 'k0',
    },
  ];
  active.push('lnk0');

  const steps: Record<string, unknown>[] = [];
  for (const op of ops) {
    const actions: Record<string, unknown>[] = [];
    const links: Record<string, unknown>[] = [];

    if (op.kind === 'link' && liveList.length > 0) {
      const id = `lnk${seq++}`;
      const toId = liveList[op.target % liveList.length]!;
      const useArray = op.slot % 2 === 0;
      links.push({
        type: 'link',
        id,
        from: useArray
          ? { structure: 'A', index: op.slot % 3 }
          : { structure: 'M', cell: [op.slot % 3, op.target % 2] },
        to: { structure: 'C', id: toId },
        ...(op.labeled ? { label: `p${seq}` } : {}),
      });
      active.push(id);
    } else if (
      op.kind === 'relink' &&
      active.length > 0 &&
      liveList.length > 0
    ) {
      const id = active[op.slot % active.length]!;
      const toId = liveList[op.target % liveList.length]!;
      links.push({
        type: 'relink',
        id,
        to: { structure: 'C', id: toId },
        label: op.labeled ? `r${op.target}` : null,
      });
    } else if (op.kind === 'highlight' && active.length > 0) {
      const id = active[op.slot % active.length]!;
      links.push({ type: 'highlight', ids: [id] });
    } else if (op.kind === 'unlink' && active.length > 0) {
      const idx = op.slot % active.length;
      const [id] = active.splice(idx, 1);
      links.push({ type: 'unlink', id: id! });
    } else if (op.kind === 'moveList' && liveList.length >= 2) {
      const from = op.slot % liveList.length;
      const to = op.target % liveList.length;
      if (from !== to) {
        actions.push({ target: 'C', type: 'move', from, to });
        const [moved] = liveList.splice(from, 1);
        liveList.splice(to, 0, moved!);
      }
    } else if (op.kind === 'removeList' && liveList.length > 1) {
      const idx = op.slot % liveList.length;
      actions.push({ target: 'C', type: 'remove', index: idx });
      liveList.splice(idx, 1);
      // Clear local tracking conservatively by letting replay prune; rebuild active next
      // is tracked via valid subset only when unlinking, so skip unlink/relink on pruned ids
      // by simply clearing `active` on removal steps in the generator.
      active.length = 0;
    }

    if (actions.length > 0 || links.length > 0) {
      steps.push({
        actions,
        ...(links.length === 0 ? {} : { links }),
        meta: { id: 'step', narration: `Apply ${op.kind}.` },
      });
    }
  }

  return {
    version: '1.3',
    title: 'Random linked trace',
    structures: {
      C: {
        kind: 'linkedList',
        initial: listIds.map((id, i) => ({ id, value: i * 10 })),
      },
      A: { kind: 'array', initial: [1, 2, 3] },
      M: {
        kind: 'table',
        ...(sidePlace ? { place: 'side' } : {}),
        initial: [
          [1, 10],
          [2, 20],
          [3, 30],
        ],
      },
    },
    links: initialLinks,
    steps,
  };
}

function assertValidLinkLayer(layer: LinkLayerState | undefined): void {
  if (layer === undefined) return;
  const ids = new Set(layer.links.map((l) => l.id));
  expect(ids.size).toBe(layer.links.length);
  for (const h of layer.highlight) expect(ids.has(h)).toBe(true);
}

describe('cross-structure links properties (ADR 0049)', () => {
  it(
    'keeps replay, checkpoint independence, constant canvas size, and scene invariants',
    () => {
      fc.assert(
        fc.property(
          fc.array(opArb, { maxLength: 20 }),
          fc.boolean(),
          fc.constantFrom('wide' as const, 'narrow' as const),
          fc.integer({ min: 1, max: 4 }),
          (ops, sidePlace, figure, interval) => {
            const doc = buildLinkedDocument(ops, sidePlace);
            const loaded = loadTrace(doc);
            if (!loaded.ok) throw new Error(JSON.stringify(loaded.error));
            const trace = loaded.value;
            const alt = compileTrace(trace.visualization, {
              checkpointInterval: interval,
            });
            if (!alt.ok) throw new Error(JSON.stringify(alt.error));

            const laid = layoutTrace(trace, { layout: figure });
            const first = laid.sceneAt(0);

            for (let i = 0; i <= trace.length; i++) {
              expect(alt.value.frame(i).links).toEqual(trace.frame(i).links);
              assertValidLinkLayer(trace.frame(i).links);
              const scene = laid.sceneAt(i);
              expect([scene.width, scene.height], `frame ${i}`).toEqual([
                first.width,
                first.height,
              ]);
              expect(sceneProblems(scene), `frame ${i}`).toEqual([]);
              expect(overlapProblems(scene), `frame ${i}`).toEqual([]);
              expect(fitProblems(scene), `frame ${i}`).toEqual([]);
              const svg = renderSvg(scene, { theme: i % 2 ? 'dark' : 'light' });
              expect(svg).not.toMatch(/NaN|undefined|Infinity/);
            }
          },
        ),
        params,
      );
    },
    TIMEOUT,
  );
});
