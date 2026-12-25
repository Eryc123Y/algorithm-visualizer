/**
 * Protocol 1.3 cross-structure links (ADR 0049): schema, version gating,
 * endpoint-to-kind static validation, generated link ids, and trace-wide id
 * uniqueness.
 */
import { describe, expect, it } from 'vitest';

import {
  checkFeatures,
  LIMITS,
  LINK_ACTION_TYPES,
  minimumVersion,
  parseVisualization,
  PROTOCOL_FEATURES,
  PROTOCOL_VERSION,
  PROTOCOL_VERSIONS,
  SCHEMA_ID,
  visualizationJsonSchema,
  type VisualizationInput,
} from '../src/index.ts';

const baseStructures = {
  A: { kind: 'array', initial: [10, 20] },
  S: { kind: 'stack', initial: [1] },
  Q: { kind: 'queue', initial: [2] },
  L: { kind: 'linkedList', initial: [{ id: 'n0', value: 10 }] },
  T: { kind: 'tree', nodes: [{ id: 'r0', value: 10 }], roots: ['r0'] },
  G: { kind: 'graph', nodes: ['u', 'v'], edges: [] },
  M: { kind: 'table', initial: [[1, 2]] },
  H: {
    kind: 'hashTable',
    size: 3,
    buckets: [[{ id: 'h0', value: 7 }], [], []],
  },
  PQ: { kind: 'priorityQueue', initial: [{ id: 'p0', value: 'A', key: 1 }] },
  B: {
    kind: 'btree',
    nodes: [{ id: 'b0', keys: [{ id: 'k0', value: 5 }] }],
    root: 'b0',
  },
  P: { kind: 'plane', points: [{ id: 'pt0', x: 0, y: 0 }] },
  SL: {
    kind: 'skipList',
    maxLevel: 3,
    nodes: [{ id: 'sn0', value: 5, height: 2 }],
  },
};

const errorsOf = (input: unknown) => {
  const result = parseVisualization(input);
  return result.ok
    ? []
    : result.error.map(({ code, path }) => ({ code, path }));
};

const content = (input: {
  structures: unknown;
  links?: unknown;
  steps: unknown;
}) => input as unknown as Omit<VisualizationInput, 'version'>;

describe('cross-structure links (ADR 0049, protocol 1.3)', () => {
  it('advances protocol metadata and JSON Schema to 1.3', () => {
    expect(PROTOCOL_VERSIONS).toEqual(['1.0', '1.1', '1.2', '1.3']);
    expect(PROTOCOL_VERSION).toBe('1.3');
    expect(PROTOCOL_FEATURES.map((f) => [f.name, f.since])).toEqual([
      ['leaf links', '1.1'],
      ['B+ tree separators', '1.1'],
      ['skip lists', '1.2'],
      ['cross-structure links', '1.3'],
    ]);
    expect(SCHEMA_ID).toBe('urn:algomotion:schema:visualization:1.3');
    expect(LIMITS.links).toBe(256);
    expect(LINK_ACTION_TYPES).toEqual([
      'link',
      'unlink',
      'relink',
      'highlight',
    ]);

    const schema = visualizationJsonSchema() as {
      $id: string;
      properties: {
        version: { enum: string[] };
        links?: unknown;
      };
    };
    expect(schema.$id).toBe('urn:algomotion:schema:visualization:1.3');
    expect(schema.properties.version.enum).toEqual([
      '1.0',
      '1.1',
      '1.2',
      '1.3',
    ]);
    expect(schema.properties.links).toBeDefined();
  });

  it('accepts valid endpoint locators across all twelve structure kinds', () => {
    const doc = {
      version: '1.3',
      structures: baseStructures,
      links: [
        {
          from: { structure: 'A', index: 0 },
          to: { structure: 'T', id: 'r0' },
        },
        { from: { structure: 'A', id: 'e0' }, to: { structure: 'G', id: 'u' } },
        {
          from: { structure: 'S', index: 0 },
          to: { structure: 'Q', index: 0 },
        },
        {
          from: { structure: 'L', index: 0 },
          to: { structure: 'L', id: 'n0' },
        },
      ],
      steps: [],
    };
    // Fix the last link so it connects two distinct structures.
    doc.links[3] = {
      from: { structure: 'M', cell: [0, 1] },
      to: { structure: 'L', id: 'n0' },
    } as never;
    const more = {
      ...doc,
      links: [
        ...doc.links,
        {
          from: { structure: 'H', bucket: 0 },
          to: { structure: 'B', id: 'k0' },
        },
        {
          from: { structure: 'H', id: 'h0' },
          to: { structure: 'PQ', id: 'p0' },
        },
        {
          from: { structure: 'P', id: 'pt0' },
          to: { structure: 'SL', id: 'head', level: 2 },
        },
        {
          from: { structure: 'SL', id: 'sn0', level: 1 },
          to: { structure: 'B', id: 'b0' },
        },
      ],
    };
    const parsed = parseVisualization(more);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.links?.map((l) => l.id)).toEqual([
      'l0',
      'l1',
      'l2',
      'l3',
      'l4',
      'l5',
      'l6',
      'l7',
    ]);
  });

  it('allocates generated link ids avoiding explicit ids declared later', () => {
    const parsed = parseVisualization({
      version: '1.3',
      structures: {
        A: { kind: 'array', initial: [1] },
        B: { kind: 'array', initial: [2] },
      },
      links: [
        {
          from: { structure: 'A', index: 0 },
          to: { structure: 'B', index: 0 },
        },
        {
          id: 'l0',
          from: { structure: 'B', index: 0 },
          to: { structure: 'A', index: 0 },
        },
      ],
      steps: [
        {
          actions: [],
          links: [
            {
              type: 'link',
              from: { structure: 'A', index: 0 },
              to: { structure: 'B', index: 0 },
            },
          ],
        },
      ],
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.links?.map((l) => l.id)).toEqual(['l1', 'l0']);
    expect(parsed.value.steps[0]?.links?.[0]).toMatchObject({
      type: 'link',
      id: 'l2',
    });

    // Omitted initial link id avoids explicit l0 written in step.links (R1-P1-2).
    const crossReserved = parseVisualization({
      version: '1.3',
      structures: {
        A: { kind: 'array', initial: [1] },
        B: { kind: 'array', initial: [2] },
      },
      links: [
        {
          from: { structure: 'A', index: 0 },
          to: { structure: 'B', index: 0 },
        },
      ],
      steps: [
        {
          actions: [],
          links: [
            {
              type: 'link',
              from: { structure: 'B', index: 0 },
              to: { structure: 'A', index: 0 },
            },
            {
              type: 'link',
              id: 'l0',
              from: { structure: 'A', index: 0 },
              to: { structure: 'B', index: 0 },
            },
          ],
        },
      ],
    });
    expect(crossReserved.ok).toBe(true);
    if (crossReserved.ok) {
      expect(crossReserved.value.links?.[0]?.id).toBe('l1');
      expect(
        crossReserved.value.steps[0]?.links?.map((a) =>
          'id' in a ? a.id : '',
        ),
      ).toEqual(['l2', 'l0']);
    }

    // Duplicate explicit id in step.links is still rejected with DUPLICATE_ID.
    expect(
      errorsOf({
        version: '1.3',
        structures: {
          A: { kind: 'array', initial: [1] },
          B: { kind: 'array', initial: [2] },
        },
        steps: [
          {
            actions: [],
            links: [
              {
                type: 'link',
                id: 'l0',
                from: { structure: 'A', index: 0 },
                to: { structure: 'B', index: 0 },
              },
              {
                type: 'link',
                id: 'l0',
                from: { structure: 'B', index: 0 },
                to: { structure: 'A', index: 0 },
              },
            ],
          },
        ],
      }),
    ).toEqual([{ code: 'DUPLICATE_ID', path: '$.steps[0].links[1].id' }]);
  });

  it('rejects unknown targets, wrong kind locators, same-structure links, and empty relink', () => {
    expect(
      errorsOf({
        version: '1.3',
        structures: { A: { kind: 'array', initial: [1] } },
        links: [
          {
            from: { structure: 'A', index: 0 },
            to: { structure: 'missing', index: 0 },
          },
        ],
        steps: [],
      }),
    ).toEqual([{ code: 'UNKNOWN_TARGET', path: '$.links[0].to.structure' }]);

    expect(
      errorsOf({
        version: '1.3',
        structures: {
          A: { kind: 'array', initial: [1] },
          M: { kind: 'table', initial: [[1]] },
        },
        links: [
          {
            from: { structure: 'A', cell: [0, 0] },
            to: { structure: 'M', id: 'x' },
          },
        ],
        steps: [],
      }),
    ).toEqual([
      { code: 'INVALID_STRUCTURE', path: '$.links[0].from.cell' },
      { code: 'INVALID_STRUCTURE', path: '$.links[0].to.id' },
    ]);

    expect(
      errorsOf({
        version: '1.3',
        structures: {
          A: { kind: 'array', initial: [1] },
          T: { kind: 'tree', nodes: [{ id: 'r0', value: 1 }], roots: ['r0'] },
        },
        links: [
          {
            from: { structure: 'A', id: 'e0', level: 1 },
            to: { structure: 'T', bucket: 0 },
          },
        ],
        steps: [],
      }),
    ).toEqual([
      { code: 'INVALID_STRUCTURE', path: '$.links[0].from.level' },
      { code: 'INVALID_STRUCTURE', path: '$.links[0].to.bucket' },
    ]);

    expect(
      errorsOf({
        version: '1.3',
        structures: {
          A: { kind: 'array', initial: [1] },
          B: { kind: 'array', initial: [2] },
        },
        steps: [
          {
            actions: [],
            links: [
              { type: 'bogus', id: 'x' },
              { type: 'relink', id: 'x' },
              {
                type: 'relink',
                id: 'x',
                from: { structure: 'A', index: 0 },
                to: { structure: 'A', index: 0 },
              },
            ],
          },
        ],
      }),
    ).toEqual([
      { code: 'UNKNOWN_ACTION', path: '$.steps[0].links[0].type' },
      { code: 'INVALID_ACTION', path: '$.steps[0].links[1]' },
      { code: 'INVALID_ACTION', path: '$.steps[0].links[2].to.structure' },
    ]);
  });

  it('enforces protocol 1.3 gating and computes minimumVersion cleanly', () => {
    const withTop = {
      structures: {
        A: { kind: 'array', initial: [1] },
        B: { kind: 'array', initial: [2] },
      },
      links: [],
      steps: [],
    };
    const withStep = {
      structures: {
        A: { kind: 'array', initial: [1] },
        B: { kind: 'array', initial: [2] },
      },
      steps: [{ actions: [], links: [] }],
    };
    expect(minimumVersion(content(withTop))).toBe('1.3');
    expect(minimumVersion(content(withStep))).toBe('1.3');

    for (const version of ['1.0', '1.1', '1.2'] as const) {
      const res = parseVisualization({ version, ...withTop });
      expect(res.ok).toBe(false);
      if (res.ok) continue;
      expect(res.error[0]).toEqual({
        code: 'VERSION_TOO_OLD',
        path: '$.version',
        message: `The document uses cross-structure links, which need protocol version "1.3", but its version is "${version}"`,
        hint: 'Set "version" to "1.3".',
      });
    }

    const combined = checkFeatures(
      content({
        structures: {
          T: { kind: 'btree', leafLinks: true },
          S: { kind: 'skipList', maxLevel: 2 },
        },
        links: [],
        steps: [],
      }),
      '1.0',
      PROTOCOL_FEATURES,
    );
    expect(combined).toEqual({
      code: 'VERSION_TOO_OLD',
      path: '$.version',
      message:
        'The document uses leaf links, skip lists and cross-structure links, which need protocol version "1.3", but its version is "1.0"',
      hint: 'Set "version" to "1.3".',
    });
  });
});
