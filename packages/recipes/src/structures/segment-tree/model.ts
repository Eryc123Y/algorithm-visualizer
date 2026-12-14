/**
 * Pure immutable model for a recursive sum segment tree over an array of
 * `n` safe integers (`1 <= n <= MAX_SIZE`).
 *
 * Node `v` (1-based heap-style index, id `n${v}`) covers closed 0-based
 * interval `[lo, hi]` with `mid = (lo + hi) >> 1`. Internal nodes split into
 * left child `2 * v` (`[lo, mid]`) and right child `2 * v + 1`
 * (`[mid + 1, hi]`). The tree has exactly `2 * n - 1` nodes.
 */
import { MAX_SIZE } from '../../structure.ts';
import { assertSafeInt, checkedAdd } from './notation.ts';

export interface SegNode {
  readonly id: string;
  readonly v: number;
  readonly lo: number;
  readonly hi: number;
  readonly sum: number;
  readonly left: string | null;
  readonly right: string | null;
  readonly parent: string | null;
}

export interface SegTreeState {
  readonly values: readonly number[];
  readonly root: string;
  readonly nodes: ReadonlyMap<string, SegNode>;
  /** Non-root node ids whose incoming edge was marked in the last operation. */
  readonly markedEdges: ReadonlySet<string>;
  /** Node ids grouped as covered segments in the last query. */
  readonly coveredNodes: ReadonlySet<string>;
}

/** Formats a node's range annotation concisely so notes stay clear of edges. */
export const rangeNote = (lo: number, hi: number): string =>
  lo === hi ? `[${lo}]` : `[${lo},${hi}]`;

/** Formats a closed range for narrations. */
export const rangeText = (lo: number, hi: number): string => `[${lo}, ${hi}]`;

export const nodeOf = (s: SegTreeState, id: string): SegNode => {
  const n = s.nodes.get(id);
  if (n === undefined) throw new Error(`No segment tree node ${id}`);
  return n;
};

/** Builds an immutable segment tree from `values`; throws RangeError if invalid. */
export function buildSegTree(values: readonly number[]): SegTreeState {
  if (values.length === 0)
    throw new RangeError('A segment tree needs at least 1 value');
  if (values.length > MAX_SIZE)
    throw new RangeError(
      `A segment tree holds at most ${MAX_SIZE} values, not ${values.length}`,
    );
  for (let i = 0; i < values.length; i++) {
    assertSafeInt(values[i]!, `Value at index ${i}`);
  }
  const copy = [...values];
  const nodes = new Map<string, SegNode>();

  function build(
    v: number,
    lo: number,
    hi: number,
    parent: string | null,
  ): SegNode {
    const id = `n${v}`;
    if (lo === hi) {
      const leaf: SegNode = {
        id,
        v,
        lo,
        hi,
        sum: copy[lo]!,
        left: null,
        right: null,
        parent,
      };
      nodes.set(id, leaf);
      return leaf;
    }
    const mid = (lo + hi) >> 1;
    const left = build(2 * v, lo, mid, id);
    const right = build(2 * v + 1, mid + 1, hi, id);
    const node: SegNode = {
      id,
      v,
      lo,
      hi,
      sum: checkedAdd(left.sum, right.sum),
      left: left.id,
      right: right.id,
      parent,
    };
    nodes.set(id, node);
    return node;
  }

  const root = build(1, 0, copy.length - 1, null);
  return {
    values: copy,
    root: root.id,
    nodes,
    markedEdges: new Set(),
    coveredNodes: new Set(),
  };
}

/** Preorder traversal of node ids, used for canonical `TreeDecl.nodes`. */
export function preorder(
  s: SegTreeState,
  id: string | null = s.root,
): string[] {
  if (id === null) return [];
  const n = nodeOf(s, id);
  return [id, ...preorder(s, n.left), ...preorder(s, n.right)];
}

/** Returns the underlying array values, which rebuild the exact same tree. */
export const describeSegTree = (s: SegTreeState): number[] => [...s.values];

/** Returns a new state with `A[index] = value` and recomputed ancestor sums. */
export function withUpdatedValue(
  s: SegTreeState,
  index: number,
  value: number,
  markedEdges: ReadonlySet<string>,
  coveredNodes: ReadonlySet<string> = new Set(),
): SegTreeState {
  assertSafeInt(value, 'Update value');
  const values = s.values.map((v, k) => (k === index ? value : v));
  const nodes = new Map(s.nodes);

  function updateNode(id: string): number {
    const n = nodes.get(id)!;
    if (n.lo === n.hi) {
      nodes.set(id, { ...n, sum: value });
      return value;
    }
    const mid = (n.lo + n.hi) >> 1;
    if (index <= mid) {
      const leftSum = updateNode(n.left!);
      const rightSum = nodes.get(n.right!)!.sum;
      const sum = checkedAdd(leftSum, rightSum);
      nodes.set(id, { ...n, sum });
      return sum;
    }
    const leftSum = nodes.get(n.left!)!.sum;
    const rightSum = updateNode(n.right!);
    const sum = checkedAdd(leftSum, rightSum);
    nodes.set(id, { ...n, sum });
    return sum;
  }

  updateNode(s.root);
  return { values, root: s.root, nodes, markedEdges, coveredNodes };
}
