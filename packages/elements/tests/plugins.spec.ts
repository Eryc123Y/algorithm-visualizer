/**
 * `<algo-player>` integration tests for third-party structure kind plugins
 * and `unknown-custom-kinds="fallback"` placeholder rendering (ADR 0050).
 */
import { afterEach, describe, expect, it } from 'vitest';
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

import '../src/define.ts';
import type { AlgoPlayer } from '../src/index.ts';

afterEach(() => {
  document.body.replaceChildren();
});

const settled = (el: AlgoPlayer) =>
  new Promise<'load' | 'error'>((resolve) => {
    el.addEventListener('algo-load', () => resolve('load'), { once: true });
    el.addEventListener('algo-error', () => resolve('error'), { once: true });
  });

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
    normalizeDecl: (d) => d,
    declIds: noIds,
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

const doc = {
  version: '1.0',
  structures: {
    cnt: { kind: 'demo:counter', label: 'Count', value: 10 },
  },
  steps: [
    {
      actions: [{ target: 'cnt', type: 'add', delta: 20 }],
      meta: { id: 'add', narration: 'Add 20.' },
    },
  ],
};

describe('<algo-player> third-party structure kinds (ADR 0050)', () => {
  it('fails with UNKNOWN_KIND when no plugin is supplied, and loads once plugins are attached', async () => {
    const el = document.createElement('algo-player');
    document.body.append(el);
    const first = settled(el);
    el.visualization = doc;
    expect(await first).toBe('error');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('.errors')?.textContent).toContain(
      'UNKNOWN_KIND',
    );

    const second = settled(el);
    el.plugins = [counterPlugin];
    expect(await second).toBe('load');
    await el.updateComplete;
    expect(el.length).toBe(1);
    el.next();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('svg.scene')?.textContent).toContain(
      '30',
    );
  });

  it('renders a safe fallback placeholder when unknown-custom-kinds="fallback" is set', async () => {
    const el = document.createElement('algo-player');
    el.setAttribute('unknown-custom-kinds', 'fallback');
    document.body.append(el);
    const done = settled(el);
    el.visualization = doc;
    expect(await done).toBe('load');
    await el.updateComplete;
    expect(el.length).toBe(1);
    expect(el.shadowRoot!.querySelector('svg.scene')?.textContent).toContain(
      'demo:counter',
    );
    el.next();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('svg.scene')?.textContent).toContain(
      'add (1)',
    );
  });
});
