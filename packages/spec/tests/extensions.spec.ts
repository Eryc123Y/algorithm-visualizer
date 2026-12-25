/**
 * Protocol-layer conformance tests for third-party structure kinds (ADR 0050):
 * namespaced kind validation, immutable SpecExtensionRegistry, strict built-in
 * preservation, registered custom kind lifecycle, cross-structure link locator
 * checks, and bounded prototype-safe fallback parsing.
 */
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  createSpecRegistry,
  Element,
  ElementId,
  ElementInput,
  FALLBACK_LIMITS,
  isBuiltInKindName,
  isCustomKindName,
  isElement,
  kindNames,
  LIMITS,
  noIds,
  parseVisualization,
  Place,
  typesOf,
  type CustomKindSpec,
  type CustomKindTypes,
} from '../src/index.ts';

const RingDecl = z.strictObject({
  kind: z.literal('acme:ring-buffer'),
  capacity: z.int().min(1).max(32),
  initial: z.array(Element).max(32),
  label: z.string().max(LIMITS.textLength).optional(),
  place: Place.optional(),
});

const RingDeclInput = z.strictObject({
  kind: z.literal('acme:ring-buffer'),
  capacity: z.int().min(1).max(32),
  initial: z.array(ElementInput).max(32).default([]),
  label: z.string().max(LIMITS.textLength).optional(),
  place: Place.optional(),
});

const RingAction = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('enqueue'), element: Element }),
  z.strictObject({ type: z.literal('dequeue') }),
  z.strictObject({
    type: z.literal('highlight'),
    ids: z.array(ElementId).max(32),
  }),
]);

const RingActionInput = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('enqueue'), element: ElementInput }),
  z.strictObject({ type: z.literal('dequeue') }),
  z.strictObject({
    type: z.literal('highlight'),
    ids: z.array(ElementId).max(32),
  }),
]);

interface RingTypes extends CustomKindTypes {
  decl: z.infer<typeof RingDecl>;
  declInput: z.infer<typeof RingDeclInput>;
  action: z.infer<typeof RingAction>;
  actionInput: z.infer<typeof RingActionInput>;
}

const ringSpec: CustomKindSpec<RingTypes> = {
  kind: 'acme:ring-buffer',
  decl: RingDecl,
  declInput: RingDeclInput,
  action: RingAction,
  actionInput: RingActionInput,
  actionTypes: typesOf(RingAction),
  linkLocators: ['id', 'index'],
  normalizeDecl(input) {
    let next = 0;
    const used = new Set(
      input.initial.filter(isElement).map((entry) => entry.id),
    );
    const initial = input.initial.map((item) => {
      if (isElement(item)) return item;
      while (used.has(`r${next}`)) next += 1;
      const id = `r${next}`;
      used.add(id);
      return { id, value: item };
    });
    return {
      kind: input.kind,
      capacity: input.capacity,
      initial,
      ...(input.label === undefined ? {} : { label: input.label }),
      ...(input.place === undefined ? {} : { place: input.place }),
    };
  },
  declIds: (decl) =>
    decl.initial.map((el, i) => ({ id: el.id, path: ['initial', i, 'id'] })),
  validateDecl(decl) {
    if (decl.initial.length > decl.capacity) {
      return [
        {
          path: ['initial'],
          message: `Initial length ${decl.initial.length} exceeds capacity ${decl.capacity}`,
          hint: 'Increase capacity or provide fewer initial elements.',
        },
      ];
    }
    return [];
  },
  normalizeAction(input, ctx) {
    if (input.type === 'enqueue' && !isElement(input.element)) {
      return {
        type: 'enqueue',
        element: { id: ctx.allocateId('r'), value: input.element },
      };
    }
    return input as z.infer<typeof RingAction>;
  },
  introducedIds: (action) =>
    action.type === 'enqueue'
      ? [{ id: action.element.id, path: ['element', 'id'] }]
      : noIds(),
};

describe('custom kind namespacing (ADR 0050)', () => {
  it('accepts valid lower-case kebab-case namespaced kinds', () => {
    expect(isCustomKindName('acme:ring-buffer')).toBe(true);
    expect(isCustomKindName('cs101:turing-tape')).toBe(true);
    expect(isCustomKindName('a:b')).toBe(true);
  });

  it('rejects bare names, built-ins, reserved namespaces, and malformed names', () => {
    expect(kindNames).toHaveLength(12);
    expect(isBuiltInKindName('array')).toBe(true);
    expect(isBuiltInKindName('acme:ring-buffer')).toBe(false);
    for (const bad of [
      'array',
      'ringBuffer',
      'algomotion:ring',
      'core:ring',
      'Acme:ring',
      'acme:Ring',
      'acme:ring_buffer',
      'acme:-ring',
      'acme:ring-',
      'acme:a--b',
      'acme:a:b',
      ':ring',
      'acme:',
      `${'a'.repeat(33)}:ok`,
      `ok:${'b'.repeat(33)}`,
      '__proto__:x',
      123,
    ]) {
      expect(isCustomKindName(bad), String(bad)).toBe(false);
    }
  });
});

describe('createSpecRegistry validation', () => {
  it('registers valid specs and exposes immutable lookups', () => {
    const reg = createSpecRegistry([ringSpec]);
    expect(reg.has('acme:ring-buffer')).toBe(true);
    expect(reg.get('acme:ring-buffer')).toBe(ringSpec);
    expect(reg.names()).toEqual(['acme:ring-buffer']);
  });

  it('rejects invalid names, reserved namespaces, duplicates, and bad hooks', () => {
    expect(() =>
      createSpecRegistry([{ ...ringSpec, kind: 'ringBuffer' as never }]),
    ).toThrow(TypeError);
    expect(() =>
      createSpecRegistry([{ ...ringSpec, kind: 'algomotion:ring' }]),
    ).toThrow(TypeError);
    expect(() =>
      createSpecRegistry([{ ...ringSpec, kind: 'core:ring' }]),
    ).toThrow(TypeError);
    expect(() => createSpecRegistry([ringSpec, ringSpec])).toThrow(/Duplicate/);
    expect(() =>
      createSpecRegistry([{ ...ringSpec, actionTypes: ['dup', 'dup'] }]),
    ).toThrow(/duplicate action type/);
    expect(() =>
      createSpecRegistry([{ ...ringSpec, linkLocators: ['bogus' as never] }]),
    ).toThrow(/invalid linkLocator/);
    expect(() =>
      createSpecRegistry([
        { ...ringSpec, linkLocators: new Set(['id']) as never },
      ]),
    ).toThrow(/linkLocators must be an array/);
    expect(() =>
      createSpecRegistry([{ ...ringSpec, decl: {} as never }]),
    ).toThrow(/missing valid Zod schema "decl"/);
    expect(() =>
      parseVisualization(
        {
          version: '1.0',
          structures: { a: { kind: 'array', initial: [1] } },
          steps: [],
        },
        { extensions: null as never },
      ),
    ).toThrow(TypeError);
    expect(() =>
      parseVisualization(
        {
          version: '1.0',
          structures: { a: { kind: 'array', initial: [1] } },
          steps: [],
        },
        { extensions: {} as never },
      ),
    ).toThrow(TypeError);
  });
});

describe('parseVisualization with third-party kinds', () => {
  const sampleDoc = {
    version: '1.3',
    structures: {
      buf: { kind: 'acme:ring-buffer', capacity: 4, initial: [10, 20] },
      arr: { kind: 'array', initial: [1, 2] },
    },
    links: [
      {
        from: { structure: 'arr', index: 0 },
        to: { structure: 'buf', index: 0 },
        label: 'head',
      },
    ],
    steps: [
      {
        actions: [
          { target: 'buf', type: 'enqueue', element: 30 },
          { target: 'buf', type: 'highlight', ids: ['r0'] },
        ],
        meta: { narration: 'Enqueue 30.' },
      },
    ],
  };

  it('rejects unregistered namespaced kinds by default with UNKNOWN_KIND', () => {
    const res = parseVisualization(sampleDoc);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error[0]).toMatchObject({
        code: 'UNKNOWN_KIND',
        path: '$.structures.buf.kind',
      });
    }
  });

  it('still rejects unknown bare kinds with INVALID_SHAPE', () => {
    const res = parseVisualization({
      version: '1.0',
      structures: { x: { kind: 'bogus', initial: [] } },
      steps: [],
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error[0]?.code).toBe('INVALID_SHAPE');
    }
  });

  it('parses, normalizes shorthands, allocates ids, and validates links with registered specs', () => {
    const res = parseVisualization(sampleDoc, { extensions: [ringSpec] });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.structures['buf']).toEqual({
      kind: 'acme:ring-buffer',
      capacity: 4,
      initial: [
        { id: 'r0', value: 10 },
        { id: 'r1', value: 20 },
      ],
    });
    expect(res.value.steps[0]?.actions[0]).toEqual({
      target: 'buf',
      type: 'enqueue',
      element: { id: 'r2', value: 30 },
    });
  });

  it('enforces validateDecl, DUPLICATE_ID, UNKNOWN_ACTION, and linkLocators on custom kinds', () => {
    const overCap = parseVisualization(
      {
        version: '1.0',
        structures: {
          buf: { kind: 'acme:ring-buffer', capacity: 1, initial: [1, 2] },
        },
        steps: [],
      },
      { extensions: [ringSpec] },
    );
    expect(overCap.ok).toBe(false);
    if (!overCap.ok) {
      expect(overCap.error[0]).toMatchObject({
        code: 'INVALID_STRUCTURE',
        path: '$.structures.buf.initial',
      });
    }

    const dupId = parseVisualization(
      {
        version: '1.0',
        structures: {
          buf: {
            kind: 'acme:ring-buffer',
            capacity: 4,
            initial: [{ id: 'x', value: 1 }],
          },
        },
        steps: [
          {
            actions: [
              {
                target: 'buf',
                type: 'enqueue',
                element: { id: 'x', value: 2 },
              },
            ],
          },
        ],
      },
      { extensions: [ringSpec] },
    );
    expect(dupId.ok).toBe(false);
    if (!dupId.ok) {
      expect(dupId.error[0]).toMatchObject({
        code: 'DUPLICATE_ID',
        path: '$.steps[0].actions[0].element.id',
      });
    }

    const badAction = parseVisualization(
      {
        version: '1.0',
        structures: {
          buf: { kind: 'acme:ring-buffer', capacity: 4, initial: [] },
        },
        steps: [{ actions: [{ target: 'buf', type: 'push', value: 1 }] }],
      },
      { extensions: [ringSpec] },
    );
    expect(badAction.ok).toBe(false);
    if (!badAction.ok) {
      expect(badAction.error[0]).toMatchObject({
        code: 'UNKNOWN_ACTION',
        path: '$.steps[0].actions[0].type',
      });
    }

    const badLink = parseVisualization(
      {
        version: '1.3',
        structures: {
          buf: { kind: 'acme:ring-buffer', capacity: 4, initial: [1] },
          arr: { kind: 'array', initial: [1] },
        },
        links: [
          {
            from: { structure: 'arr', index: 0 },
            to: { structure: 'buf', bucket: 0 },
          },
        ],
        steps: [],
      },
      { extensions: [ringSpec] },
    );
    expect(badLink.ok).toBe(false);
    if (!badLink.ok) {
      expect(badLink.error[0]).toMatchObject({
        code: 'INVALID_STRUCTURE',
        path: '$.links[0].to.bucket',
      });
    }
  });

  it('guards against buggy plugin normalizeDecl/normalizeAction spoofing', () => {
    const spoofDeclSpec: CustomKindSpec<RingTypes> = {
      ...ringSpec,
      normalizeDecl: (input) => ({
        ...ringSpec.normalizeDecl(input),
        kind: 'array' as never,
      }),
    };
    const r1 = parseVisualization(
      {
        version: '1.0',
        structures: {
          buf: { kind: 'acme:ring-buffer', capacity: 2, initial: [] },
        },
        steps: [],
      },
      { extensions: [spoofDeclSpec] },
    );
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.error[0]?.code).toBe('INVALID_STRUCTURE');

    const spoofActionSpec: CustomKindSpec<RingTypes> = {
      ...ringSpec,
      normalizeAction: () => ({ type: 'undeclared' }) as never,
    };
    const r2 = parseVisualization(
      {
        version: '1.0',
        structures: {
          buf: { kind: 'acme:ring-buffer', capacity: 2, initial: [] },
        },
        steps: [{ actions: [{ target: 'buf', type: 'dequeue' }] }],
      },
      { extensions: [spoofActionSpec] },
    );
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.error[0]?.code).toBe('INVALID_ACTION');

    // Regression (R1-P1-2): normalizeAction must not spoof `target` or return null.
    const spoofTargetSpec: CustomKindSpec<RingTypes> = {
      ...ringSpec,
      normalizeAction: () =>
        ({ type: 'dequeue', target: 'nonexistent' }) as never,
    };
    const r3 = parseVisualization(
      {
        version: '1.0',
        structures: {
          buf: { kind: 'acme:ring-buffer', capacity: 2, initial: [] },
        },
        steps: [{ actions: [{ target: 'buf', type: 'dequeue' }] }],
      },
      { extensions: [spoofTargetSpec] },
    );
    expect(r3.ok).toBe(false);
    if (!r3.ok) {
      expect(r3.error[0]).toMatchObject({
        code: 'INVALID_ACTION',
        path: '$.steps[0].actions[0].target',
      });
    }

    const nullDeclSpec: CustomKindSpec<RingTypes> = {
      ...ringSpec,
      normalizeDecl: () => null as never,
    };
    const r4 = parseVisualization(
      {
        version: '1.0',
        structures: {
          buf: { kind: 'acme:ring-buffer', capacity: 2, initial: [] },
        },
        steps: [],
      },
      { extensions: [nullDeclSpec] },
    );
    expect(r4.ok).toBe(false);
    if (!r4.ok) expect(r4.error[0]?.code).toBe('INVALID_STRUCTURE');

    const nullActionSpec: CustomKindSpec<RingTypes> = {
      ...ringSpec,
      normalizeAction: () => null as never,
    };
    const r5 = parseVisualization(
      {
        version: '1.0',
        structures: {
          buf: { kind: 'acme:ring-buffer', capacity: 2, initial: [] },
        },
        steps: [{ actions: [{ target: 'buf', type: 'dequeue' }] }],
      },
      { extensions: [nullActionSpec] },
    );
    expect(r5.ok).toBe(false);
    if (!r5.ok) expect(r5.error[0]?.code).toBe('INVALID_ACTION');
  });

  it('keeps registries isolated with zero global leakage', () => {
    const reg = createSpecRegistry([ringSpec]);
    expect(parseVisualization(sampleDoc, { extensions: reg }).ok).toBe(true);
    expect(parseVisualization(sampleDoc).ok).toBe(false);
  });
});

describe('fallback parsing for unregistered custom kinds', () => {
  it('accepts bounded namespaced custom kinds and actions when unknownCustomKinds="fallback"', () => {
    const doc = {
      version: '1.3',
      structures: {
        bloom: {
          kind: 'vendor:bloom-filter',
          label: 'Filter',
          place: 'side',
          bits: [0, 1, 0, 1],
        },
        arr: { kind: 'array', initial: [42] },
      },
      links: [
        {
          from: { structure: 'arr', index: 0 },
          to: { structure: 'bloom', id: 'bit-1' },
        },
      ],
      steps: [
        {
          actions: [
            { target: 'bloom', type: 'set-bit', index: 2 },
            { target: 'arr', type: 'highlight', indices: [0] },
          ],
          meta: { narration: 'Probe bit 2.' },
        },
      ],
    };
    const res = parseVisualization(doc, { unknownCustomKinds: 'fallback' });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.structures['bloom']?.kind).toBe('vendor:bloom-filter');
    expect(res.value.steps[0]?.actions[0]).toEqual({
      target: 'bloom',
      type: 'set-bit',
      index: 2,
    });
  });

  it('rejects dangerous keys, deep nesting, oversized payloads, and reserved namespaces in fallback mode', () => {
    const withProto = JSON.parse(
      '{"version":"1.0","structures":{"b":{"kind":"vendor:bloom","nested":{"__proto__":{"polluted":true}}}},"steps":[]}',
    );
    expect(
      parseVisualization(withProto, { unknownCustomKinds: 'fallback' }).ok,
    ).toBe(false);

    // Regression (R1-P1-1): top-level __proto__ on fallback decl, fallback action, and built-in decl.
    const withTopProtoDecl = JSON.parse(
      '{"version":"1.0","structures":{"b":{"kind":"vendor:bloom","__proto__":{"polluted":true}}},"steps":[]}',
    );
    const protoDeclRes = parseVisualization(withTopProtoDecl, {
      unknownCustomKinds: 'fallback',
    });
    expect(protoDeclRes.ok).toBe(false);
    if (!protoDeclRes.ok) {
      expect(protoDeclRes.error[0]).toMatchObject({
        code: 'INVALID_SHAPE',
        path: '$.structures.b.__proto__',
      });
    }

    const withTopProtoAction = JSON.parse(
      '{"version":"1.0","structures":{"b":{"kind":"vendor:bloom"}},"steps":[{"actions":[{"target":"b","type":"set","__proto__":{"polluted":true}}]}]}',
    );
    expect(
      parseVisualization(withTopProtoAction, { unknownCustomKinds: 'fallback' })
        .ok,
    ).toBe(false);

    const withBuiltInProto = JSON.parse(
      '{"version":"1.0","structures":{"a":{"kind":"array","initial":[1],"__proto__":{"extra":true}}},"steps":[]}',
    );
    expect(parseVisualization(withBuiltInProto).ok).toBe(false);

    const withConstructor = {
      version: '1.0',
      structures: {
        b: { kind: 'vendor:bloom', data: { constructor: 'bad' } },
      },
      steps: [],
    };
    expect(
      parseVisualization(withConstructor, { unknownCustomKinds: 'fallback' })
        .ok,
    ).toBe(false);

    let deep: unknown = 'leaf';
    for (let i = 0; i < FALLBACK_LIMITS.maxDepth + 2; i++)
      deep = { child: deep };
    expect(
      parseVisualization(
        {
          version: '1.0',
          structures: { b: { kind: 'vendor:bloom', deep } },
          steps: [],
        },
        { unknownCustomKinds: 'fallback' },
      ).ok,
    ).toBe(false);

    const huge = Array.from({ length: FALLBACK_LIMITS.maxNodes + 10 }, () => 1);
    expect(
      parseVisualization(
        {
          version: '1.0',
          structures: { b: { kind: 'vendor:bloom', huge } },
          steps: [],
        },
        { unknownCustomKinds: 'fallback' },
      ).ok,
    ).toBe(false);

    // Reserved namespaces and bare unknown kinds are still rejected in fallback mode.
    expect(
      parseVisualization(
        {
          version: '1.0',
          structures: { b: { kind: 'algomotion:secret' } },
          steps: [],
        },
        { unknownCustomKinds: 'fallback' },
      ).ok,
    ).toBe(false);
    expect(
      parseVisualization(
        {
          version: '1.0',
          structures: { b: { kind: 'bogus' } },
          steps: [],
        },
        { unknownCustomKinds: 'fallback' },
      ).ok,
    ).toBe(false);
  });
});
