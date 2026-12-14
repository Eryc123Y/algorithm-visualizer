/**
 * The `skipList` kind (ADR 0047, protocol 1.2): its declaration, reserved
 * `"head"` id, generated node ids, shape rules, actions, and version 1.2
 * gating.
 */
import { describe, expect, it } from 'vitest';

import {
  actionTypesOf,
  checkFeatures,
  kindNames,
  MAX_SKIP_LIST_LEVEL,
  minimumVersion,
  parseVisualization,
  PROTOCOL_FEATURES,
  PROTOCOL_VERSION,
  PROTOCOL_VERSIONS,
  SCHEMA_ID,
  SKIP_LIST_HEAD,
  skipListSpec,
  visualizationJsonSchema,
  type VisualizationInput,
} from '../src/index.ts';

const doc = (
  decl: Record<string, unknown>,
  actions: unknown[] = [],
  version = '1.2',
) => ({
  version,
  structures: { S: { kind: 'skipList', ...decl } },
  steps: actions.length === 0 ? [] : [{ actions }],
});

const content = (input: { structures: unknown; steps: unknown }) =>
  ({
    structures: input.structures,
    steps: input.steps,
  }) as unknown as Omit<VisualizationInput, 'version'>;

const errorsOf = (input: unknown) => {
  const result = parseVisualization(input);
  return result.ok
    ? []
    : result.error.map(({ code, path }) => ({ code, path }));
};

const parsed = (input: unknown) => {
  const result = parseVisualization(input);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
};

const list = {
  maxLevel: 3,
  nodes: [
    { id: 'n0', value: 10, height: 1 },
    { id: 'n1', value: 20, height: 3 },
    { id: 'n2', value: 30, height: 1 },
    { id: 'n3', value: 40, height: 2 },
  ],
};

describe('skipList (ADR 0047, protocol 1.2)', () => {
  it('adds protocol 1.2, the skipList kind and its five actions', () => {
    expect(PROTOCOL_VERSIONS).toEqual(['1.0', '1.1', '1.2']);
    expect(PROTOCOL_VERSION).toBe('1.2');
    expect(PROTOCOL_FEATURES.map((f) => [f.name, f.since])).toEqual([
      ['leaf links', '1.1'],
      ['B+ tree separators', '1.1'],
      ['skip lists', '1.2'],
    ]);
    expect(SCHEMA_ID).toBe('urn:algomotion:schema:visualization:1.2');
    expect(kindNames).toHaveLength(12);
    expect(kindNames.at(-1)).toBe('skipList');
    expect(actionTypesOf('skipList')).toEqual([
      'insert',
      'remove',
      'highlight',
      'settle',
      'pointer',
    ]);
    expect(MAX_SKIP_LIST_LEVEL).toBe(16);
    expect(SKIP_LIST_HEAD).toBe('head');

    const schema = visualizationJsonSchema() as {
      properties: { version: { enum: string[] } };
    };
    expect(schema.properties.version.enum).toEqual(['1.0', '1.1', '1.2']);
    expect(JSON.stringify(schema)).toContain('skipList');
  });

  it('defaults nodes to [] and generates e0, e1, ... skipping written ids', () => {
    expect(parsed(doc({ maxLevel: 4 })).structures['S']).toEqual({
      kind: 'skipList',
      maxLevel: 4,
      nodes: [],
    });

    const mixed = parsed(
      doc({
        maxLevel: 4,
        nodes: [
          { value: 10, height: 1 },
          { id: 'e0', value: 20, height: 2 },
          { value: 30, height: 3 },
          { id: 'e2', value: 40, height: 1 },
          { value: 50, height: 2 },
        ],
      }),
    ).structures['S'];

    expect(mixed).toEqual({
      kind: 'skipList',
      maxLevel: 4,
      nodes: [
        { id: 'e1', value: 10, height: 1 },
        { id: 'e0', value: 20, height: 2 },
        { id: 'e3', value: 30, height: 3 },
        { id: 'e2', value: 40, height: 1 },
        { id: 'e4', value: 50, height: 2 },
      ],
    });
  });

  it('lists "head" first in declIds and refuses a node with id "head"', () => {
    const decl = parsed(doc(list)).structures['S'];
    if (decl?.kind !== 'skipList') throw new Error('expected skipList');
    expect(skipListSpec.declIds(decl)).toEqual([
      { id: 'head', path: [] },
      { id: 'n0', path: ['nodes', 0, 'id'] },
      { id: 'n1', path: ['nodes', 1, 'id'] },
      { id: 'n2', path: ['nodes', 2, 'id'] },
      { id: 'n3', path: ['nodes', 3, 'id'] },
    ]);

    expect(
      errorsOf(
        doc({
          maxLevel: 3,
          nodes: [
            { id: 'n0', value: 10, height: 1 },
            { id: 'head', value: 20, height: 2 },
          ],
        }),
      ),
    ).toEqual([{ code: 'DUPLICATE_ID', path: '$.structures.S.nodes[1].id' }]);

    // Ids are case-sensitive: "Head" is an ordinary id.
    expect(
      errorsOf(
        doc({
          maxLevel: 3,
          nodes: [{ id: 'Head', value: 10, height: 1 }],
        }),
      ),
    ).toEqual([]);
  });

  it('refuses invalid declarations: missing maxLevel, heights > maxLevel, > 1000 cells', () => {
    expect(errorsOf(doc({}))).toMatchObject([
      { code: 'INVALID_SHAPE', path: '$.structures.S.maxLevel' },
    ]);
    expect(errorsOf(doc({ maxLevel: 0 }))).toMatchObject([
      { code: 'INVALID_SHAPE', path: '$.structures.S.maxLevel' },
    ]);
    expect(errorsOf(doc({ maxLevel: 17 }))).toMatchObject([
      { code: 'INVALID_SHAPE', path: '$.structures.S.maxLevel' },
    ]);

    const tooTall = parseVisualization(
      doc({
        maxLevel: 4,
        nodes: [{ id: 'a', value: 10, height: 5 }],
      }),
    );
    expect(tooTall.ok).toBe(false);
    if (!tooTall.ok) {
      expect(tooTall.error).toEqual([
        {
          code: 'INVALID_STRUCTURE',
          path: '$.structures.S.nodes[0].height',
          message: 'Node "a" has height 5, but maxLevel is 4',
          hint: 'Raise maxLevel or lower the height.',
        },
      ]);
    }

    // 250 nodes of height 4 = 1000 cells (accepted); +1 node of height 3 = 1003 (refused).
    const nodes1000 = Array.from({ length: 250 }, (_, k) => ({
      id: `n${k}`,
      value: k,
      height: 4,
    }));
    expect(errorsOf(doc({ maxLevel: 4, nodes: nodes1000 }))).toEqual([]);

    const tooMany = parseVisualization(
      doc({
        maxLevel: 4,
        nodes: [...nodes1000, { id: 'extra', value: 999, height: 3 }],
      }),
    );
    expect(tooMany.ok).toBe(false);
    if (!tooMany.ok) {
      expect(tooMany.error).toEqual([
        {
          code: 'INVALID_STRUCTURE',
          path: '$.structures.S.nodes',
          message:
            'The skip list holds 1003 elements, one per level of each node; at most 1000 are allowed',
        },
      ]);
    }
  });

  it('validates all five actions and rejects invalid action shapes', () => {
    const actions = [
      { target: 'S', type: 'insert', index: 2, element: 25, height: 2 },
      { target: 'S', type: 'remove', node: 'n1' },
      {
        target: 'S',
        type: 'highlight',
        nodes: ['head', 'n0'],
        cells: [{ node: 'head', level: 2 }],
        links: [{ node: 'n0', level: 0 }],
      },
      { target: 'S', type: 'settle', node: 'n2' },
      { target: 'S', type: 'pointer', name: 'x', node: 'head' },
      { target: 'S', type: 'pointer', name: 'x', node: null },
    ];
    const value = parsed(doc(list, actions));
    expect(value.steps[0]!.actions[0]).toEqual({
      target: 'S',
      type: 'insert',
      index: 2,
      element: { id: 'e0', value: 25 },
      height: 2,
    });

    // Level out of schema bounds (negative or >= 16) and height 0 or 17.
    expect(
      errorsOf(
        doc(list, [
          {
            target: 'S',
            type: 'highlight',
            cells: [{ node: 'head', level: 16 }],
          },
        ]),
      ),
    ).toMatchObject([
      { code: 'INVALID_ACTION', path: '$.steps[0].actions[0].cells[0].level' },
    ]);
    expect(
      errorsOf(
        doc(list, [
          { target: 'S', type: 'insert', index: 0, element: 5, height: 0 },
        ]),
      ),
    ).toMatchObject([
      { code: 'INVALID_ACTION', path: '$.steps[0].actions[0].height' },
    ]);
  });

  describe('generated ids and DUPLICATE_ID in parseAction', () => {
    it('gives a bare insert a fresh e... id with no DUPLICATE_ID', () => {
      const value = parsed(
        doc(
          {
            maxLevel: 3,
            nodes: [{ id: 'e0', value: 10, height: 1 }],
          },
          [
            {
              target: 'S',
              type: 'insert',
              index: 1,
              element: { id: 'e1', value: 20 },
              height: 1,
            },
            { target: 'S', type: 'insert', index: 2, element: 30, height: 2 },
          ],
        ),
      );
      expect(value.steps[0]!.actions[1]).toMatchObject({
        element: { id: 'e2', value: 30 },
      });
    });

    it('refuses a written element.id that is "head", declared, or used earlier', () => {
      expect(
        errorsOf(
          doc(list, [
            {
              target: 'S',
              type: 'insert',
              index: 0,
              element: { id: 'head', value: 5 },
              height: 1,
            },
          ]),
        ),
      ).toEqual([
        { code: 'DUPLICATE_ID', path: '$.steps[0].actions[0].element.id' },
      ]);

      expect(
        errorsOf(
          doc(list, [
            {
              target: 'S',
              type: 'insert',
              index: 0,
              element: { id: 'n1', value: 5 },
              height: 1,
            },
          ]),
        ),
      ).toEqual([
        { code: 'DUPLICATE_ID', path: '$.steps[0].actions[0].element.id' },
      ]);

      // Even after removal, an id introduced earlier in the trace cannot be reused.
      expect(
        errorsOf(
          doc(list, [
            {
              target: 'S',
              type: 'insert',
              index: 4,
              element: { id: 'n4', value: 50 },
              height: 1,
            },
            { target: 'S', type: 'remove', node: 'n4' },
            {
              target: 'S',
              type: 'insert',
              index: 4,
              element: { id: 'n4', value: 60 },
              height: 1,
            },
          ]),
        ),
      ).toEqual([
        { code: 'DUPLICATE_ID', path: '$.steps[0].actions[2].element.id' },
      ]);
    });
  });

  describe('version 1.2 gating', () => {
    it('computes minimumVersion as 1.2 with a skipList, else unchanged', () => {
      expect(minimumVersion(content(doc(list)))).toBe('1.2');
      expect(
        minimumVersion(
          content({
            structures: { a: { kind: 'array', initial: [1] } },
            steps: [],
          }),
        ),
      ).toBe('1.0');
      expect(
        minimumVersion(
          content({
            structures: { T: { kind: 'btree', leafLinks: true } },
            steps: [],
          }),
        ),
      ).toBe('1.1');
    });

    it('refuses a skipList in 1.0 and 1.1 documents with VERSION_TOO_OLD first', () => {
      for (const version of ['1.0', '1.1'] as const) {
        const result = parseVisualization(doc(list, [], version));
        expect(result.ok).toBe(false);
        if (result.ok) continue;
        expect(result.error[0]).toEqual({
          code: 'VERSION_TOO_OLD',
          path: '$.version',
          message: `The document uses skip lists, which need protocol version "1.2", but its version is "${version}"`,
          hint: 'Set "version" to "1.2".',
        });
      }

      // Combined 1.1 + 1.2 features in a 1.0 document name both in one error.
      const combined = {
        version: '1.0',
        structures: {
          T: { kind: 'btree', leafLinks: true },
          S: { kind: 'skipList', maxLevel: 3 },
        },
        steps: [],
      };
      const error = checkFeatures(content(combined), '1.0', PROTOCOL_FEATURES);
      expect(error).toEqual({
        code: 'VERSION_TOO_OLD',
        path: '$.version',
        message:
          'The document uses leaf links and skip lists, which need protocol version "1.2", but its version is "1.0"',
        hint: 'Set "version" to "1.2".',
      });
    });
  });
});
