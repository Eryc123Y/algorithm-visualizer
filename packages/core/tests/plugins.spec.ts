/**
 * Engine conformance tests for third-party structure kinds (ADR 0050):
 * plugin registration, replay, checkpoint consistency, cross-structure link
 * interop, safe fallback rendering (EN + ZH), and layout sandbox safety.
 */
import { describe, expect, it } from 'vitest';

import {
  compileTrace,
  createPluginRegistry,
  layoutTrace,
  loadTrace,
  MAX_CUSTOM_SCENE_ITEMS,
  MAX_SCENE_COORD,
  PluginSafetyError,
  resolvePluginRegistry,
  sandboxBlock,
  type Block,
} from '../src/index.ts';
import { createSpecRegistry } from '@algomotion/spec';
import {
  ringBufferPlugin,
  type RingBufferState,
} from './fixtures/ring-buffer-plugin.ts';
import { fitProblems, overlapProblems, sceneProblems } from './scene-check.ts';

describe('third-party structure kind plugins (ADR 0050)', () => {
  const doc = {
    version: '1.3',
    title: 'Ring Buffer Demo',
    structures: {
      producer: { kind: 'array', initial: [10, 20, 30] },
      buf: {
        kind: 'acme:ring-buffer',
        label: 'Ring Buffer',
        capacity: 3,
        initial: [10],
        place: 'side',
      },
    },
    links: [
      {
        id: 'l_head',
        from: { structure: 'producer', index: 0 },
        to: { structure: 'buf', id: 'r0' },
        label: 'head',
      },
    ],
    steps: [
      {
        actions: [{ target: 'buf', type: 'enqueue', element: 20 }],
        links: [
          {
            type: 'link',
            id: 'l_next',
            from: { structure: 'producer', index: 1 },
            to: { structure: 'buf', index: 1 },
          },
        ],
        meta: { id: 'enq', narration: 'Enqueue 20.' },
      },
      {
        actions: [{ target: 'buf', type: 'dequeue' }],
        meta: { id: 'deq', narration: 'Dequeue 10 (prunes l_head).' },
      },
      {
        actions: [{ target: 'buf', type: 'enqueue', element: 30 }],
        meta: { id: 'enq2', narration: 'Enqueue 30.' },
      },
      {
        actions: [{ target: 'buf', type: 'enqueue', element: 40 }],
        meta: { id: 'wrap', narration: 'Wrap around to slot 0.' },
      },
    ],
  };

  it('replays, checkpoints, routes cross-structure links, and passes all scene checks', () => {
    const registry = createPluginRegistry([ringBufferPlugin]);
    const t1 = loadTrace(doc, { plugins: registry, checkpointInterval: 1 });
    const t32 = loadTrace(doc, { plugins: [ringBufferPlugin] });
    expect(t1.ok).toBe(true);
    expect(t32.ok).toBe(true);
    if (!t1.ok || !t32.ok) return;

    const trace = t32.value;
    expect(trace.length).toBe(4);
    for (let f = 0; f <= trace.length; f++) {
      expect(trace.frame(f).state).toEqual(t1.value.frame(f).state);
      expect(trace.frame(f).links).toEqual(t1.value.frame(f).links);
    }

    // Frame 2 dequeued r0, pruning l_head while keeping l_next (index 1).
    expect(trace.frame(1).links?.links.map((l) => l.id)).toEqual([
      'l_head',
      'l_next',
    ]);
    expect(trace.frame(2).links?.links.map((l) => l.id)).toEqual(['l_next']);

    // Frame 4 wrapped around to slot 0.
    const finalBuf = trace.frame(4).state['buf']!.state as RingBufferState;
    expect(finalBuf.data.head).toBe(1);
    expect(finalBuf.data.count).toBe(3);
    expect(finalBuf.data.slots[0]?.value).toBe(40);

    const laid = layoutTrace(trace);
    const baseSize = {
      w: laid.sceneAt(0).width,
      h: laid.sceneAt(0).height,
    };
    for (let f = 0; f <= trace.length; f++) {
      const scene = laid.sceneAt(f);
      expect({ w: scene.width, h: scene.height }).toEqual(baseSize);
      expect(sceneProblems(scene), `frame ${f}`).toEqual([]);
      expect(fitProblems(scene), `frame ${f}`).toEqual([]);
      expect(overlapProblems(scene), `frame ${f}`).toEqual([]);
    }
  });

  it('reports runtime reducer errors from custom plugins with full step paths', () => {
    const overflow = {
      version: '1.0',
      structures: {
        buf: { kind: 'acme:ring-buffer', capacity: 1, initial: [1] },
      },
      steps: [{ actions: [{ target: 'buf', type: 'enqueue', element: 2 }] }],
    };
    const res = loadTrace(overflow, { plugins: [ringBufferPlugin] });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error[0]).toMatchObject({
        code: 'LIMIT_EXCEEDED',
        path: '$.steps[0].actions[0]',
      });
    }
  });

  it('returns INVALID_OPERATION from compileTrace if a custom kind lacks its plugin without fallback', () => {
    const res = compileTrace({
      version: '1.0',
      structures: {
        buf: { kind: 'acme:ring-buffer', capacity: 2, initial: [] },
      },
      steps: [],
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error[0]).toMatchObject({
        code: 'INVALID_OPERATION',
        path: '$.structures.buf.kind',
      });
    }
  });

  it('validates plugin registration invariants', () => {
    expect(() =>
      createPluginRegistry([
        { ...ringBufferPlugin, kind: 'other:mismatch' as never },
      ]),
    ).toThrow(/does not match spec\.kind/);
    expect(() =>
      createPluginRegistry([
        {
          ...ringBufferPlugin,
          runtime: { ...ringBufferPlugin.runtime, layout: null as never },
        },
      ]),
    ).toThrow(/missing required function "layout"/);
  });
});

describe('safe fallback rendering for unregistered custom kinds', () => {
  const unknownDoc = {
    version: '1.3',
    structures: {
      keys: { kind: 'array', initial: ['cat', 'dog'] },
      bf: {
        kind: 'vendor:bloom-filter',
        label: 'Bloom Filter',
        place: 'side',
        bits: [0, 0, 1, 0],
      },
    },
    links: [
      {
        id: 'probe',
        from: { structure: 'keys', index: 0 },
        to: { structure: 'bf', id: 'bit-2' },
        label: 'hash',
      },
    ],
    steps: [
      {
        actions: [
          { target: 'keys', type: 'highlight', indices: [0] },
          { target: 'bf', type: 'insert', key: 'cat' },
        ],
        meta: { narration: 'Insert cat.' },
      },
      {
        actions: [{ target: 'bf', type: 'query', key: 'dog' }],
        meta: { narration: 'Query dog.' },
      },
    ],
  };

  it('renders clean EN and ZH placeholder blocks with cross-structure links and zero scene issues', () => {
    const loaded = loadTrace(unknownDoc, { unknownCustomKinds: 'fallback' });
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    for (const locale of ['en', 'zh'] as const) {
      const laid = layoutTrace(loaded.value, { locale });
      for (let f = 0; f <= loaded.value.length; f++) {
        const scene = laid.sceneAt(f);
        expect(sceneProblems(scene), `${locale} frame ${f}`).toEqual([]);
        expect(fitProblems(scene), `${locale} frame ${f}`).toEqual([]);
        expect(overlapProblems(scene), `${locale} frame ${f}`).toEqual([]);

        const box = scene.items.find((i) => i.key === 'bf/fallback-box');
        const status = scene.items.find((i) => i.key === 'bf/fallback-status');
        expect(box?.type).toBe('box');
        expect(status?.type).toBe('text');
        if (status?.type === 'text') {
          expect(status.text).toContain(
            locale === 'zh' ? '未加载插件' : 'plugin not loaded',
          );
          if (f === 1) expect(status.text).toContain('insert (1)');
          if (f === 2) expect(status.text).toContain('query (2)');
        }
        // Cross-structure link attaches cleanly to bf/fallback-box.
        expect(scene.items.some((i) => i.key === '$links/edge/probe')).toBe(
          true,
        );
      }
    }
  });
});

describe('layout sandbox safety boundaries (sandboxBlock)', () => {
  const validBlock: Block = {
    width: 120,
    height: 60,
    items: [
      {
        type: 'box',
        key: 'buf/cell/0',
        x: 0,
        y: 0,
        width: 52,
        height: 52,
        role: 'default',
        text: '1',
        fontSize: 20,
      },
    ],
  };

  it('allows valid prefixed, finite blocks', () => {
    expect(sandboxBlock('buf', validBlock, 'acme:ring-buffer')).toBe(
      validBlock,
    );
  });

  it('rejects key prefix spoofing ($links or sibling structure)', () => {
    for (const key of ['$links/edge/spoof', 'other/cell/0', 'bare']) {
      try {
        sandboxBlock(
          'buf',
          {
            ...validBlock,
            items: [{ ...validBlock.items[0]!, key }],
          },
          'acme:ring-buffer',
        );
        expect.fail(`Expected KEY_PREFIX_VIOLATION for ${key}`);
      } catch (e) {
        expect(e).toBeInstanceOf(PluginSafetyError);
        expect((e as PluginSafetyError).code).toBe('KEY_PREFIX_VIOLATION');
      }
    }
  });

  it('rejects duplicate keys', () => {
    expect(() =>
      sandboxBlock(
        'buf',
        { ...validBlock, items: [validBlock.items[0]!, validBlock.items[0]!] },
        'acme:ring-buffer',
      ),
    ).toThrow(PluginSafetyError);
  });

  it('rejects non-finite, negative, or oversized block/item geometry', () => {
    expect(() =>
      sandboxBlock('buf', { ...validBlock, width: Number.NaN }, 'acme:x'),
    ).toThrow(PluginSafetyError);
    expect(() =>
      sandboxBlock(
        'buf',
        { ...validBlock, height: MAX_SCENE_COORD + 1 },
        'acme:x',
      ),
    ).toThrow(PluginSafetyError);
    expect(() =>
      sandboxBlock(
        'buf',
        {
          ...validBlock,
          items: [
            {
              ...validBlock.items[0]!,
              x: Number.POSITIVE_INFINITY,
            } as Block['items'][number],
          ],
        },
        'acme:x',
      ),
    ).toThrow(PluginSafetyError);
    expect(() =>
      sandboxBlock(
        'buf',
        {
          ...validBlock,
          items: [
            {
              type: 'edge',
              key: 'buf/e0',
              x1: 0,
              y1: 0,
              x2: 10,
              y2: 10,
              role: 'link',
              directed: true,
              labelAt: 1.5,
              fontSize: 12,
            },
          ],
        },
        'acme:x',
      ),
    ).toThrow(PluginSafetyError);
  });

  it('rejects item counts exceeding MAX_CUSTOM_SCENE_ITEMS', () => {
    const items = Array.from(
      { length: MAX_CUSTOM_SCENE_ITEMS + 1 },
      (_, i) => ({
        type: 'text' as const,
        key: `buf/t/${i}`,
        x: 0,
        y: 0,
        anchor: 'start' as const,
        role: 'label' as const,
        text: 'x',
        fontSize: 12,
      }),
    );
    try {
      sandboxBlock('buf', { width: 100, height: 100, items }, 'acme:x');
      expect.fail('Expected TOO_MANY_ITEMS');
    } catch (e) {
      expect(e).toBeInstanceOf(PluginSafetyError);
      expect((e as PluginSafetyError).code).toBe('TOO_MANY_ITEMS');
    }
  });

  it('rejects malformed edge via bend points with PluginSafetyError (R1-P2-2)', () => {
    expect(() =>
      sandboxBlock(
        'buf',
        {
          width: 100,
          height: 100,
          items: [
            {
              type: 'edge',
              key: 'buf/e0',
              x1: 0,
              y1: 0,
              x2: 10,
              y2: 10,
              role: 'link',
              directed: true,
              via: [null as never],
              fontSize: 12,
            },
          ],
        },
        'acme:x',
      ),
    ).toThrow(PluginSafetyError);
  });

  it('rejects resolveLinkAnchor returning an item outside the structure block (R1-P1-3)', () => {
    const spoofAnchorPlugin = {
      ...ringBufferPlugin,
      runtime: {
        ...ringBufferPlugin.runtime,
        resolveLinkAnchor: () => ({
          type: 'box' as const,
          key: 'spoof/box',
          x: Number.NaN,
          y: Number.POSITIVE_INFINITY,
          width: -50,
          height: 40,
          role: 'default' as const,
          text: '',
          fontSize: 12,
        }),
      },
    };
    const loaded = loadTrace(
      {
        version: '1.3',
        structures: {
          arr: { kind: 'array', initial: [1] },
          buf: { kind: 'acme:ring-buffer', capacity: 2, initial: [1] },
        },
        links: [
          {
            from: { structure: 'arr', index: 0 },
            to: { structure: 'buf', id: 'r0' },
          },
        ],
        steps: [],
      },
      { plugins: [spoofAnchorPlugin] },
    );
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(() => layoutTrace(loaded.value).sceneAt(0)).toThrow(
      PluginSafetyError,
    );
  });

  it('honors spec.linkLocators when runtime.validateLinkEndpoint is omitted (R1-P1-4)', () => {
    const indexNoValidator = {
      ...ringBufferPlugin,
      spec: {
        ...ringBufferPlugin.spec,
        linkLocators: ['id', 'index'] as const,
      },
      runtime: {
        ...ringBufferPlugin.runtime,
        validateLinkEndpoint: undefined,
      },
    };
    const okIndex = loadTrace(
      {
        version: '1.3',
        structures: {
          arr: { kind: 'array', initial: [1] },
          buf: { kind: 'acme:ring-buffer', capacity: 2, initial: [1] },
        },
        links: [
          {
            from: { structure: 'arr', index: 0 },
            to: { structure: 'buf', index: 0 },
          },
        ],
        steps: [],
      },
      { plugins: [indexNoValidator] },
    );
    expect(okIndex.ok).toBe(true);

    const noLinksPlugin = {
      ...indexNoValidator,
      spec: { ...ringBufferPlugin.spec, linkLocators: [] as const },
    };
    const blocked = compileTrace(
      {
        version: '1.3',
        structures: {
          arr: { kind: 'array', initial: [{ id: 'a0', value: 1 }] },
          buf: {
            kind: 'acme:ring-buffer',
            capacity: 2,
            initial: [{ id: 'r0', value: 1 }],
          },
        },
        links: [
          {
            id: 'l0',
            from: { structure: 'arr', index: 0 },
            to: { structure: 'buf', id: 'r0' },
          },
        ],
        steps: [],
      },
      { plugins: [noLinksPlugin] },
    );
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.error[0]?.code).toBe('INVALID_OPERATION');
  });

  it('leaves pointersShown open (undefined) for third-party plugins in layoutTrace (R1-P1-5)', () => {
    const seen: (boolean | undefined)[] = [];
    const spyPlugin = {
      ...ringBufferPlugin,
      runtime: {
        ...ringBufferPlugin.runtime,
        layout: (
          input: Parameters<typeof ringBufferPlugin.runtime.layout>[0],
        ) => {
          seen.push(input.pointersShown);
          return ringBufferPlugin.runtime.layout(input);
        },
      },
    };
    const loaded = loadTrace(
      {
        version: '1.0',
        structures: {
          buf: { kind: 'acme:ring-buffer', capacity: 2, initial: [1] },
        },
        steps: [],
      },
      { plugins: [spyPlugin] },
    );
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    layoutTrace(loaded.value).sceneAt(0);
    expect(seen).toEqual([undefined]);
  });

  it('rejects malformed registry inputs and reserved namespaces in compileTrace (R1-P1-6, R1-P2-2)', () => {
    const specOnly = createSpecRegistry([ringBufferPlugin.spec]);
    expect(() => resolvePluginRegistry(null as never)).toThrow(TypeError);
    expect(() => resolvePluginRegistry({} as never)).toThrow(TypeError);
    expect(() => resolvePluginRegistry(specOnly as never)).toThrow(TypeError);

    const reserved = compileTrace(
      {
        version: '1.0',
        structures: { x: { kind: 'algomotion:reserved' } },
        steps: [],
      },
      { unknownCustomKinds: 'fallback' },
    );
    expect(reserved.ok).toBe(false);
    if (!reserved.ok) expect(reserved.error[0]?.code).toBe('INVALID_OPERATION');
  });
});
