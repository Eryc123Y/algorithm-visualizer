/**
 * Pure immutable model for a treap: a binary search tree on `key` and a
 * min-heap on `priority` (smaller priority sits closer to the root, as in
 * CLRS Problem 13-4). Keys are distinct. When a caller omits a priority,
 * `defaultPriority(key)` derives a deterministic integer in 1..99 purely
 * from the key, so composed and chained runs always agree.
 */

export type Side = 'left' | 'right';

export const other = (side: Side): Side => (side === 'left' ? 'right' : 'left');

export interface TreapNode {
  readonly key: number;
  readonly priority: number;
  readonly left: string | null;
  readonly right: string | null;
  readonly parent: string | null;
}

export interface TreapState {
  readonly root: string | null;
  readonly nodes: ReadonlyMap<string, TreapNode>;
  /** Number for the next node id. */
  readonly next: number;
}

export const EMPTY: TreapState = { root: null, nodes: new Map(), next: 0 };

const scratch = new DataView(new ArrayBuffer(8));

/**
 * Deterministic priority in 1..99 derived purely from `key`.
 * Normalizes -0 to 0 and uses no Node or DOM APIs.
 */
export function defaultPriority(key: number): number {
  scratch.setFloat64(0, key === 0 ? 0 : key, true);
  let h =
    (scratch.getUint32(0, true) ^
      Math.imul(scratch.getUint32(4, true), 0x9e3779b1)) >>>
    0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return 1 + (h % 99);
}

export const nodeOf = (s: TreapState, id: string): TreapNode => {
  const n = s.nodes.get(id);
  if (n === undefined) throw new Error(`No node ${id}`);
  return n;
};

export const withNode = (
  s: TreapState,
  id: string,
  patch: Partial<TreapNode>,
): TreapState => ({
  ...s,
  nodes: new Map(s.nodes).set(id, { ...nodeOf(s, id), ...patch }),
});

export function removeNode(s: TreapState, id: string): TreapState {
  const nodes = new Map(s.nodes);
  nodes.delete(id);
  return { ...s, nodes };
}

/** Which side of its parent `id` hangs on; undefined for the root. */
export function sideOf(s: TreapState, id: string): Side | undefined {
  const { parent } = nodeOf(s, id);
  if (parent === null) return undefined;
  return nodeOf(s, parent).left === id ? 'left' : 'right';
}

/** Puts `child` (or null) on `side` of `parent`, or at the root. */
export function attach(
  s: TreapState,
  parent: string | null,
  side: Side,
  child: string | null,
): TreapState {
  let next =
    parent === null
      ? { ...s, root: child }
      : withNode(s, parent, { [side]: child });
  if (child !== null) next = withNode(next, child, { parent });
  return next;
}

/**
 * Rotates around `x`: a left rotation lifts its right child `y`, which
 * takes `x`'s place, `x` becoming `y`'s left child and `y`'s left subtree
 * becoming `x`'s right child.
 */
export function rotate(s: TreapState, x: string, direction: Side): TreapState {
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
export function find(s: TreapState, key: number): string | null {
  for (let at = s.root; at !== null;) {
    const n = nodeOf(s, at);
    if (key === n.key) return at;
    at = key < n.key ? n.left : n.right;
  }
  return null;
}

/** The node ids in preorder, the order a declaration lists nodes in. */
export function preorder(s: TreapState, id = s.root): string[] {
  if (id === null) return [];
  const n = nodeOf(s, id);
  return [id, ...preorder(s, n.left), ...preorder(s, n.right)];
}

/**
 * Describes a treap as preorder `[key, priority]` pairs. Since every
 * parent has priority <= its children, inserting these pairs in preorder
 * rebuilds the exact same tree without any rotation.
 */
export function describeTreap(s: TreapState): (readonly [number, number])[] {
  return preorder(s).map((id) => {
    const { key, priority } = nodeOf(s, id);
    return [key, priority] as const;
  });
}
