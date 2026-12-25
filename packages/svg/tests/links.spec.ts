/**
 * SVG rendering and accessibility tests for protocol 1.3 cross-structure links
 * (ADR 0049): dashed strokes, tail anchor dots, `data-link`, `aria-label`,
 * `<desc>`, and rendering across all nine built-in themes.
 */
import { layoutTrace, loadTrace } from '@algomotion/core';
import { describe, expect, it } from 'vitest';

import { paintScene, renderSvg, themeNames } from '../src/index.ts';

const doc = {
  version: '1.3',
  title: 'Linked cache',
  structures: {
    cache: { kind: 'linkedList', initial: [{ id: 'n0', value: '1:10' }] },
    map: { kind: 'table', place: 'side', initial: [[1, 10]] },
  },
  links: [
    {
      id: 'lnk0',
      from: { structure: 'map', cell: [0, 0] },
      to: { structure: 'cache', id: 'n0' },
      label: 'ptr',
    },
  ],
  steps: [
    {
      actions: [],
      links: [{ type: 'highlight', ids: ['lnk0'] }],
      meta: { id: 'hit', narration: 'Follow pointer to cache node.' },
    },
  ],
};

describe('cross-structure links in @algomotion/svg', () => {
  it('paints dashed edges, tail anchor dots, data-link, aria-label, and <desc>', () => {
    const loaded = loadTrace(doc);
    if (!loaded.ok) throw new Error(JSON.stringify(loaded.error));
    const laid = layoutTrace(loaded.value);

    const painted0 = paintScene(laid.sceneAt(0));
    const linkItem = painted0.items.find((i) => i.key === '$links/edge/lnk0');
    const tailItem = painted0.items.find(
      (i) => i.key === '$links/edge/lnk0#tail',
    );
    expect(linkItem).toBeDefined();
    expect(linkItem?.attrs['data-link']).toBe('cross-structure');
    expect(linkItem?.attrs['aria-label']).toContain('Cross-structure link ptr');
    expect(linkItem?.node.attrs['stroke-dasharray']).toBe('5 4');
    expect(tailItem?.node.tag).toBe('circle');
    expect(tailItem?.rotate).toBeUndefined();
    expect(tailItem?.scaleX).toBeUndefined();
    expect(painted0.linkDescriptions).toHaveLength(1);

    const painted1 = paintScene(laid.sceneAt(1));
    const highlighted = painted1.items.find(
      (i) => i.key === '$links/edge/lnk0',
    );
    expect(highlighted?.attrs['data-edge']).toBe('highlight');
    expect(highlighted?.node.attrs['stroke-dasharray']).toBe('7 3');

    const svg = renderSvg(laid.sceneAt(1), { outlineText: false });
    expect(svg).toContain('data-link="cross-structure"');
    expect(svg).toContain('aria-label="Cross-structure link ptr');
    expect(svg).toContain('<desc>Cross-structure link ptr');
    expect(svg).toContain('stroke-dasharray="7 3"');
  });

  it('renders cleanly across all nine built-in themes', () => {
    const loaded = loadTrace(doc);
    if (!loaded.ok) throw new Error(JSON.stringify(loaded.error));
    const scene = layoutTrace(loaded.value).sceneAt(1);
    for (const theme of themeNames) {
      const svg = renderSvg(scene, { theme });
      expect(svg, theme).toContain('<svg');
      expect(svg, theme).not.toMatch(/NaN|undefined|Infinity/);
    }
  });
});
