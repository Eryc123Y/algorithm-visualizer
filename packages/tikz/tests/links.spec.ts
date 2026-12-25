/**
 * TikZ rendering tests for protocol 1.3 cross-structure links (ADR 0049):
 * verifies dashed paths, tail anchor dots, arrowheads, and haloed labels
 * compile cleanly to TikZ commands without stretched-circle errors.
 */
import { layoutTrace, loadTrace } from '@algomotion/core';
import { describe, expect, it } from 'vitest';

import { exportTikzFigures, renderTikz } from '../src/index.ts';

const doc = {
  version: '1.3',
  title: 'Array to tree',
  structures: {
    T: {
      kind: 'tree',
      nodes: [
        { id: 'r0', value: 7 },
        { id: 'r1', value: 12 },
      ],
      roots: ['r0', 'r1'],
    },
    A: { kind: 'array', place: 'side', initial: [7, 12] },
  },
  links: [
    {
      id: 'deg0',
      from: { structure: 'A', index: 0 },
      to: { structure: 'T', id: 'r0' },
      label: 'd=0',
    },
  ],
  steps: [
    {
      actions: [],
      links: [{ type: 'highlight', ids: ['deg0'] }],
      meta: { id: 'check', narration: 'Inspect A[0] -> r0.' },
    },
  ],
};

describe('cross-structure links in @algomotion/tikz', () => {
  it('renders dashed paths, tail anchor circle, and link labels in TikZ', () => {
    const loaded = loadTrace(doc);
    if (!loaded.ok) throw new Error(JSON.stringify(loaded.error));
    const scene0 = layoutTrace(loaded.value).sceneAt(0);
    const scene1 = layoutTrace(loaded.value).sceneAt(1);

    const tikz0 = renderTikz(scene0);
    expect(tikz0).toContain(
      'dash pattern=on 5\\algomotion@u off 4\\algomotion@u',
    );
    expect(tikz0).toContain('circle[radius=2.5\\algomotion@u]');
    expect(tikz0).toContain('{d=0}');
    expect(tikz0).not.toMatch(/NaN|undefined|Infinity/);

    const tikz1 = renderTikz(scene1);
    expect(tikz1).toContain(
      'dash pattern=on 7\\algomotion@u off 3\\algomotion@u',
    );

    const series = exportTikzFigures(doc);
    expect(series.ok).toBe(true);
    if (series.ok) expect(series.value.figures).toHaveLength(2);
  });
});
