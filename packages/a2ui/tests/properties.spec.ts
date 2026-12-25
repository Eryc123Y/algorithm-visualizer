/**
 * Property-based tests for `@algomotion/a2ui` (ADR 0051):
 * verifies deterministic canonical serialization, component graph validity,
 * and state-machine invariants across random action sequences and locales.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  canonicalJson,
  createA2uiSession,
  serializeA2uiJsonl,
  type UpdateComponentsMessage,
  type UpdateDataModelMessage,
} from '../src/index.ts';

const RUNS = Math.max(20, Number(process.env['FUZZ_RUNS'] ?? 60));
const TIMEOUT = Math.max(30_000, RUNS * 50);
const params = {
  numRuns: RUNS,
  ...(process.env['FUZZ_SEED']
    ? { seed: Number(process.env['FUZZ_SEED']) }
    : {}),
};

describe('@algomotion/a2ui properties (ADR 0051)', () => {
  it(
    'canonicalJson is permutation-invariant for arbitrary plain JSON objects',
    () => {
      const jsonVal = fc.jsonValue().filter((v) => v !== undefined);
      fc.assert(
        fc.property(
          fc.dictionary(fc.string({ minLength: 1, maxLength: 12 }), jsonVal, {
            minKeys: 1,
            maxKeys: 10,
          }),
          (dict) => {
            const entries = Object.entries(dict);
            const reversed = Object.fromEntries([...entries].reverse());
            expect(canonicalJson(dict)).toBe(canonicalJson(reversed));
            expect(JSON.parse(canonicalJson(dict))).toEqual(
              JSON.parse(canonicalJson(reversed)),
            );
          },
        ),
        params,
      );
    },
    TIMEOUT,
  );

  it(
    'session navigation stays bounded in [0, frames - 1] and produces deterministic JSONL',
    () => {
      const doc = {
        version: '1.0',
        title: 'Array Trace',
        structures: { a: { kind: 'array', initial: [4, 2, 7, 1] } },
        steps: [
          {
            actions: [{ target: 'a', type: 'compare', i: 0, j: 1 }],
            meta: { id: 'cmp', narration: 'Compare 4 and 2.' },
          },
          {
            actions: [{ target: 'a', type: 'swap', i: 0, j: 1 }],
            meta: { id: 'swp', narration: 'Swap 4 and 2.' },
          },
          {
            actions: [{ target: 'a', type: 'highlight', indices: [0, 1] }],
            meta: { id: 'hl', narration: 'Highlight prefix.' },
          },
        ],
      };

      const opArb = fc.oneof(
        fc.constant({ name: 'prev' as const }),
        fc.constant({ name: 'next' as const }),
        fc.constant({ name: 'first' as const }),
        fc.constant({ name: 'last' as const }),
        fc.record({
          name: fc.constant('seek' as const),
          frame: fc.integer({ min: 0, max: 3 }),
        }),
        fc.record({
          name: fc.constant('select_theme' as const),
          theme: fc.constantFrom('light', 'dark', 'textbook', 'print'),
        }),
      );

      fc.assert(
        fc.property(
          fc.constantFrom<'en' | 'zh'>('en', 'zh'),
          fc.array(opArb, { minLength: 1, maxLength: 12 }),
          (locale, ops) => {
            const s1 = createA2uiSession(
              { document: doc },
              { surfaceId: 'prop-1', locale },
            );
            const s2 = createA2uiSession(
              { document: doc },
              { surfaceId: 'prop-1', locale },
            );
            expect(s1.ok).toBe(true);
            expect(s2.ok).toBe(true);
            if (!s1.ok || !s2.ok) return;

            const init1 = s1.value.initialMessages();
            const init2 = s2.value.initialMessages();
            expect(serializeA2uiJsonl(init1)).toBe(serializeA2uiJsonl(init2));
            const comps = (init1[1] as UpdateComponentsMessage).updateComponents
              .components;
            expect(comps[0]?.id).toBe('root');

            for (const op of ops) {
              const payload =
                op.name === 'seek'
                  ? {
                      version: '1.0',
                      action: {
                        surfaceId: 'prop-1',
                        name: 'seek',
                        context: { frame: op.frame },
                      },
                    }
                  : op.name === 'select_theme'
                    ? {
                        version: '1.0',
                        action: {
                          surfaceId: 'prop-1',
                          name: 'select_theme',
                          context: { theme: op.theme },
                        },
                      }
                    : {
                        version: '1.0',
                        action: { surfaceId: 'prop-1', name: op.name },
                      };
              const r1 = s1.value.handleAction(payload);
              const r2 = s2.value.handleAction(payload);
              expect(r1.ok).toBe(true);
              expect(r2.ok).toBe(true);
              if (!r1.ok || !r2.ok) return;

              expect(s1.value.state.frame).toBeGreaterThanOrEqual(0);
              expect(s1.value.state.frame).toBeLessThan(s1.value.frames);
              expect(serializeA2uiJsonl(r1.value)).toBe(
                serializeA2uiJsonl(r2.value),
              );
              const model = (r1.value[0] as UpdateDataModelMessage)
                .updateDataModel.value as Record<string, unknown>;
              expect(model['frame']).toBe(s1.value.state.frame);
              expect(model['theme']).toBe(s1.value.state.theme);
            }
          },
        ),
        params,
      );
    },
    TIMEOUT,
  );
});
