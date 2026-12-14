/**
 * The `btree` kind (ADR 0035) in the engine: each action against states
 * worked out by hand, the errors, marks following keys and nodes, and the
 * drawing: a key keeps its cell through every move, and child edges hang
 * from the gaps between keys.
 */
import { describe, expect, it } from 'vitest';

import {
  btreeKind,
  LEAF_LANE,
  layoutTrace,
  leavesInOrder,
  loadTrace,
  type BTreeState,
  type Scene,
  type SceneBox,
  type SceneEdge,
  type Trace,
} from '../src/index.ts';
import { fitProblems, overlapProblems, sceneProblems } from './scene-check.ts';

type Action = Record<string, unknown>;

function mustLoad(input: unknown): Trace {
  const result = loadTrace(input);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}

const errorsOf = (input: unknown) => {
  const result = loadTrace(input);
  return result.ok
    ? []
    : result.error.map(({ code, path }) => ({ code, path }));
};

const doc = (nodes: unknown[], steps: Action[][]) => ({
  version: '1.0',
  structures: { T: { kind: 'btree', nodes } },
  steps: steps.map((actions) => ({
    actions: actions.map((a) => ({ target: 'T', ...a })),
  })),
});

const stateAt = (trace: Trace, frame?: number) =>
  trace.frame(frame ?? trace.length).state['T']!.state as BTreeState;

/** A state as `node: keys | children`, keys by value, nodes in order. */
const shape = (s: BTreeState) => {
  const byId = new Map(s.data.nodes.map((n) => [n.id, n]));
  const show = (id: string): string => {
    const n = byId.get(id)!;
    const keys = n.keys.map((k) => String(k.value)).join(' ');
    return n.children.length === 0
      ? `[${keys}]`
      : `[${keys}](${n.children.map(show).join(' ')})`;
  };
  return show(s.data.root);
};

/** G with children A C E and H K: a B-tree with t = 2. */
const tree = [
  { id: 'r', keys: [{ id: 'g', value: 'G' }], children: ['a', 'b'] },
  {
    id: 'a',
    keys: [
      { id: 'ka', value: 'A' },
      { id: 'kc', value: 'C' },
      { id: 'ke', value: 'E' },
    ],
  },
  {
    id: 'b',
    keys: [
      { id: 'kh', value: 'H' },
      { id: 'kk', value: 'K' },
    ],
  },
];

describe('btree reducer', () => {
  it('splits around the middle key and grows a new root', () => {
    const trace = mustLoad(
      doc(tree, [
        [{ type: 'split', node: 'r', index: 0, newNode: 'a2' }],
        [
          {
            type: 'insertKey',
            node: 'a',
            index: 1,
            key: { id: 'kb', value: 'B' },
          },
        ],
        [{ type: 'grow', newRoot: 's' }],
      ]),
    );
    expect(shape(stateAt(trace, 1))).toBe('[C G]([A] [E] [H K])');
    expect(shape(stateAt(trace, 2))).toBe('[C G]([A B] [E] [H K])');
    expect(shape(stateAt(trace, 3))).toBe('[](' + '[C G]([A B] [E] [H K]))');
    // The middle key keeps its id as it rises.
    expect(
      stateAt(trace, 1)
        .data.nodes.find((n) => n.id === 'r')!
        .keys.map((k) => k.id),
    ).toEqual(['kc', 'g']);
  });

  it('merges, borrows, lifts and shrinks', () => {
    const trace = mustLoad(
      doc(tree, [
        [{ type: 'borrow', node: 'r', child: 1, from: 'left' }],
        [{ type: 'borrow', node: 'r', child: 0, from: 'right' }],
        [{ type: 'merge', node: 'r', index: 0 }],
        [{ type: 'shrink' }],
      ]),
    );
    expect(shape(stateAt(trace, 1))).toBe('[E]([A C] [G H K])');
    expect(shape(stateAt(trace, 2))).toBe('[G]([A C E] [H K])');
    expect(shape(stateAt(trace, 3))).toBe('[]([A C E G H K])');
    expect(shape(stateAt(trace, 4))).toBe('[A C E G H K]');
    const lifted = mustLoad(
      doc(tree, [[{ type: 'lift', key: 'ke', over: 'g' }]]),
    );
    expect(shape(stateAt(lifted))).toBe('[E]([A C] [H K])');
  });

  it('moves children with a borrow and a merge of inner nodes', () => {
    const inner = [
      { id: 'r', keys: [{ id: 'm', value: 'M' }], children: ['x', 'y'] },
      {
        id: 'x',
        keys: [
          { id: 'd', value: 'D' },
          { id: 'h', value: 'H' },
        ],
        children: ['p', 'q', 'u'],
      },
      { id: 'y', keys: [{ id: 't', value: 'T' }], children: ['v', 'w'] },
      { id: 'p', keys: [{ id: 'a', value: 'A' }] },
      { id: 'q', keys: [{ id: 'f', value: 'F' }] },
      { id: 'u', keys: [{ id: 'j', value: 'J' }] },
      { id: 'v', keys: [{ id: 'p1', value: 'P' }] },
      { id: 'w', keys: [{ id: 'x1', value: 'X' }] },
    ];
    const trace = mustLoad(
      doc(inner, [
        [{ type: 'borrow', node: 'r', child: 1, from: 'left' }],
        [{ type: 'merge', node: 'r', index: 0 }],
      ]),
    );
    expect(shape(stateAt(trace, 1))).toBe(
      '[H]([D]([A] [F]) [M T]([J] [P] [X]))',
    );
    expect(shape(stateAt(trace, 2))).toBe('[]([D H M T]([A] [F] [J] [P] [X]))');
  });

  it('hands a removed node’s pointer and note to the node that stays', () => {
    const trace = mustLoad(
      doc(tree, [
        [
          { type: 'pointer', name: 'x', node: 'b' },
          { type: 'annotate', node: 'b', text: 'right' },
          { type: 'settle', key: 'kh' },
        ],
        [{ type: 'merge', node: 'r', index: 0 }],
        [{ type: 'shrink' }],
      ]),
    );
    expect(stateAt(trace, 2).marks.pointers).toEqual({ x: 'a' });
    expect(stateAt(trace, 2).marks.notes).toEqual({ a: 'right' });
    expect(stateAt(trace, 2).marks.settled).toEqual(['kh']);
    expect(stateAt(trace, 3).data.root).toBe('a');
  });

  it('refuses what would break the shape', () => {
    const one = (action: Action) => errorsOf(doc(tree, [[action]]));
    const at = (field: string) => `$.steps[0].actions[0]${field}`;
    expect(one({ type: 'insertKey', node: 'r', index: 0, key: 1 })).toEqual([
      { code: 'INVALID_OPERATION', path: at('.node') },
    ]);
    expect(one({ type: 'insertKey', node: 'b', index: 3, key: 1 })).toEqual([
      { code: 'OUT_OF_RANGE', path: at('.index') },
    ]);
    expect(one({ type: 'removeKey', key: 'g' })).toEqual([
      { code: 'INVALID_OPERATION', path: at('.key') },
    ]);
    expect(one({ type: 'split', node: 'r', index: 1, newNode: 'z' })).toEqual([
      { code: 'INVALID_OPERATION', path: at('.index') },
    ]);
    expect(one({ type: 'merge', node: 'r', index: 1 })).toEqual([
      { code: 'OUT_OF_RANGE', path: at('.index') },
    ]);
    expect(one({ type: 'shrink' })).toEqual([
      { code: 'INVALID_OPERATION', path: '$.steps[0].actions[0]' },
    ]);
    expect(one({ type: 'borrow', node: 'r', child: 1, from: 'right' })).toEqual(
      [{ code: 'INVALID_OPERATION', path: at('.from') }],
    );
    expect(one({ type: 'lift', key: 'g', over: 'ke' })).toEqual([
      { code: 'INVALID_OPERATION', path: at('.key') },
    ]);
    expect(one({ type: 'lift', key: 'ka', over: 'kh' })).toEqual([
      { code: 'INVALID_OPERATION', path: at('.over') },
    ]);
    // A leaf and an inner node cannot merge.
    const uneven = [
      { id: 'r', keys: [{ id: 'k', value: 5 }], children: ['l', 'n'] },
      { id: 'l', keys: [{ id: 'k1', value: 1 }] },
      { id: 'n', keys: [{ id: 'k8', value: 8 }], children: ['c1', 'c2'] },
      { id: 'c1', keys: [{ id: 'k7', value: 7 }] },
      { id: 'c2', keys: [{ id: 'k9', value: 9 }] },
    ];
    expect(
      errorsOf(doc(uneven, [[{ type: 'merge', node: 'r', index: 0 }]])),
    ).toEqual([{ code: 'INVALID_OPERATION', path: at('.index') }]);
    // A new key may not take an id in use.
    expect(
      one({
        type: 'insertKey',
        node: 'b',
        index: 0,
        key: { id: 'g', value: 1 },
      }),
    ).toEqual([{ code: 'DUPLICATE_ID', path: at('.key.id') }]);
  });

  it('refuses a 33rd key in a node, however it would come', () => {
    const keys = (from: number, n: number, prefix: string) =>
      Array.from({ length: n }, (_, k) => ({
        id: `${prefix}${k}`,
        value: from + k,
      }));
    // A leaf of 32 keys next to a leaf of one.
    const full = [
      { id: 'r', keys: [{ id: 'm', value: 50 }], children: ['l', 's'] },
      { id: 'l', keys: keys(0, 32, 'l') },
      { id: 's', keys: [{ id: 's0', value: 60 }] },
    ];
    const one = (action: Action) => errorsOf(doc(full, [[action]]));
    const at = (field: string) => `$.steps[0].actions[0]${field}`;
    expect(one({ type: 'insertKey', node: 'l', index: 0, key: -1 })).toEqual([
      { code: 'LIMIT_EXCEEDED', path: at('.node') },
    ]);
    expect(one({ type: 'merge', node: 'r', index: 0 })).toEqual([
      { code: 'LIMIT_EXCEEDED', path: at('.index') },
    ]);
    expect(one({ type: 'borrow', node: 'r', child: 0, from: 'right' })).toEqual(
      [{ code: 'LIMIT_EXCEEDED', path: at('.child') }],
    );
    // A parent of 32 keys cannot take the middle key of a split child.
    const wide = [
      {
        id: 'r',
        keys: keys(10, 32, 'r').map((k, i) => ({ ...k, value: 10 * (i + 1) })),
        children: Array.from({ length: 33 }, (_, c) => `c${c}`),
      },
      { id: 'c0', keys: keys(1, 3, 'x') },
      ...Array.from({ length: 32 }, (_, c) => ({
        id: `c${c + 1}`,
        keys: [{ id: `y${c}`, value: 10 * (c + 1) + 5 }],
      })),
    ];
    expect(
      errorsOf(
        doc(wide, [[{ type: 'split', node: 'r', index: 0, newNode: 'z' }]]),
      ),
    ).toEqual([{ code: 'LIMIT_EXCEEDED', path: at('.node') }]);
  });
});

function scenes(input: unknown): Scene[] {
  const trace = mustLoad(input);
  const layout = layoutTrace(trace);
  return Array.from({ length: trace.length + 1 }, (_, k) => layout.sceneAt(k));
}

const box = (scene: Scene, key: string) =>
  scene.items.find((i) => i.key === key) as SceneBox;

describe('btree layout', () => {
  it('keeps each key’s cell through a split, and hangs edges from gaps', () => {
    const frames = scenes(
      doc(tree, [
        [{ type: 'split', node: 'r', index: 0, newNode: 'a2' }],
        [{ type: 'borrow', node: 'r', child: 2, from: 'left' }],
      ]),
    );
    for (const scene of frames)
      expect([
        ...sceneProblems(scene),
        ...fitProblems(scene),
        ...overlapProblems(scene),
      ]).toEqual([]);
    const [before, after] = [frames[0]!, frames[1]!];
    // C rose: same scene key, now on the root's row.
    expect(box(after, 'T/key/kc').y).toBe(box(before, 'T/key/g').y);
    // The edge to b starts at the root's right end, below its last key.
    const g = box(after, 'T/key/g');
    const edge = after.items.find((i) => i.key === 'T/edge/b') as SceneEdge;
    expect(edge.x1).toBeCloseTo(g.x + g.width);
    expect(edge.y1).toBeCloseTo(g.y + g.height);
    expect(
      frames.every(
        (f) => f.width === before.width && f.height === before.height,
      ),
    ).toBe(true);
  });

  it('draws an empty root as one empty cell', () => {
    const [scene] = scenes({
      version: '1.0',
      structures: { T: { kind: 'btree' } },
      steps: [],
    });
    expect(box(scene!, 'T/empty/root').text).toBe('');
  });
});

/** A document of protocol 1.1 with a B+ tree, `leafLinks` as given. */
const plus = (nodes: unknown[], steps: Action[][], leafLinks = true) => ({
  ...doc(nodes, steps),
  version: '1.1',
  structures: { T: { kind: 'btree', nodes, leafLinks } },
});

/** r [30] (a [10 20 25], b [30 40]): the example of ADR 0046. */
const bplus = [
  { id: 'r', keys: [{ id: 's0', value: 30 }], children: ['a', 'b'] },
  {
    id: 'a',
    keys: [
      { id: 'k10', value: 10 },
      { id: 'k20', value: 20 },
      { id: 'k25', value: 25 },
    ],
  },
  {
    id: 'b',
    keys: [
      { id: 'k30', value: 30 },
      { id: 'k40', value: 40 },
    ],
  },
];

/** r [20 30] (a [10], b [20], c [30 40]): three leaves. */
const three = [
  {
    id: 'r',
    keys: [
      { id: 's20', value: 20 },
      { id: 's30', value: 30 },
    ],
    children: ['a', 'b', 'c'],
  },
  { id: 'a', keys: [{ id: 'k10', value: 10 }] },
  { id: 'b', keys: [{ id: 'k20', value: 20 }] },
  {
    id: 'c',
    keys: [
      { id: 'k30', value: 30 },
      { id: 'k40', value: 40 },
    ],
  },
];

const keyIds = (s: BTreeState, node: string) =>
  s.data.nodes.find((n) => n.id === node)!.keys.map((k) => k.id);

describe('btree reducer: B+ trees (ADR 0046)', () => {
  it('runs the example of ADR 0046 with copy, relabel and drop', () => {
    const trace = mustLoad(
      plus(bplus, [
        [{ type: 'split', node: 'r', index: 0, newNode: 'c', copy: 's1' }],
        [{ type: 'borrow', node: 'r', child: 0, from: 'right', relabel: true }],
        [{ type: 'merge', node: 'r', index: 0, drop: true }],
        [{ type: 'borrow', node: 'r', child: 1, from: 'left', relabel: true }],
      ]),
    );
    expect(shape(stateAt(trace, 0))).toBe('[30]([10 20 25] [30 40])');
    expect(shape(stateAt(trace, 1))).toBe('[20 30]([10] [20 25] [30 40])');
    expect(shape(stateAt(trace, 2))).toBe('[25 30]([10 20] [25] [30 40])');
    expect(shape(stateAt(trace, 3))).toBe('[30]([10 20 25] [30 40])');
    expect(shape(stateAt(trace, 4))).toBe('[25]([10 20] [25 30 40])');
    // The copy is a new key; the original stays in the new leaf.
    expect(keyIds(stateAt(trace, 1), 'r')).toEqual(['s1', 's0']);
    expect(keyIds(stateAt(trace, 1), 'c')).toEqual(['k20', 'k25']);
    // A relabelled separator keeps its id; a moved key keeps its own.
    expect(keyIds(stateAt(trace, 2), 'r')).toEqual(['s1', 's0']);
    expect(keyIds(stateAt(trace, 2), 'a')).toEqual(['k10', 'k20']);
    expect(keyIds(stateAt(trace, 3), 'r')).toEqual(['s0']);
    expect(keyIds(stateAt(trace, 4), 'b')).toEqual(['k25', 'k30', 'k40']);
    // The chain follows the shape.
    expect(leavesInOrder(stateAt(trace, 1).data)).toEqual(['a', 'c', 'b']);
    expect(leavesInOrder(stateAt(trace, 3).data)).toEqual(['a', 'b']);
    expect(stateAt(trace, 0).data.leafLinks).toBe(true);
  });

  it('splits a full root leaf under a new root, and merges back and shrinks', () => {
    const trace = mustLoad(
      plus(
        [
          {
            id: 'r',
            keys: [1, 2, 3].map((v) => ({ id: `k${v}`, value: v })),
          },
        ],
        [
          [{ type: 'grow', newRoot: 'g' }],
          [{ type: 'split', node: 'g', index: 0, newNode: 'n', copy: 's' }],
          [{ type: 'merge', node: 'g', index: 0, drop: true }],
          [{ type: 'shrink' }],
        ],
      ),
    );
    expect(shape(stateAt(trace, 2))).toBe('[2]([1] [2 3])');
    expect(leavesInOrder(stateAt(trace, 2).data)).toEqual(['r', 'n']);
    expect(shape(stateAt(trace, 3))).toBe('[]([1 2 3])');
    expect(shape(stateAt(trace, 4))).toBe('[1 2 3]');
    expect(leavesInOrder(stateAt(trace, 4).data)).toEqual(['r']);
  });

  it('keeps marks on moved keys, and drops a dropped separator’s marks', () => {
    const trace = mustLoad(
      plus(three, [
        [
          { type: 'settle', key: 'k20' },
          { type: 'settle', key: 's20' },
          { type: 'pointer', name: 'x', node: 'b' },
        ],
        [
          { type: 'highlight', keys: ['s20', 'k20'] },
          { type: 'merge', node: 'r', index: 0, drop: true },
        ],
      ]),
    );
    const s = stateAt(trace, 2);
    expect(shape(s)).toBe('[30]([10 20] [30 40])');
    expect(s.marks.settled).toEqual(['k20']);
    expect(s.marks.pointers).toEqual({ x: 'a' });
    const step = trace.frame(2);
    expect(step.state['T']).toBeDefined();
    const inStep = mustLoad(
      plus(three, [
        [
          { type: 'highlight', keys: ['s20', 'k20'] },
          { type: 'merge', node: 'r', index: 0, drop: true },
        ],
      ]),
    );
    expect(stateAt(inStep).marks.keys).toEqual(['k20']);
  });

  it('gives a split copy no marks, and leaves pointers on the left leaf', () => {
    const trace = mustLoad(
      plus(bplus, [
        [
          { type: 'settle', key: 'k20' },
          { type: 'pointer', name: 'y', node: 'a' },
          { type: 'annotate', node: 'a', text: 'full' },
        ],
        [{ type: 'split', node: 'r', index: 0, newNode: 'c', copy: 's1' }],
      ]),
    );
    const s = stateAt(trace);
    expect(s.marks.settled).toEqual(['k20']);
    expect(s.marks.pointers).toEqual({ y: 'a' });
    expect(s.marks.notes).toEqual({ a: 'full' });
  });

  it('refuses each new form where it does not apply', () => {
    const at = (field: string) => `$.steps[0].actions[0]${field}`;
    const one = (nodes: unknown[], action: Action, leafLinks = true) =>
      errorsOf(plus(nodes, [[action]], leafLinks));
    const inner = [
      { id: 'r', keys: [{ id: 'm', value: 50 }], children: ['x', 'y'] },
      {
        id: 'x',
        keys: [
          { id: 'd', value: 20 },
          { id: 'h', value: 30 },
        ],
        children: ['p', 'q', 'u'],
      },
      {
        id: 'y',
        keys: [
          { id: 't', value: 70 },
          { id: 'w', value: 80 },
        ],
        children: ['v', 'z', 'o'],
      },
      { id: 'p', keys: [{ id: 'a', value: 10 }] },
      { id: 'q', keys: [{ id: 'f', value: 25 }] },
      { id: 'u', keys: [{ id: 'j', value: 35 }] },
      { id: 'v', keys: [{ id: 'p1', value: 60 }] },
      { id: 'z', keys: [{ id: 'x1', value: 75 }] },
      { id: 'o', keys: [{ id: 'o1', value: 90 }] },
    ];
    // split with copy
    expect(
      one(bplus, {
        type: 'split',
        node: 'r',
        index: 0,
        newNode: 'c',
        copy: 'k10',
      }),
    ).toEqual([{ code: 'DUPLICATE_ID', path: at('.copy') }]);
    expect(
      one(inner, {
        type: 'split',
        node: 'r',
        index: 0,
        newNode: 'n',
        copy: 's',
      }),
    ).toEqual([{ code: 'INVALID_OPERATION', path: at('.copy') }]);
    expect(
      one(three, {
        type: 'split',
        node: 'r',
        index: 0,
        newNode: 'n',
        copy: 's',
      }),
    ).toEqual([{ code: 'INVALID_OPERATION', path: at('.index') }]);
    // merge with drop
    expect(
      one(inner, { type: 'merge', node: 'r', index: 0, drop: true }),
    ).toEqual([{ code: 'INVALID_OPERATION', path: at('.drop') }]);
    // borrow with relabel
    expect(
      one(inner, {
        type: 'borrow',
        node: 'r',
        child: 0,
        from: 'right',
        relabel: true,
      }),
    ).toEqual([{ code: 'INVALID_OPERATION', path: at('.relabel') }]);
    expect(
      one(three, {
        type: 'borrow',
        node: 'r',
        child: 1,
        from: 'left',
        relabel: true,
      }),
    ).toEqual([{ code: 'INVALID_OPERATION', path: at('.from') }]);
    // highlight with links
    expect(one(three, { type: 'highlight', links: ['a'] }, false)).toEqual([
      { code: 'INVALID_OPERATION', path: at('.links') },
    ]);
    expect(one(three, { type: 'highlight', links: ['a', 'zz'] })).toEqual([
      { code: 'NOT_FOUND', path: at('.links[1]') },
    ]);
    expect(one(three, { type: 'highlight', links: ['r'] })).toEqual([
      { code: 'INVALID_OPERATION', path: at('.links[0]') },
    ]);
    expect(one(three, { type: 'highlight', links: ['c'] })).toEqual([
      { code: 'INVALID_OPERATION', path: at('.links[0]') },
    ]);
  });

  it('counts a merge with drop without the separator, up to 32 keys', () => {
    const keys = (from: number, n: number, prefix: string) =>
      Array.from({ length: n }, (_, k) => ({
        id: `${prefix}${k}`,
        value: from + k,
      }));
    const fits = [
      { id: 'r', keys: [{ id: 'm', value: 100 }], children: ['l', 's'] },
      { id: 'l', keys: keys(0, 16, 'l') },
      { id: 's', keys: keys(100, 16, 's') },
    ];
    expect(
      errorsOf(
        plus(fits, [[{ type: 'merge', node: 'r', index: 0, drop: true }]]),
      ),
    ).toEqual([]);
    expect(
      errorsOf(plus(fits, [[{ type: 'merge', node: 'r', index: 0 }]])),
    ).toEqual([
      { code: 'LIMIT_EXCEEDED', path: '$.steps[0].actions[0].index' },
    ]);
    const over = [fits[0], fits[1], { id: 's', keys: keys(100, 17, 's') }];
    expect(
      errorsOf(
        plus(over, [[{ type: 'merge', node: 'r', index: 0, drop: true }]]),
      ),
    ).toEqual([
      { code: 'LIMIT_EXCEEDED', path: '$.steps[0].actions[0].index' },
    ]);
  });
});

describe('btree reducer called directly (ADR 0046)', () => {
  const state = (nodes: BTreeState['data']['nodes']): BTreeState => ({
    data: { nodes, root: 'r', leafLinks: true },
    marks: { keys: [], nodes: [], settled: [], pointers: {}, notes: {} },
  });
  const small = state([
    { id: 'r', keys: [{ id: 's', value: 30 }], children: ['a', 'b'] },
    {
      id: 'a',
      keys: [
        { id: 'k1', value: 10 },
        { id: 'k2', value: 20 },
      ],
      children: [],
    },
    { id: 'b', keys: [{ id: 'k3', value: 30 }], children: [] },
  ]);
  const split = (copy: string, newNode = 'n') =>
    btreeKind.reduce(small, {
      type: 'split',
      node: 'r',
      index: 0,
      newNode,
      copy,
    });

  it('refuses a copy that repeats a node, a key or newNode', () => {
    for (const copy of ['a', 'k1', 's', 'n']) {
      const result = split(copy);
      expect(result.ok ? undefined : result.error).toMatchObject({
        code: 'DUPLICATE_ID',
        path: ['copy'],
      });
    }
    expect(split('c').ok).toBe(true);
  });

  /** A root of 30 keys over 31 leaves, `total` elements in all. */
  const sized = (total: number): BTreeState => {
    let left = total - (1 + 30 + 31);
    const leaves = Array.from({ length: 31 }, (_, c) => {
      const n = Math.min(32, Math.max(0, left));
      left -= n;
      return {
        id: `c${c}`,
        keys: Array.from({ length: n }, (_, k) => ({
          id: `c${c}k${k}`,
          value: c * 100 + k,
        })),
        children: [],
      };
    });
    return state([
      {
        id: 'r',
        keys: Array.from({ length: 30 }, (_, k) => ({ id: `s${k}`, value: k })),
        children: leaves.map((l) => l.id),
      },
      ...leaves,
    ]);
  };
  const count = (s: BTreeState) =>
    s.data.nodes.reduce((sum, n) => sum + 1 + n.keys.length, 0);

  it('refuses a split with copy at 999 elements and takes it at 998', () => {
    const at999 = sized(999);
    const at998 = sized(998);
    expect(count(at999)).toBe(999);
    expect(count(at998)).toBe(998);
    const action = {
      type: 'split',
      node: 'r',
      index: 0,
      newNode: 'n',
      copy: 'cp',
    } as const;
    const refused = btreeKind.reduce(at999, action);
    expect(refused.ok ? undefined : refused.error).toMatchObject({
      code: 'LIMIT_EXCEEDED',
    });
    const taken = btreeKind.reduce(at998, action);
    expect(taken.ok && count(taken.value)).toBe(1000);
    // A 1.0 split still needs only room for one.
    expect(
      btreeKind.reduce(at999, {
        type: 'split',
        node: 'r',
        index: 0,
        newNode: 'n',
      }).ok,
    ).toBe(true);
  });
});

describe('btree marks of links in one step (ADR 0046)', () => {
  const last = (steps: Action[][], nodes: unknown[] = three) =>
    stateAt(mustLoad(plus(nodes, steps)));

  it('prunes the right leaf of a merge, with and without drop', () => {
    for (const drop of [{ drop: true }, {}]) {
      const s = last([
        [
          { type: 'highlight', links: ['a', 'b'] },
          { type: 'merge', node: 'r', index: 0, ...drop },
        ],
      ]);
      // b is gone; a now links to c and keeps its highlight.
      expect(s.marks.links).toEqual(['a']);
    }
  });

  it('prunes the left leaf when it becomes the last one', () => {
    for (const drop of [{ drop: true }, {}]) {
      const s = last([
        [
          { type: 'highlight', links: ['a', 'b'] },
          { type: 'merge', node: 'r', index: 1, ...drop },
        ],
      ]);
      expect(s.marks.links).toEqual(['a']);
      const two = last([
        [
          { type: 'highlight', links: ['b'] },
          { type: 'merge', node: 'r', index: 1, ...drop },
        ],
      ]);
      expect('links' in two.marks).toBe(false);
    }
  });

  it('does not hand the right leaf’s highlight to the left one', () => {
    const s = last([
      [
        { type: 'highlight', links: ['b'] },
        { type: 'merge', node: 'r', index: 0, drop: true },
      ],
    ]);
    expect('links' in s.marks).toBe(false);
  });

  it('leaves links out when empty, and clears them with the step', () => {
    expect('links' in last([[{ type: 'highlight', links: [] }]]).marks).toBe(
      false,
    );
    expect(
      'links' in
        last([
          [
            { type: 'highlight', links: ['a'] },
            { type: 'highlight', keys: ['k10'] },
          ],
        ]).marks,
    ).toBe(false);
    const trace = mustLoad(
      plus(three, [[{ type: 'highlight', links: ['a', 'b'] }], []]),
    );
    expect(stateAt(trace, 1).marks.links).toEqual(['a', 'b']);
    expect('links' in stateAt(trace, 2).marks).toBe(false);
  });

  it('keeps 1.0 states free of the new fields', () => {
    const trace = mustLoad(
      doc(tree, [[{ type: 'highlight', keys: ['g'] }], []]),
    );
    for (let k = 0; k <= trace.length; k++) {
      const s = stateAt(trace, k);
      expect('leafLinks' in s.data).toBe(false);
      expect('links' in s.marks).toBe(false);
    }
    const off = mustLoad(
      plus(tree, [[{ type: 'highlight', keys: ['g'] }]], false),
    );
    expect('leafLinks' in stateAt(off, 0).data).toBe(false);
  });
});

describe('btree layout: leaf links (ADR 0046)', () => {
  const steps: Action[][] = [
    [{ type: 'highlight', links: ['a'] }],
    [{ type: 'split', node: 'r', index: 0, newNode: 'c', copy: 's1' }],
    [{ type: 'borrow', node: 'r', child: 0, from: 'right', relabel: true }],
    [{ type: 'merge', node: 'r', index: 0, drop: true }],
    [{ type: 'borrow', node: 'r', child: 1, from: 'left', relabel: true }],
  ];
  const links = (scene: Scene) =>
    scene.items.filter(
      (i): i is SceneEdge => i.type === 'edge' && i.key.includes('/leaf-link/'),
    );

  it('routes each link through a lane under the leaves, clear of the rest', () => {
    const frames = scenes(plus(bplus, steps));
    for (const scene of frames)
      expect([
        ...sceneProblems(scene),
        ...fitProblems(scene),
        ...overlapProblems(scene),
      ]).toEqual([]);
    const [first, highlighted, split] = [frames[0]!, frames[1]!, frames[2]!];
    expect(links(first).map((e) => e.key)).toEqual(['T/leaf-link/a']);
    expect(links(first)[0]!.role).toBe('link');
    expect(links(highlighted)[0]!.role).toBe('highlight');
    expect(links(split).map((e) => e.key)).toEqual([
      'T/leaf-link/a',
      'T/leaf-link/c',
    ]);
    const link = links(first)[0]!;
    const k25 = box(first, 'T/key/k25');
    const k30 = box(first, 'T/key/k30');
    expect(link.directed).toBe(true);
    expect(link.x1).toBeCloseTo(k25.x + (3 * k25.width) / 4);
    expect(link.y1).toBeCloseTo(k25.y + k25.height);
    expect(link.x2).toBeCloseTo(k30.x + k30.width / 4);
    expect(link.y2).toBeCloseTo(k30.y + k30.height);
    expect(link.via).toEqual([
      { x: link.x1, y: link.y1 + LEAF_LANE },
      { x: link.x2, y: link.y2 + LEAF_LANE },
    ]);
    // One canvas over the trace, with room for the lane.
    expect(
      frames.every((f) => f.width === first.width && f.height === first.height),
    ).toBe(true);
    const plain = scenes(plus(bplus, [], false))[0]!;
    expect(first.height - plain.height).toBe(LEAF_LANE);
    expect(links(plain)).toEqual([]);
  });

  it('keeps every key’s cell through copy, relabel and drop', () => {
    const frames = scenes(plus(bplus, steps));
    // The copy appears as a new cell; the original moves with its leaf.
    expect(box(frames[1]!, 'T/key/s1')).toBeUndefined();
    expect(box(frames[2]!, 'T/key/s1').text).toBe('20');
    expect(box(frames[2]!, 'T/key/k20').y).toBe(box(frames[1]!, 'T/key/k20').y);
    // A relabelled separator keeps its cell and shows its new value.
    expect(box(frames[3]!, 'T/key/s1').text).toBe('25');
    expect(box(frames[3]!, 'T/key/s1').x).toBe(box(frames[2]!, 'T/key/s1').x);
    // A dropped separator's cell goes.
    expect(box(frames[4]!, 'T/key/s1')).toBeUndefined();
    expect(box(frames[5]!, 'T/key/s0').text).toBe('25');
  });

  it('draws a 1.0 trace exactly as before, with or without leafLinks: false', () => {
    const old = [[{ type: 'split', node: 'r', index: 0, newNode: 'c' }]];
    const a = scenes(doc(bplus, old));
    const b = scenes(plus(bplus, old, false));
    expect(b).toEqual(a);
  });
});
