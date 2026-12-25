/**
 * SVG figure export tests for third-party structure kind plugins and safe
 * fallback rendering across all built-in themes (ADR 0050).
 */
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  cellWidthFor,
  defineStructureKindPlugin,
  maxWidth,
  titleItems,
  titleRowHeight,
  titleWidth,
} from '@algomotion/core';
import { LIMITS, noIds, ok, Place, typesOf } from '@algomotion/spec';

import { exportFigures, prepareFigures, themeNames } from '../src/index.ts';

const CounterDecl = z.strictObject({
  kind: z.literal('demo:counter'),
  value: z.int(),
  label: z.string().max(LIMITS.textLength).optional(),
  place: Place.optional(),
});
const CounterAction = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('add'), delta: z.int() }),
]);

const counterPlugin = defineStructureKindPlugin({
  kind: 'demo:counter',
  spec: {
    kind: 'demo:counter',
    decl: CounterDecl,
    declInput: CounterDecl,
    action: CounterAction,
    actionInput: CounterAction,
    actionTypes: typesOf(CounterAction),
    linkLocators: ['id'],
    normalizeDecl: (d) => d,
    declIds: () => [{ id: 'val', path: ['value'] }],
    normalizeAction: (a) => a,
    introducedIds: noIds,
  },
  runtime: {
    init: (d) => ({ data: d.value, marks: { changed: false } }),
    beginStep: (s) =>
      s.marks.changed ? { ...s, marks: { changed: false } } : s,
    reduce: (s, a) => ok({ data: s.data + a.delta, marks: { changed: true } }),
    measure: (s, _d, fonts) => maxWidth([String(s.data)], fonts.value),
    mergeMetrics: Math.max,
    layout: ({ name, title, state, metrics, origin, options: o }) => {
      const boxW = cellWidthFor(metrics, o);
      const top = origin.y + titleRowHeight(o);
      return {
        width: Math.max(boxW, titleWidth(title, o)),
        height: titleRowHeight(o) + o.cellHeight,
        items: [
          ...titleItems(name, title, origin, o),
          {
            type: 'box',
            key: `${name}/element/val`,
            x: origin.x,
            y: top,
            width: boxW,
            height: o.cellHeight,
            role: state.marks.changed ? 'highlight' : 'default',
            text: String(state.data),
            fontSize: o.valueFontSize,
          },
        ],
      };
    },
  },
});

const customDoc = {
  version: '1.3',
  structures: {
    arr: { kind: 'array', initial: [10, 20] },
    cnt: { kind: 'demo:counter', label: 'Count', value: 10, place: 'side' },
  },
  links: [
    {
      from: { structure: 'arr', index: 0 },
      to: { structure: 'cnt', id: 'val' },
      label: 'sum',
    },
  ],
  steps: [
    {
      actions: [{ target: 'cnt', type: 'add', delta: 20 }],
      meta: { id: 'add', narration: 'Add 20.' },
    },
  ],
};

describe('@algomotion/svg third-party structure kinds (ADR 0050)', () => {
  it('exports valid SVG across all nine themes with registered plugins', () => {
    for (const theme of themeNames) {
      const res = exportFigures(customDoc, {
        theme,
        plugins: [counterPlugin],
      });
      expect(res.ok, theme).toBe(true);
      if (!res.ok) continue;
      expect(res.value.frames).toBe(2);
      expect(res.value.figures[1]?.svg).toContain('<svg');
      expect(res.value.figures[1]?.svg).toContain(
        'data-link="cross-structure"',
      );
    }
  });

  it('rejects unregistered custom kinds by default and renders placeholder SVG in fallback mode', () => {
    const rejected = prepareFigures(customDoc);
    expect(rejected.ok).toBe(false);
    if (!rejected.ok) expect(rejected.error[0]?.code).toBe('UNKNOWN_KIND');

    const fallback = exportFigures(customDoc, {
      unknownCustomKinds: 'fallback',
      locale: 'zh',
    });
    expect(fallback.ok).toBe(true);
    if (!fallback.ok) return;
    expect(fallback.value.figures[0]?.svg).toContain('<svg');
    expect(fallback.value.figures[1]?.svg).toContain(
      'data-link="cross-structure"',
    );
  });
});
