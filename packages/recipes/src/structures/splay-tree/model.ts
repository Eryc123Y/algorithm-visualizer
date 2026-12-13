/**
 * Pure immutable model for a bottom-up splay tree (Sleator and Tarjan, 1985).
 * Keys are distinct numbers. States are described in LeetCode level order
 * (`{ levelOrder }`), which rebuilds any binary search tree shape verbatim
 * without splaying so chained runs agree with composed runs (ADR 0018).
 */
import { MAX_SIZE } from '../../structure.ts';

export type Side = 'left' | 'right';

export const other = (side: Side): Side => (side === 'left' ? 'right' : 'left');

export interface SplayNode {
  readonly key: number;
  readonly left: string | null;
  readonly right: string | null;
  readonly parent: string | null;
}

export interface SplayState {
  readonly root: string | null;
  readonly nodes: ReadonlyMap<string, SplayNode>;
  /** Number for the next node id. */
  readonly next: number;
}

export interface DescribedSplay {
  readonly levelOrder: readonly (number | null)[];
}

/**
 * Any binary tree of at most MAX_SIZE (32) nodes has at most 2 * MAX_SIZE + 1
 * entries in LeetCode level order (each non-null node pushes two child slots).
 */
export const LEVEL_ORDER_LIMIT = 2 * MAX_SIZE + 1;

export const EMPTY: SplayState = { root: null, nodes: new Map(), next: 0 };

export const nodeOf = (s: SplayState, id: string): SplayNode => {
  const n = s.nodes.get(id);
  if (n === undefined) throw new Error(`No node ${id}`);
  return n;
};

export const withNode = (
  s: SplayState,
  id: string,
  patch: Partial<SplayNode>,
): SplayState => ({
  ...s,
  nodes: new Map(s.nodes).set(id, { ...nodeOf(s, id), ...patch }),
});

export function removeNode(s: SplayState, id: string): SplayState {
  const nodes = new Map(s.nodes);
  nodes.delete(id);
  return { ...s, nodes };
}

/** Which side of its parent `id` hangs on; undefined for a root. */
export function sideOf(s: SplayState, id: string): Side | undefined {
  const { parent } = nodeOf(s, id);
  if (parent === null) return undefined;
  return nodeOf(s, parent).left === id ? 'left' : 'right';
}

/** Puts `child` (or null) on `side` of `parent`, or at the root. */
export function attach(
  s: SplayState,
  parent: string | null,
  side: Side,
  child: string | null,
): SplayState {
  let next =
    parent === null
      ? { ...s, root: child }
      : withNode(s, parent, { [side]: child });
  if (child !== null) next = withNode(next, child, { parent });
  return next;
}

/**
 * Rotates around `x`: a left rotation lifts its right child `y`, and a
 * right rotation lifts its left child `y`.
 */
export function rotate(s: SplayState, x: string, direction: Side): SplayState {
  const up = other(direction);
  const nx = nodeOf(s, x);
  const y = nx[up];
  if (y === null) throw new Error(`Node ${x} has no ${up} child to rotate`);
  const inner = nodeOf(s, y)[direction];
  const parent = nx.parent;
  const side = sideOf(s, x) ?? 'left';
  let next = attach(s, x, up, inner);
  next = attach(next, parent, side, y);
  next = attach(next, y, direction, x);
  return next;
}

/** The node holding `key`, or null. */
export function find(s: SplayState, key: number): string | null {
  for (let at = s.root; at !== null;) {
    const n = nodeOf(s, at);
    if (key === n.key) return at;
    at = key < n.key ? n.left : n.right;
  }
  return null;
}

/** The rightmost (largest-key) node in the subtree rooted at `id`. */
export function maximum(s: SplayState, id: string): string {
  let at = id;
  for (let right = nodeOf(s, at).right; right !== null;) {
    at = right;
    right = nodeOf(s, at).right;
  }
  return at;
}

/** Node ids in in-order. */
export function inorder(s: SplayState, id = s.root): string[] {
  if (id === null) return [];
  const n = nodeOf(s, id);
  return [...inorder(s, n.left), id, ...inorder(s, n.right)];
}

/** Node ids in preorder, the order a declaration lists nodes in. */
export function preorder(s: SplayState, id = s.root): string[] {
  if (id === null) return [];
  const n = nodeOf(s, id);
  return [id, ...preorder(s, n.left), ...preorder(s, n.right)];
}

/** Describes the exact tree shape in LeetCode level order. */
export function describeTree(s: SplayState): DescribedSplay {
  const levelOrder: (number | null)[] = [];
  const queue: (string | null)[] = [s.root];
  for (let k = 0; k < queue.length; k++) {
    const id = queue[k]!;
    if (id === null) {
      levelOrder.push(null);
      continue;
    }
    const n = nodeOf(s, id);
    levelOrder.push(n.key);
    queue.push(n.left, n.right);
  }
  while (levelOrder.length > 0 && levelOrder.at(-1) === null) levelOrder.pop();
  return { levelOrder };
}

/**
 * Builds a binary search tree verbatim from LeetCode level order.
 * Throws a RangeError if keys repeat, break search order, exceed MAX_SIZE,
 * or leave orphan entries.
 */
export function buildTree({ levelOrder }: DescribedSplay): SplayState {
  const nodes = new Map<string, SplayNode>();
  const placed: string[] = [];
  const fresh = (key: number, parent: string | null): string => {
    const id = `n${placed.length}`;
    nodes.set(id, { key, left: null, right: null, parent });
    placed.push(id);
    return id;
  };
  const first = levelOrder[0] ?? null;
  const root = first === null ? null : fresh(first, null);
  let at = 1;
  for (let k = 0; k < placed.length && at < levelOrder.length; k++) {
    const parent = placed[k]!;
    for (const side of ['left', 'right'] as const) {
      const key = at < levelOrder.length ? (levelOrder[at++] ?? null) : null;
      if (key === null) continue;
      const id = fresh(key, parent);
      nodes.set(parent, { ...nodes.get(parent)!, [side]: id });
    }
  }
  const orphan = levelOrder.slice(at).find((v) => v !== null);
  if (orphan !== undefined && orphan !== null)
    throw new RangeError(
      `${orphan} has no parent in the level order: every slot before it is taken or empty`,
    );
  if (nodes.size > MAX_SIZE)
    throw new RangeError(
      `A tree holds at most ${MAX_SIZE} keys, not ${nodes.size}`,
    );
  const state: SplayState = { root, nodes, next: placed.length };
  checkBst(state);
  return state;
}

/** Throws a RangeError if keys repeat or violate binary search tree order. */
export function checkBst(s: SplayState): void {
  const order = inorder(s);
  for (let k = 1; k < order.length; k++) {
    const a = nodeOf(s, order[k - 1]!).key;
    const b = nodeOf(s, order[k]!).key;
    if (a === b) throw new RangeError(`${b} is in the tree twice`);
    if (a > b)
      throw new RangeError(
        `${a} comes before ${b} in order, so this is not a search tree`,
      );
  }
}
