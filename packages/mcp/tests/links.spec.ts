/**
 * MCP tool integration tests for protocol 1.3 cross-structure links (ADR 0049):
 * validate (including link-only steps without EMPTY_STEP warning), inspect
 * (reporting active and highlighted links), and render.
 */
import { describe, expect, it } from 'vitest';

import { formatInspect, inspect, render, validate } from '../src/index.ts';

const doc = {
  version: '1.3',
  title: 'Hash bucket to tree root',
  structures: {
    H: { kind: 'hashTable', size: 2 },
    T: {
      kind: 'tree',
      place: 'side',
      nodes: [{ id: 'r0', value: 42 }],
      roots: ['r0'],
    },
  },
  steps: [
    {
      actions: [],
      links: [
        {
          type: 'link',
          id: 'b0',
          from: { structure: 'H', bucket: 0 },
          to: { structure: 'T', id: 'r0' },
          label: 'root',
        },
        { type: 'highlight', ids: ['b0'] },
      ],
      meta: { id: 'attach', narration: 'Attach bucket 0 to tree root 42.' },
    },
  ],
};

describe('cross-structure links in @algomotion/mcp', () => {
  it('validates link-only steps without EMPTY_STEP warnings', () => {
    const report = validate({
      ...doc,
      steps: [{ actions: [], links: doc.steps[0]!.links }],
    });
    expect(report.valid).toBe(true);
    if (!report.valid) return;
    expect(report.warnings.map((w) => w.code)).not.toContain('EMPTY_STEP');
  });

  it('reports active and highlighted links in inspect and renders SVG', () => {
    const inspected = inspect(doc, [0, 1]);
    expect(inspected.ok).toBe(true);
    if (!inspected.ok) return;
    expect(inspected.value.described[0]?.links).toBeUndefined();
    expect(inspected.value.described[1]?.links).toEqual([
      {
        id: 'b0',
        from: { structure: 'H', bucket: 0 },
        to: { structure: 'T', id: 'r0' },
        label: 'root',
      },
    ]);
    expect(inspected.value.described[1]?.highlightedLinks).toEqual(['b0']);
    const text = formatInspect(inspected.value);
    expect(text).toContain('links: [');
    expect(text).toContain('highlightedLinks: ["b0"]');

    const rendered = render(doc, { frame: 1 });
    expect(rendered.ok).toBe(true);
    if (rendered.ok) {
      expect(rendered.value.svg).toContain('data-link="cross-structure"');
      expect(rendered.value.svg).toContain('Cross-structure link root');
    }
  });
});
