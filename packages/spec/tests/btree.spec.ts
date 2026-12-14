/**
 * The `btree` kind (ADR 0035), added in 0.6, part of 1.0: its declaration,
 * generated ids, the default root, the shape rules, and its actions.
 */
import { describe, expect, it } from 'vitest';

import {
  actionTypesOf,
  minimumVersion,
  parseVisualization,
  PROTOCOL_FEATURES,
  PROTOCOL_VERSION,
  PROTOCOL_VERSIONS,
  SCHEMA_ID,
  visualizationJsonSchema,
  type VisualizationInput,
} from '../src/index.ts';

const doc = (decl: Record<string, unknown>, actions: unknown[] = []) => ({
  version: '1.0',
  structures: { T: { kind: 'btree', ...decl } },
  steps: actions.length === 0 ? [] : [{ actions }],
});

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

const tree = {
  nodes: [
    { id: 'r', keys: ['G'], children: ['a', 'b'] },
    { id: 'a', keys: ['A', 'C', 'E'] },
    { id: 'b', keys: ['H', 'K'] },
  ],
};

describe('btree (ADR 0035)', () => {
  it('is a kind of 1.0 with thirteen actions', () => {
    expect(actionTypesOf('btree')).toEqual([
      'insertKey',
      'removeKey',
      'setKey',
      'lift',
      'split',
      'grow',
      'merge',
      'shrink',
      'borrow',
      'highlight',
      'settle',
      'pointer',
      'annotate',
    ]);
    expect(
      minimumVersion({
        structures: { T: { kind: 'btree' } },
        steps: [],
      } as unknown as Omit<VisualizationInput, 'version'>),
    ).toBe('1.0');
    expect(errorsOf({ ...doc(tree), version: '0.5' })).toEqual([]);
  });

  it('gives bare keys ids through the tree, and finds the root', () => {
    expect(parsed(doc(tree)).structures['T']).toEqual({
      kind: 'btree',
      nodes: [
        {
          id: 'r',
          keys: [{ id: 'k0', value: 'G' }],
          children: ['a', 'b'],
        },
        {
          id: 'a',
          keys: [
            { id: 'k1', value: 'A' },
            { id: 'k2', value: 'C' },
            { id: 'k3', value: 'E' },
          ],
        },
        {
          id: 'b',
          keys: [
            { id: 'k4', value: 'H' },
            { id: 'k5', value: 'K' },
          ],
        },
      ],
      root: 'r',
    });
  });

  it('is one empty root without nodes', () => {
    expect(parsed(doc({})).structures['T']).toEqual({
      kind: 'btree',
      nodes: [{ id: 'root', keys: [] }],
      root: 'root',
    });
  });

  it('refuses a shape that is not a tree', () => {
    const shape = (nodes: unknown[], root?: string) =>
      errorsOf(doc({ nodes, ...(root === undefined ? {} : { root }) }));
    expect(
      shape([
        { id: 'r', keys: [1, 2], children: ['a'] },
        { id: 'a', keys: [] },
      ]),
    ).toEqual([
      { code: 'INVALID_STRUCTURE', path: '$.structures.T.nodes[0].children' },
    ]);
    expect(
      shape([
        { id: 'r', keys: [1], children: ['a', 'z'] },
        { id: 'a', keys: [] },
      ]),
    ).toEqual([
      {
        code: 'INVALID_STRUCTURE',
        path: '$.structures.T.nodes[0].children[1]',
      },
    ]);
    expect(
      shape([
        { id: 'r', keys: [1] },
        { id: 's', keys: [2] },
      ]),
    ).toEqual([{ code: 'INVALID_STRUCTURE', path: '$.structures.T.root' }]);
    expect(shape([{ id: 'r', keys: [1] }], 'q')).toEqual([
      { code: 'INVALID_STRUCTURE', path: '$.structures.T.root' },
    ]);
    // A key and a node may not share an id.
    expect(
      errorsOf(doc({ nodes: [{ id: 'r', keys: [{ id: 'r', value: 1 }] }] })),
    ).toEqual([
      { code: 'DUPLICATE_ID', path: '$.structures.T.nodes[0].keys[0].id' },
    ]);
    expect(
      errorsOf(
        doc({
          nodes: [{ id: 'r', keys: Array.from({ length: 33 }, (_, k) => k) }],
        }),
      ),
    ).toMatchObject([{ path: '$.structures.T.nodes[0].keys' }]);
    // A node that lists one child twice says so.
    const twice = parseVisualization(
      doc({
        nodes: [
          { id: 'r', keys: [1], children: ['a', 'a'] },
          { id: 'a', keys: [] },
        ],
      }),
    );
    expect(twice.ok ? [] : twice.error.map((e) => e.message)).toContain(
      'Node "r" lists "a" as a child twice',
    );
  });

  it('holds at most 1,000 elements, nodes and keys together', () => {
    // 31 leaves of 31 keys and a root of 30: 32 nodes and 991 keys.
    const leaves = Array.from({ length: 31 }, (_, l) => ({
      id: `l${l}`,
      keys: Array.from({ length: 31 }, (_, k) => l * 100 + k),
    }));
    const root = {
      id: 'r',
      keys: Array.from({ length: 30 }, (_, k) => k * 100 + 50),
      children: leaves.map((l) => l.id),
    };
    expect(errorsOf(doc({ nodes: [root, ...leaves] }))).toEqual([
      { code: 'INVALID_STRUCTURE', path: '$.structures.T.nodes' },
    ]);
    const fewer = {
      ...root,
      keys: root.keys.slice(0, 29),
      children: root.children.slice(0, 30),
    };
    expect(errorsOf(doc({ nodes: [fewer, ...leaves.slice(0, 30)] }))).toEqual(
      [],
    );
  });

  it('gives bare keys ids the author has not used', () => {
    const t = parsed(
      doc({
        nodes: [{ id: 'k0', keys: [{ id: 'k1', value: 1 }, 2, 3] }],
      }),
    ).structures['T'];
    expect(t).toMatchObject({
      nodes: [
        {
          keys: [
            { id: 'k1', value: 1 },
            { id: 'k2', value: 2 },
            { id: 'k3', value: 3 },
          ],
        },
      ],
    });
  });

  it('takes every action, and gives an inserted bare key an id', () => {
    const actions = [
      { target: 'T', type: 'insertKey', node: 'b', index: 2, key: 'M' },
      { target: 'T', type: 'split', node: 'r', index: 0, newNode: 'c' },
      { target: 'T', type: 'grow', newRoot: 's' },
      { target: 'T', type: 'merge', node: 'r', index: 0 },
      { target: 'T', type: 'borrow', node: 'r', child: 0, from: 'right' },
      { target: 'T', type: 'lift', key: 'k1', over: 'k0' },
      { target: 'T', type: 'setKey', key: 'k1', value: 'B' },
      { target: 'T', type: 'removeKey', key: 'k2' },
      { target: 'T', type: 'shrink' },
      { target: 'T', type: 'highlight', keys: ['k1'], nodes: ['a'] },
      { target: 'T', type: 'settle', key: 'k1' },
      { target: 'T', type: 'pointer', name: 'x', node: 'a' },
      { target: 'T', type: 'annotate', node: 'a', text: 'full' },
    ];
    const value = parsed(doc(tree, actions));
    expect(value.steps[0]!.actions[0]).toEqual({
      target: 'T',
      type: 'insertKey',
      node: 'b',
      index: 2,
      key: { id: 'k6', value: 'M' },
    });
    expect(errorsOf(doc(tree, [{ ...actions[1], newNode: 'a' }]))).toEqual([
      { code: 'DUPLICATE_ID', path: '$.steps[0].actions[0].newNode' },
    ]);
  });
});

describe('btree in protocol 1.1: B+ trees (ADR 0046)', () => {
  const doc11 = (decl: Record<string, unknown>, actions: unknown[] = []) => ({
    ...doc(decl, actions),
    version: '1.1',
  });
  const leaves = {
    leafLinks: true,
    nodes: [
      { id: 'r', keys: [30], children: ['a', 'b'] },
      { id: 'a', keys: [10, 20, 25] },
      { id: 'b', keys: [30, 40] },
    ],
  };
  const content = (input: { structures: unknown; steps: unknown }) =>
    ({
      structures: input.structures,
      steps: input.steps,
    }) as unknown as Omit<VisualizationInput, 'version'>;
  const split = { target: 'T', type: 'split', node: 'r', index: 0 };

  it('keeps leafLinks as written, false included, and needs 1.1 for it', () => {
    expect(parsed(doc11(leaves)).structures['T']).toMatchObject({
      leafLinks: true,
    });
    const off = { ...leaves, leafLinks: false };
    expect(parsed(doc11(off)).structures['T']).toMatchObject({
      leafLinks: false,
    });
    expect(minimumVersion(content(doc11(off)))).toBe('1.1');
    expect(minimumVersion(content(doc11(tree)))).toBe('1.0');
  });

  it('takes copy, drop, relabel and links at 1.1', () => {
    const actions = [
      { ...split, newNode: 'c', copy: 's1' },
      {
        target: 'T',
        type: 'borrow',
        node: 'r',
        child: 0,
        from: 'right',
        relabel: true,
      },
      { target: 'T', type: 'merge', node: 'r', index: 0, drop: true },
      { target: 'T', type: 'highlight', links: ['a'] },
    ];
    const value = parsed(doc11(leaves, actions));
    expect(value.steps[0]!.actions).toEqual(actions.map((a) => ({ ...a })));
    expect(minimumVersion(content(doc11(leaves, actions)))).toBe('1.1');
    for (const action of actions)
      expect(
        minimumVersion(content(doc11({ nodes: leaves.nodes }, [action]))),
      ).toBe('1.1');
  });

  it('refuses drop and relabel that are not true', () => {
    expect(
      errorsOf(
        doc11(leaves, [
          { target: 'T', type: 'merge', node: 'r', index: 0, drop: false },
        ]),
      ),
    ).toMatchObject([
      { code: 'INVALID_ACTION', path: '$.steps[0].actions[0].drop' },
    ]);
    expect(
      errorsOf(
        doc11(leaves, [
          {
            target: 'T',
            type: 'borrow',
            node: 'r',
            child: 0,
            from: 'left',
            relabel: false,
          },
        ]),
      ),
    ).toMatchObject([
      { code: 'INVALID_ACTION', path: '$.steps[0].actions[0].relabel' },
    ]);
  });

  it('refuses every 1.1 field in a 1.0 document, the version error first', () => {
    const cases: [Record<string, unknown>, unknown[], string][] = [
      [leaves, [], 'leaf links'],
      [
        { nodes: leaves.nodes },
        [{ target: 'T', type: 'highlight', links: ['a'] }],
        'leaf links',
      ],
      [
        { nodes: leaves.nodes },
        [{ ...split, newNode: 'c', copy: true }],
        'B+ tree separators',
      ],
      [
        { nodes: leaves.nodes },
        [{ target: 'T', type: 'merge', node: 'r', index: 0, drop: true }],
        'B+ tree separators',
      ],
      [
        { nodes: leaves.nodes },
        [
          {
            target: 'T',
            type: 'borrow',
            node: 'r',
            child: 0,
            from: 'right',
            relabel: true,
          },
        ],
        'B+ tree separators',
      ],
    ];
    for (const [decl, actions, name] of cases) {
      const result = parseVisualization(doc(decl, actions));
      expect(result.ok).toBe(false);
      if (result.ok) continue;
      expect(result.error[0]).toMatchObject({
        code: 'VERSION_TOO_OLD',
        path: '$.version',
        hint: 'Set "version" to "1.1".',
      });
      expect(result.error[0]!.message).toBe(
        `The document uses ${name}, which need protocol version "1.1", but its version is "1.0"`,
      );
    }
  });

  it('adds protocol 1.1 with its two features, and a schema of 1.1', () => {
    expect(PROTOCOL_VERSIONS).toEqual(['1.0', '1.1']);
    expect(PROTOCOL_VERSION).toBe('1.1');
    expect(PROTOCOL_FEATURES.map((f) => [f.name, f.since])).toEqual([
      ['leaf links', '1.1'],
      ['B+ tree separators', '1.1'],
    ]);
    expect(SCHEMA_ID).toBe('urn:algomotion:schema:visualization:1.1');
    const schema = visualizationJsonSchema() as {
      properties: { version: { enum: string[] } };
    };
    expect(schema.properties.version.enum).toEqual(['1.0', '1.1']);
    expect(JSON.stringify(schema)).toContain('leafLinks');
  });

  it('counts a field only on an action on a btree', () => {
    const mixed = {
      version: '1.0',
      structures: { T: { kind: 'btree' }, a: { kind: 'array', initial: [1] } },
      steps: [{ actions: [{ target: 'a', type: 'highlight', indices: [0] }] }],
    };
    expect(minimumVersion(content(mixed))).toBe('1.0');
    expect(errorsOf(mixed)).toEqual([]);
  });

  describe('generated copy ids in parseAction', () => {
    it('gives copy: true a fresh key id, with no DUPLICATE_ID', () => {
      const value = parsed(
        doc11(leaves, [{ ...split, newNode: 'c', copy: true }]),
      );
      // The declaration used k0 to k5.
      expect(value.steps[0]!.actions[0]).toMatchObject({ copy: 'k6' });
      const later = parsed(
        doc11(leaves, [
          { target: 'T', type: 'insertKey', node: 'b', index: 2, key: 50 },
          { ...split, newNode: 'c', copy: true },
        ]),
      );
      expect(later.steps[0]!.actions[1]).toMatchObject({ copy: 'k7' });
    });

    it('also when earlier actions used k0, k1, … by name', () => {
      const value = parsed(
        doc11(
          {
            leafLinks: true,
            nodes: [{ id: 'r', keys: [{ id: 'x', value: 1 }] }],
          },
          [
            {
              target: 'T',
              type: 'insertKey',
              node: 'r',
              index: 1,
              key: { id: 'k0', value: 2 },
            },
            {
              target: 'T',
              type: 'insertKey',
              node: 'r',
              index: 2,
              key: { id: 'k1', value: 3 },
            },
            { target: 'T', type: 'grow', newRoot: 'g' },
            {
              target: 'T',
              type: 'split',
              node: 'g',
              index: 0,
              newNode: 'n',
              copy: true,
            },
          ],
        ),
      );
      expect(value.steps[0]!.actions[3]).toMatchObject({ copy: 'k2' });
    });

    it('never gives the copy the id of newNode', () => {
      const value = parsed(
        doc11(
          {
            leafLinks: true,
            nodes: [
              {
                id: 'r',
                keys: [
                  { id: 'x', value: 1 },
                  { id: 'y', value: 2 },
                ],
              },
            ],
          },
          [
            { target: 'T', type: 'grow', newRoot: 'g' },
            {
              target: 'T',
              type: 'split',
              node: 'g',
              index: 0,
              newNode: 'k0',
              copy: true,
            },
          ],
        ),
      );
      const action = value.steps[0]!.actions[1] as {
        newNode: string;
        copy: string;
      };
      expect(action.newNode).toBe('k0');
      expect(action.copy).toBe('k1');
    });

    it('refuses an explicit copy that repeats an id of the trace or newNode', () => {
      expect(
        errorsOf(doc11(leaves, [{ ...split, newNode: 'c', copy: 'k0' }])),
      ).toEqual([{ code: 'DUPLICATE_ID', path: '$.steps[0].actions[0].copy' }]);
      expect(
        errorsOf(doc11(leaves, [{ ...split, newNode: 'c', copy: 'a' }])),
      ).toEqual([{ code: 'DUPLICATE_ID', path: '$.steps[0].actions[0].copy' }]);
      expect(
        errorsOf(doc11(leaves, [{ ...split, newNode: 'c', copy: 'c' }])),
      ).toEqual([{ code: 'DUPLICATE_ID', path: '$.steps[0].actions[0].copy' }]);
      expect(
        errorsOf(
          doc11(leaves, [
            { ...split, newNode: 'c', copy: 's' },
            { target: 'T', type: 'grow', newRoot: 's' },
          ]),
        ),
      ).toEqual([
        { code: 'DUPLICATE_ID', path: '$.steps[0].actions[1].newRoot' },
      ]);
    });

    it('keeps the 1.0 shorthands checked as before', () => {
      // A bare insertKey value gets a fresh id; an element repeating one is refused.
      const value = parsed(
        doc(tree, [
          { target: 'T', type: 'insertKey', node: 'b', index: 0, key: 'B' },
        ]),
      );
      expect(value.steps[0]!.actions[0]).toMatchObject({ key: { id: 'k6' } });
      expect(
        errorsOf(
          doc(tree, [
            {
              target: 'T',
              type: 'insertKey',
              node: 'b',
              index: 0,
              key: { id: 'k1', value: 'B' },
            },
          ]),
        ),
      ).toEqual([
        { code: 'DUPLICATE_ID', path: '$.steps[0].actions[0].key.id' },
      ]);
      // Another kind's shorthand: a bare linked-list element.
      const other = parseVisualization({
        version: '1.0',
        structures: { L: { kind: 'linkedList', initial: [1] } },
        steps: [
          { actions: [{ target: 'L', type: 'insert', index: 1, element: 2 }] },
        ],
      });
      expect(other.ok && other.value.steps[0]!.actions[0]).toMatchObject({
        element: { id: 'e1' },
      });
    });
  });
});
