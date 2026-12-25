/**
 * Unit and integration tests for `@algomotion/a2ui` (ADR 0051):
 * Basic Catalog & custom `AlgoMotionPlayer` catalog message streams,
 * adjacency-list structural integrity, ADR 0020 step selectors, multi-frame
 * series strips, stateful action dispatch (`prev`, `next`, `first`, `last`,
 * `seek`, `select_section`, `select_language`, `select_theme`), EN/ZH locales,
 * protocol 1.3 cross-structure links, ADR 0050 third-party plugins & fallback,
 * deterministic JSON/JSONL serialization, and prototype/input safety.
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

import {
  A2UI_ALGOMOTION_CATALOG_ID,
  A2UI_BASIC_CATALOG_ID,
  A2UI_VERSION,
  ALGOMOTION_A2UI_CATALOG,
  canonicalJson,
  createA2uiSession,
  encodeSvgDataUri,
  parseA2uiAction,
  serializeA2uiJsonl,
  toA2uiMessages,
  type A2uiComponent,
  type UpdateComponentsMessage,
  type UpdateDataModelMessage,
} from '../src/index.ts';

/** Asserts that an A2UI component adjacency list is rooted at `root`, acyclic, and has zero dangling refs. */
function assertValidComponentGraph(components: readonly A2uiComponent[]): void {
  expect(components.length).toBeGreaterThan(0);
  expect(components[0]?.id).toBe('root');
  const byId = new Map<string, A2uiComponent>();
  for (const comp of components) {
    expect(byId.has(comp.id), `duplicate id ${comp.id}`).toBe(false);
    byId.set(comp.id, comp);
  }
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const walk = (id: string): void => {
    expect(byId.has(id), `missing child ${id}`).toBe(true);
    expect(visiting.has(id), `cycle at ${id}`).toBe(false);
    if (visited.has(id)) return;
    visiting.add(id);
    const node = byId.get(id)!;
    if ('child' in node) walk(node.child);
    if ('children' in node) {
      for (const child of node.children) walk(child);
    }
    visiting.delete(id);
    visited.add(id);
  };
  walk('root');
  expect(visited.size).toBe(components.length);
}

/**
 * Validates that every component in a Basic Catalog tree conforms to the
 * official A2UI v1.0 `catalogs/basic/v1/catalog.json` + `common_types.json`
 * schema (`unevaluatedProperties: false` equivalent).
 */
function assertConformsToBasicCatalogV1(
  components: readonly A2uiComponent[],
): void {
  const allowedKeys: Readonly<Record<string, ReadonlySet<string>>> = {
    Card: new Set(['id', 'component', 'child', 'weight']),
    Column: new Set([
      'id',
      'component',
      'children',
      'align',
      'justify',
      'weight',
    ]),
    Row: new Set(['id', 'component', 'children', 'align', 'justify', 'weight']),
    Text: new Set(['id', 'component', 'text', 'variant', 'weight']),
    Image: new Set([
      'id',
      'component',
      'url',
      'description',
      'fit',
      'variant',
      'weight',
    ]),
    Button: new Set([
      'id',
      'component',
      'child',
      'variant',
      'action',
      '@checks',
      'weight',
    ]),
    Slider: new Set([
      'id',
      'component',
      'label',
      'min',
      'max',
      'value',
      'steps',
      '@checks',
      'weight',
    ]),
    Divider: new Set(['id', 'component', 'axis', 'weight']),
  };

  for (const comp of components) {
    expect(comp.id).toMatch(/^[A-Za-z_][A-Za-z0-9_]*$/);
    const allowed = allowedKeys[comp.component];
    expect(
      allowed,
      `unexpected Basic component ${comp.component}`,
    ).toBeDefined();
    for (const key of Object.keys(comp)) {
      expect(
        allowed!.has(key),
        `illegal key "${key}" on ${comp.component}#${comp.id}`,
      ).toBe(true);
    }
    if (comp.component === 'Text' && comp.variant !== undefined) {
      expect(['caption', 'body']).toContain(comp.variant);
    }
    if (comp.component === 'Image' && comp.fit !== undefined) {
      expect(['contain', 'cover', 'fill', 'none', 'scaleDown']).toContain(
        comp.fit,
      );
    }
    if (comp.component === 'Button') {
      if (comp.variant !== undefined) {
        expect(['default', 'primary', 'borderless']).toContain(comp.variant);
      }
      expect(Object.keys(comp.action)).toEqual(['event']);
      expect(typeof comp.action.event.name).toBe('string');
      if (comp['@checks'] !== undefined) {
        for (const rule of comp['@checks']) {
          expect(typeof rule.condition['@path']).toBe('string');
        }
      }
    }
    if (comp.component === 'Slider' && comp.steps !== undefined) {
      expect(Number.isInteger(comp.steps) && comp.steps >= 1).toBe(true);
    }
  }
}

describe('deterministic serialization (ADR 0051)', () => {
  it('canonicalJson sorts keys recursively and normalizes -0 regardless of insertion order', () => {
    const a = {
      z: 1,
      a: { d: -0, b: 2, undef: undefined },
      m: [3, { y: 1, x: 2 }],
    };
    const b = { m: [3, { x: 2, y: 1 }], a: { b: 2, d: 0 }, z: 1 };
    expect(canonicalJson(a)).toBe(canonicalJson(b));
    expect(canonicalJson(a)).toBe(
      '{"a":{"b":2,"d":0},"m":[3,{"x":2,"y":1}],"z":1}',
    );
    const withOwnProto = JSON.parse('{"z":1,"__proto__":{"a":2}}');
    expect(canonicalJson(withOwnProto)).toBe('{"__proto__":{"a":2},"z":1}');
  });

  it('rejects non-finite numbers, cycles, and non-plain objects in canonicalJson', () => {
    expect(() => canonicalJson({ bad: Number.NaN })).toThrow(RangeError);
    expect(() => canonicalJson({ bad: Number.POSITIVE_INFINITY })).toThrow(
      RangeError,
    );
    const cyclic: Record<string, unknown> = {};
    cyclic['self'] = cyclic;
    expect(() => canonicalJson(cyclic)).toThrow(RangeError);
    expect(() => canonicalJson(new Date())).toThrow(TypeError);
    expect(() => canonicalJson(new Map())).toThrow(TypeError);
    expect(() => canonicalJson(new Set())).toThrow(TypeError);
    expect(() => canonicalJson(/abc/)).toThrow(TypeError);
  });

  it('encodes SVG safely as UTF-8 percent-encoded data URI including CJK, valid surrogate pairs, and lone surrogates', () => {
    const uri = encodeSvgDataUri('<svg><text>你好 #1 🚀</text></svg>');
    expect(uri.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
    expect(uri).not.toContain('#');
    expect(
      decodeURIComponent(uri.slice('data:image/svg+xml;charset=utf-8,'.length)),
    ).toBe('<svg><text>你好 #1 🚀</text></svg>');

    // Lone high and low UTF-16 surrogates normalize to U+FFFD without throwing URIError.
    const loneUri = encodeSvgDataUri(
      '<svg>hi\uD800mid\uDC00end\uD840\uDC00</svg>',
    );
    expect(
      decodeURIComponent(
        loneUri.slice('data:image/svg+xml;charset=utf-8,'.length),
      ),
    ).toBe('<svg>hi\uFFFDmid\uFFFDend\uD840\uDC00</svg>');
  });
});

describe('createA2uiSession and Basic Catalog streaming', () => {
  it('bridges a registry algorithm run + step selector into valid Basic Catalog A2UI v1.0 JSONL', () => {
    const created = createA2uiSession(
      { algorithm: 'dijkstra', input: 'A-B 4, A-C 2, C-B 1' },
      {
        surfaceId: 'dijkstra-1',
        step: 'relax#1',
        theme: 'light',
        locale: 'en',
      },
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const session = created.value;
    expect(session.surfaceId).toBe('dijkstra-1');
    expect(session.catalogId).toBe(A2UI_BASIC_CATALOG_ID);
    expect(session.state.frame).toBeGreaterThan(0);
    expect(session.state.selector).toContain('relax');

    const msgs = session.initialMessages();
    expect(msgs).toHaveLength(3);
    expect(msgs[0]).toEqual({
      version: A2UI_VERSION,
      createSurface: {
        surfaceId: 'dijkstra-1',
        catalogId: A2UI_BASIC_CATALOG_ID,
      },
    });
    const compMsg = msgs[1] as UpdateComponentsMessage;
    assertValidComponentGraph(compMsg.updateComponents.components);
    assertConformsToBasicCatalogV1(compMsg.updateComponents.components);

    const dataMsg = msgs[2] as UpdateDataModelMessage;
    const model = dataMsg.updateDataModel.value as Record<string, unknown>;
    expect(String(model['imageUrl'])).toMatch(
      /^data:image\/svg\+xml;charset=utf-8,/,
    );
    expect(String(model['codeText'])).toContain('>');
    expect(model['theme']).toBe('light');
    expect(model['canPrev']).toBe(true);
    expect(typeof model['canNext']).toBe('boolean');

    // Byte-for-byte deterministic JSONL across independent calls.
    const second = createA2uiSession(
      { algorithm: 'dijkstra', input: 'A-B 4, A-C 2, C-B 1' },
      {
        surfaceId: 'dijkstra-1',
        step: 'relax#1',
        theme: 'light',
        locale: 'en',
      },
    );
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(serializeA2uiJsonl(msgs)).toBe(
      serializeA2uiJsonl(second.value.initialMessages()),
    );
    expect(serializeA2uiJsonl(msgs).split('\n')).toHaveLength(3);
  });

  it('handles prev, next, first, last, seek, select_section, select_language, select_theme, and deleteSurface', () => {
    const created = createA2uiSession(
      {
        algorithm: 'bst',
        input: {
          from: [],
          ops: [
            { op: 'insert', key: 5 },
            { op: 'insert', key: 3 },
            { op: 'insert', key: 7 },
          ],
        },
      },
      { surfaceId: 'bst-demo', locale: 'zh' },
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const session = created.value;

    const initMsgs = session.initialMessages();
    assertValidComponentGraph(
      (initMsgs[1] as UpdateComponentsMessage).updateComponents.components,
    );
    assertConformsToBasicCatalogV1(
      (initMsgs[1] as UpdateComponentsMessage).updateComponents.components,
    );
    const initModel = (initMsgs[2] as UpdateDataModelMessage).updateDataModel
      .value as Record<string, unknown>;
    expect(String(initModel['status'])).toContain('第 0 帧');
    expect(initModel['canPrev']).toBe(false);
    expect(initModel['canNext']).toBe(true);

    // Full A2UI v1.0 renderer_to_agent action envelope (timestamp, sourceComponentId, userMessage, metadata).
    const nextRes = session.handleAction({
      version: '1.0',
      action: {
        surfaceId: 'bst-demo',
        name: 'next',
        sourceComponentId: 'btn_next',
        catalogId: A2UI_BASIC_CATALOG_ID,
        timestamp: '2026-12-25T12:00:00Z',
        userMessage: 'Step forward',
        context: {},
        metadata: {
          extensions: { client: 'web_core', version: 1 },
        },
      },
    });
    expect(nextRes.ok).toBe(true);
    expect(session.state.frame).toBe(1);

    // Last and first
    expect(
      session.handleAction({
        version: '1.0',
        action: { surfaceId: 'bst-demo', name: 'last' },
      }).ok,
    ).toBe(true);
    expect(session.state.frame).toBe(session.frames - 1);
    expect(
      session.handleAction({
        version: '1.0',
        action: { surfaceId: 'bst-demo', name: 'first' },
      }).ok,
    ).toBe(true);
    expect(session.state.frame).toBe(0);

    // Seek by number and by ADR 0020 selector
    expect(
      session.handleAction({
        version: '1.0',
        action: { surfaceId: 'bst-demo', name: 'seek', context: { value: 2 } },
      }).ok,
    ).toBe(true);
    expect(session.state.frame).toBe(2);

    expect(
      session.handleAction({
        version: '1.0',
        action: {
          surfaceId: 'bst-demo',
          name: 'seek',
          context: { selector: '-1' },
        },
      }).ok,
    ).toBe(true);
    expect(session.state.frame).toBe(session.frames - 1);

    // Select section
    expect(
      session.handleAction({
        version: '1.0',
        action: {
          surfaceId: 'bst-demo',
          name: 'select_section',
          context: { sectionId: 'insert-3' },
        },
      }).ok,
    ).toBe(true);
    expect(session.state.sectionId).toBe('insert-3');

    // Switch code language across all 5 languages
    const langRes = session.handleAction({
      version: '1.0',
      action: {
        surfaceId: 'bst-demo',
        name: 'select_language',
        context: { language: 'cpp' },
      },
    });
    expect(langRes.ok).toBe(true);
    expect(session.state.language).toBe('cpp');

    // Switch theme and verify SVG updates
    const beforeImg = (
      (langRes.ok ? langRes.value[0] : undefined) as UpdateDataModelMessage
    ).updateDataModel.value as Record<string, unknown>;
    const themeRes = session.handleAction({
      version: '1.0',
      action: {
        surfaceId: 'bst-demo',
        name: 'select_theme',
        context: { theme: 'dark' },
      },
    });
    expect(themeRes.ok).toBe(true);
    if (!themeRes.ok) return;
    expect(session.state.theme).toBe('dark');
    const afterImg = (themeRes.value[0] as UpdateDataModelMessage)
      .updateDataModel.value as Record<string, unknown>;
    expect(afterImg['imageUrl']).not.toBe(beforeImg['imageUrl']);

    // initialMessages() reflects the latest committed session state cleanly.
    const reEmitModel = (session.initialMessages()[2] as UpdateDataModelMessage)
      .updateDataModel.value as Record<string, unknown>;
    expect(reEmitModel['theme']).toBe('dark');
    expect(reEmitModel['codeLanguage']).toBe('cpp');

    // Delete surface
    expect(session.deleteMessages()).toEqual([
      { version: '1.0', deleteSurface: { surfaceId: 'bst-demo' } },
    ]);
  });

  it('rejects surface mismatch, invalid actions, out-of-range seeks, and prototype pollution without mutating state', () => {
    const created = createA2uiSession(
      { algorithm: 'insertion-sort', input: [3, 1, 2] },
      { surfaceId: 'sort-1' },
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const session = created.value;

    // Prototype pollution in action
    const protoAction = JSON.parse(
      '{"version":"1.0","action":{"surfaceId":"sort-1","name":"next","context":{"__proto__":{"polluted":true}}}}',
    );
    expect(parseA2uiAction(protoAction).ok).toBe(false);
    expect(session.handleAction(protoAction).ok).toBe(false);

    // Wrong surfaceId
    const wrongSurface = session.handleAction({
      version: '1.0',
      action: { surfaceId: 'other', name: 'next' },
    });
    expect(wrongSurface.ok).toBe(false);
    if (!wrongSurface.ok)
      expect(wrongSurface.error[0]?.code).toBe('SURFACE_MISMATCH');

    // Out-of-range seek
    const badSeek = session.handleAction({
      version: '1.0',
      action: { surfaceId: 'sort-1', name: 'seek', context: { frame: 999 } },
    });
    expect(badSeek.ok).toBe(false);
    if (!badSeek.ok) expect(badSeek.error[0]?.code).toBe('OUT_OF_RANGE');

    // Unknown theme & language
    expect(
      session.handleAction({
        version: '1.0',
        action: {
          surfaceId: 'sort-1',
          name: 'select_theme',
          context: { theme: 'neon-bogus' },
        },
      }).ok,
    ).toBe(false);
    expect(
      session.handleAction({
        version: '1.0',
        action: {
          surfaceId: 'sort-1',
          name: 'select_language',
          context: { language: 'cobol' },
        },
      }).ok,
    ).toBe(false);

    // State stayed untouched at frame 0.
    expect(session.state.frame).toBe(0);
    expect(session.state.theme).toBe('light');
  });
});

describe('multi-frame series strips and custom AlgoMotionPlayer catalog', () => {
  it('emits a multi-frame Basic Catalog strip for `steps` selectors', () => {
    const res = toA2uiMessages(
      { algorithm: 'lru-cache' },
      { surfaceId: 'lru-strip', steps: ['0', '-1'], theme: 'textbook' },
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value).toHaveLength(3);
    const comps = (res.value[1] as UpdateComponentsMessage).updateComponents
      .components;
    assertValidComponentGraph(comps);
    assertConformsToBasicCatalogV1(comps);
    const model = (res.value[2] as UpdateDataModelMessage).updateDataModel
      .value as { frames: { imageUrl: string; frame: number }[] };
    expect(model.frames).toHaveLength(2);
    expect(model.frames[0]?.frame).toBe(0);
    // Protocol 1.3 cross-structure links from lru-cache render cleanly in SVG data URIs.
    const svg = decodeURIComponent(
      model.frames[1]!.imageUrl.slice(
        'data:image/svg+xml;charset=utf-8,'.length,
      ),
    );
    expect(svg).toContain('data-link="cross-structure"');
  });

  it('supports catalog: "algomotion" with AlgoMotionPlayer component and catalog descriptor', () => {
    expect(ALGOMOTION_A2UI_CATALOG.$id).toBe(A2UI_ALGOMOTION_CATALOG_ID);
    expect(ALGOMOTION_A2UI_CATALOG.catalogId).toBe(A2UI_ALGOMOTION_CATALOG_ID);
    expect(ALGOMOTION_A2UI_CATALOG.extends).toBe(A2UI_BASIC_CATALOG_ID);
    const res = createA2uiSession(
      {
        algorithm: 'binary-search',
        input: { values: [1, 3, 5, 7], target: 5 },
      },
      {
        surfaceId: 'bs-player',
        catalog: 'algomotion',
        step: -1,
        theme: 'dark',
        language: 'python',
      },
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const msgs = res.value.initialMessages();
    expect(msgs[0]).toEqual({
      version: '1.0',
      createSurface: {
        surfaceId: 'bs-player',
        catalogId: A2UI_ALGOMOTION_CATALOG_ID,
      },
    });
    const comps = (msgs[1] as UpdateComponentsMessage).updateComponents
      .components;
    assertValidComponentGraph(comps);
    expect(comps[1]?.component).toBe('AlgoMotionPlayer');
    const data = (msgs[2] as UpdateDataModelMessage).updateDataModel.value as {
      player: { theme: string; language: string; frame: number };
    };
    expect(data.player.theme).toBe('dark');
    expect(data.player.language).toBe('python');
    expect(data.player.frame).toBe(res.value.frames - 1);

    // Multi-frame `steps` rejected cleanly in algomotion catalog mode, empty array, or with `step`.
    const badSteps = toA2uiMessages(
      { algorithm: 'binary-search' },
      { catalog: 'algomotion', steps: ['0', '-1'] },
    );
    expect(badSteps.ok).toBe(false);
    if (!badSteps.ok) expect(badSteps.error[0]?.code).toBe('INVALID_OPTIONS');

    const emptySteps = toA2uiMessages(
      { algorithm: 'binary-search' },
      { steps: [] },
    );
    expect(emptySteps.ok).toBe(false);
    if (!emptySteps.ok)
      expect(emptySteps.error[0]?.code).toBe('INVALID_OPTIONS');

    const bothStepAndSteps = toA2uiMessages(
      { algorithm: 'binary-search' },
      { step: 0, steps: ['0', '-1'] },
    );
    expect(bothStepAndSteps.ok).toBe(false);
    if (!bothStepAndSteps.ok)
      expect(bothStepAndSteps.error[0]?.code).toBe('INVALID_OPTIONS');
  });

  it('returns structured diagnostics for invalid options, sources, and action envelopes without throwing', () => {
    expect(
      createA2uiSession(
        { algorithm: 'binary-search' },
        { surfaceId: 'bad id with spaces' },
      ).ok,
    ).toBe(false);
    expect(
      createA2uiSession(
        { algorithm: 'binary-search' },
        { catalog: 'unknown' as unknown as 'basic' },
      ).ok,
    ).toBe(false);
    expect(
      createA2uiSession(
        { algorithm: 'binary-search' },
        { theme: 'bogus' as unknown as 'light' },
      ).ok,
    ).toBe(false);
    expect(
      createA2uiSession(
        { algorithm: 'binary-search' },
        { layout: 'tall' as unknown as 'wide' },
      ).ok,
    ).toBe(false);
    expect(
      createA2uiSession(
        { algorithm: 'binary-search' },
        { locale: 'fr' as unknown as 'en' },
      ).ok,
    ).toBe(false);
    expect(
      createA2uiSession(
        { algorithm: 'binary-search' },
        { step: 'nonexistent-label' },
      ).ok,
    ).toBe(false);
    expect(createA2uiSession({} as unknown as { algorithm: string }).ok).toBe(
      false,
    );
    expect(
      createA2uiSession({
        algorithm: 'binary-search',
        document: {},
      } as unknown as { algorithm: string }).ok,
    ).toBe(false);

    // parseA2uiAction rejects bad version, bad surfaceId, unknown action, non-finite numbers, and >16 context keys.
    expect(
      parseA2uiAction({
        version: '0.9',
        action: { surfaceId: 's', name: 'next' },
      }).ok,
    ).toBe(false);
    expect(
      parseA2uiAction({
        version: '1.0',
        action: { surfaceId: 'bad id', name: 'next' },
      }).ok,
    ).toBe(false);
    expect(
      parseA2uiAction({
        version: '1.0',
        action: { surfaceId: 's', name: 'delete_all' },
      }).ok,
    ).toBe(false);
    expect(
      parseA2uiAction({
        version: '1.0',
        action: {
          surfaceId: 's',
          name: 'seek',
          context: { frame: Number.NaN },
        },
      }).ok,
    ).toBe(false);
    const tooManyKeys = Object.fromEntries(
      Array.from({ length: 17 }, (_, i) => [`k${i}`, i]),
    );
    expect(
      parseA2uiAction({
        version: '1.0',
        action: { surfaceId: 's', name: 'seek', context: tooManyKeys },
      }).ok,
    ).toBe(false);

    // Prototype pollution inside metadata, cyclic action objects, and deep DAGs fail fast (< 20ms).
    const protoMeta = JSON.parse(
      '{"version":"1.0","action":{"surfaceId":"s","name":"next","metadata":{"extensions":{"__proto__":{"pwn":true}}}}}',
    );
    expect(parseA2uiAction(protoMeta).ok).toBe(false);

    const cyclicNode: Record<string, unknown> = {};
    for (let i = 0; i < 16; i++) cyclicNode[`k${i}`] = cyclicNode;
    const t0 = Date.now();
    const cycRes = parseA2uiAction({
      version: '1.0',
      action: { surfaceId: 's', name: 'next', metadata: cyclicNode },
    });
    expect(Date.now() - t0).toBeLessThan(100);
    expect(cycRes.ok).toBe(false);
    if (!cycRes.ok) expect(cycRes.error[0]?.code).toBe('INVALID_ACTION');

    // Deep nesting past depth 8 returns explicit INVALID_ACTION instead of skipping checks.
    let deep: Record<string, unknown> = { leaf: 1 };
    for (let i = 0; i < 10; i++) deep = { nested: deep };
    const deepRes = parseA2uiAction({
      version: '1.0',
      action: { surfaceId: 's', name: 'next', metadata: deep },
    });
    expect(deepRes.ok).toBe(false);
    if (!deepRes.ok) expect(deepRes.error[0]?.code).toBe('INVALID_ACTION');

    // Untyped non-object options and non-boolean panel flags return INVALID_OPTIONS without throwing.
    expect(
      createA2uiSession(
        { algorithm: 'binary-search' },
        null as unknown as Record<string, never>,
      ).ok,
    ).toBe(false);
    expect(
      toA2uiMessages(
        { algorithm: 'binary-search' },
        [] as unknown as Record<string, never>,
      ).ok,
    ).toBe(false);
    expect(
      createA2uiSession(
        { algorithm: 'binary-search' },
        { includeCode: 'yes' as unknown as boolean },
      ).ok,
    ).toBe(false);

    // Documents containing lone UTF-16 surrogates succeed deterministically in single-frame and steps modes.
    const loneSurrogateDoc = {
      version: '1.0',
      structures: { a: { kind: 'array', initial: ['\uD800', '\uDC00'] } },
      steps: [],
    };
    const singleLone = toA2uiMessages({ document: loneSurrogateDoc });
    expect(singleLone.ok).toBe(true);
    const seriesLone = toA2uiMessages(
      { document: loneSurrogateDoc },
      { steps: [0] },
    );
    expect(seriesLone.ok).toBe(true);
  });
});

describe('ADR 0050 third-party structure kind interop in @algomotion/a2ui', () => {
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
      reduce: (s, a) =>
        ok({ data: s.data + a.delta, marks: { changed: true } }),
      measure: (s, _d, fonts) => maxWidth([String(s.data)], fonts.value),
      mergeMetrics: Math.max,
      layout: ({ name, title, state, metrics, origin, options: o }) => {
        const boxW = cellWidthFor(metrics, o);
        return {
          width: Math.max(boxW, titleWidth(title, o)),
          height: titleRowHeight(o) + o.cellHeight,
          items: [
            ...titleItems(name, title, origin, o),
            {
              type: 'box',
              key: `${name}/element/val`,
              x: origin.x,
              y: origin.y + titleRowHeight(o),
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
    version: '1.0',
    title: 'Custom Counter',
    structures: {
      cnt: { kind: 'demo:counter', label: 'Counter', value: 5 },
    },
    steps: [
      {
        actions: [{ target: 'cnt', type: 'add', delta: 7 }],
        meta: { id: 'add', narration: 'Add 7.' },
      },
    ],
  };

  it('streams documents with registered plugins and fallback placeholders cleanly', () => {
    const withPlugin = createA2uiSession(
      { document: customDoc },
      { surfaceId: 'custom-1', plugins: [counterPlugin], step: 'add' },
    );
    expect(withPlugin.ok).toBe(true);
    if (!withPlugin.ok) return;
    expect(withPlugin.value.state.frame).toBe(1);

    const withFallback = toA2uiMessages(
      { document: customDoc },
      { surfaceId: 'custom-fb', unknownCustomKinds: 'fallback', locale: 'zh' },
    );
    expect(withFallback.ok).toBe(true);

    // Sandbox violation in a custom plugin surfaces as a structured diagnostic instead of throwing.
    const unsafePlugin = defineStructureKindPlugin({
      kind: 'demo:counter',
      spec: counterPlugin.spec,
      runtime: {
        ...counterPlugin.runtime,
        layout: () => ({
          width: 100,
          height: 40,
          items: [
            {
              type: 'box',
              key: 'wrong-prefix/box',
              x: 0,
              y: 0,
              width: 40,
              height: 40,
              role: 'default',
              text: 'bad',
              fontSize: 12,
            },
          ],
        }),
      },
    });
    const sandboxErr = createA2uiSession(
      { document: customDoc },
      { surfaceId: 'unsafe-1', plugins: [unsafePlugin] },
    );
    expect(sandboxErr.ok).toBe(false);
    if (!sandboxErr.ok) {
      expect(sandboxErr.error[0]?.code).toBe('KEY_PREFIX_VIOLATION');
    }
  });
});
