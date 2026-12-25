/**
 * Property-based tests for third-party structure kind plugins and safe
 * fallback rendering (ADR 0050).
 */
import type { Locale } from '@algomotion/spec';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  createPluginRegistry,
  layoutTrace,
  loadTrace,
} from '../../src/index.ts';
import {
  ringBufferPlugin,
  type RingBufferState,
} from '../fixtures/ring-buffer-plugin.ts';
import { fitProblems, overlapProblems, sceneProblems } from '../scene-check.ts';
import { RUNS } from './random.ts';

const TIMEOUT = Math.max(30_000, RUNS * 100);
const params = {
  numRuns: RUNS,
  ...(process.env['FUZZ_SEED']
    ? { seed: Number(process.env['FUZZ_SEED']) }
    : {}),
};

const registry = createPluginRegistry([ringBufferPlugin]);

describe('third-party structure kind properties (ADR 0050)', () => {
  it(
    'ringBufferPlugin agrees with queue reference model, checkpoints, and scene invariants',
    () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 1, max: 6 }),
          fc.array(
            fc.oneof(
              fc.record({
                op: fc.constant('enq' as const),
                value: fc.integer({ min: -99, max: 999 }),
              }),
              fc.record({ op: fc.constant('deq' as const) }),
            ),
            { minLength: 1, maxLength: 12 },
          ),
          (capacity, ops) => {
            const queue: number[] = [];
            const steps: {
              actions: { target: string; type: string; element?: number }[];
            }[] = [];
            for (const op of ops) {
              if (op.op === 'enq' && queue.length < capacity) {
                queue.push(op.value);
                steps.push({
                  actions: [
                    { target: 'buf', type: 'enqueue', element: op.value },
                  ],
                });
              } else if (op.op === 'deq' && queue.length > 0) {
                queue.shift();
                steps.push({
                  actions: [{ target: 'buf', type: 'dequeue' }],
                });
              }
            }
            const doc = {
              version: '1.0',
              structures: {
                buf: { kind: 'acme:ring-buffer', capacity, initial: [] },
              },
              steps,
            };
            const t1 = loadTrace(doc, {
              plugins: registry,
              checkpointInterval: 1,
            });
            const t4 = loadTrace(doc, {
              plugins: registry,
              checkpointInterval: 4,
            });
            expect(t1.ok).toBe(true);
            expect(t4.ok).toBe(true);
            if (!t1.ok || !t4.ok) return;

            const finalState = t4.value.frame(t4.value.length).state['buf']!
              .state as RingBufferState;
            const live: number[] = [];
            for (let k = 0; k < finalState.data.count; k++) {
              const slot =
                finalState.data.slots[(finalState.data.head + k) % capacity]!;
              live.push(slot.value as number);
            }
            expect(live).toEqual(queue);

            const laid = layoutTrace(t4.value);
            const size0 = {
              w: laid.sceneAt(0).width,
              h: laid.sceneAt(0).height,
            };
            for (let f = 0; f <= t4.value.length; f++) {
              expect(t4.value.frame(f).state).toEqual(t1.value.frame(f).state);
              const scene = laid.sceneAt(f);
              expect({ w: scene.width, h: scene.height }).toEqual(size0);
              expect(sceneProblems(scene)).toEqual([]);
              expect(fitProblems(scene)).toEqual([]);
              expect(overlapProblems(scene)).toEqual([]);
            }
          },
        ),
        params,
      );
    },
    TIMEOUT,
  );

  it(
    'fallback rendering satisfies scene, fit, overlap, and constant-canvas invariants across locales',
    () => {
      const seg = fc.stringMatching(/^[a-z][a-z0-9]{0,10}$/);
      const actionType = fc.stringMatching(/^[a-z][a-z0-9-]{0,18}$/);
      fc.assert(
        fc.property(
          seg.filter((s) => s !== 'algomotion' && s !== 'core'),
          seg,
          fc.array(actionType, { minLength: 0, maxLength: 6 }),
          fc.constantFrom<Locale>('en', 'zh'),
          (ns, name, actions, locale) => {
            const doc = {
              version: '1.0',
              structures: {
                ext: { kind: `${ns}:${name}`, data: [1, 2, 3] },
              },
              steps: actions.map((type, i) => ({
                actions: [{ target: 'ext', type, seq: i }],
              })),
            };
            const loaded = loadTrace(doc, { unknownCustomKinds: 'fallback' });
            expect(loaded.ok).toBe(true);
            if (!loaded.ok) return;
            const laid = layoutTrace(loaded.value, { locale });
            const size0 = {
              w: laid.sceneAt(0).width,
              h: laid.sceneAt(0).height,
            };
            for (let f = 0; f <= loaded.value.length; f++) {
              const scene = laid.sceneAt(f);
              expect({ w: scene.width, h: scene.height }).toEqual(size0);
              expect(sceneProblems(scene)).toEqual([]);
              expect(fitProblems(scene)).toEqual([]);
              expect(overlapProblems(scene)).toEqual([]);
            }
          },
        ),
        params,
      );
    },
    TIMEOUT,
  );
});
