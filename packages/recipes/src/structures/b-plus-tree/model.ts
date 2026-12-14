/**
 * The model of a B+ tree of minimum degree `t` (ADR 0046): every key is in
 * a leaf, inner nodes hold separators that only route a search, and the
 * leaves are linked left to right. Nodes, leaf keys and separators have
 * ids, as the drawing does: nodes `n0`, `n1`, …, leaf keys `k0`, `k1`, …
 * and separators `s0`, `s1`, …, each in order of creation. States are
 * immutable.
 *
 * Keys are distinct safe integers. A separator `s` between children `i`
 * and `i + 1` is greater than every key under child `i` and at most every
 * key under child `i + 1`; it need not equal a leaf key, since a deletion
 * may leave a stale separator that still routes correctly.
 */

export interface BKey {
  readonly id: string;
  readonly value: number;
}

export interface BNode {
  readonly id: string;
  /** Leaf keys in a leaf, separators in an inner node. */
  readonly keys: readonly BKey[];
  readonly children: readonly string[];
}

export interface BPlusTree {
  readonly t: number;
  readonly root: string;
  readonly nodes: ReadonlyMap<string, BNode>;
  /** Numbers for the next node, leaf key and separator ids. */
  readonly nextNode: number;
  readonly nextKey: number;
  readonly nextSep: number;
}

export const emptyTree = (t: number): BPlusTree => ({
  t,
  root: 'n0',
  nodes: new Map([['n0', { id: 'n0', keys: [], children: [] }]]),
  nextNode: 1,
  nextKey: 0,
  nextSep: 0,
});

export const nodeOf = (b: BPlusTree, id: string): BNode => {
  const n = b.nodes.get(id);
  if (n === undefined) throw new Error(`No node ${id}`);
  return n;
};

export const isLeaf = (n: BNode): boolean => n.children.length === 0;

export const withNodes = (b: BPlusTree, ...nodes: BNode[]): BPlusTree => {
  const map = new Map(b.nodes);
  for (const n of nodes) map.set(n.id, n);
  return { ...b, nodes: map };
};

export const without = (b: BPlusTree, id: string): BPlusTree => {
  const map = new Map(b.nodes);
  map.delete(id);
  return { ...b, nodes: map };
};

/** The leaves left to right: the order of the leaf chain. */
export function leavesOf(b: BPlusTree, id = b.root): BNode[] {
  const n = nodeOf(b, id);
  return isLeaf(n) ? [n] : n.children.flatMap((c) => leavesOf(b, c));
}

/** The leaf after `id` in the chain, if any. */
export function nextLeaf(b: BPlusTree, id: string): BNode | undefined {
  const leaves = leavesOf(b);
  return leaves[leaves.findIndex((l) => l.id === id) + 1];
}

/** Every key, in the order of the leaf chain. */
export const keysInOrder = (b: BPlusTree): number[] =>
  leavesOf(b).flatMap((l) => l.keys.map((k) => k.value));

export const size = (b: BPlusTree): number => keysInOrder(b).length;

/** The tree in the notation `[30] ([10 20] [30 40])`. */
export function printTree(b: BPlusTree, id = b.root): string {
  const n = nodeOf(b, id);
  const keys = `[${n.keys.map((k) => String(k.value)).join(' ')}]`;
  return isLeaf(n)
    ? keys
    : `${keys} (${n.children.map((c) => printTree(b, c)).join(' ')})`;
}

/** A tree as nested key lists, as the notation gives it. */
export interface NodeShape {
  readonly keys: readonly number[];
  readonly children?: readonly NodeShape[];
}

const show = (s: NodeShape) => `[${s.keys.join(' ')}]`;

/**
 * Builds a tree from its shape, with fresh ids in the order the notation
 * lists the nodes, and checks that it is a B+ tree of minimum degree `t`:
 * key counts within bounds, every leaf at one depth, leaf keys strictly
 * increasing along the chain, separators strictly increasing in each node,
 * and each separator above every key to its left and at most every key to
 * its right. Throws a RangeError naming the node.
 */
export function buildTree(shape: NodeShape, t: number): BPlusTree {
  let nextNode = 0;
  let nextKey = 0;
  let nextSep = 0;
  const nodes = new Map<string, BNode>();
  let leafDepth: number | undefined;
  /** Adds a subtree; gives its id and its least and greatest leaf keys. */
  const add = (
    s: NodeShape,
    depth: number,
    root: boolean,
  ): { id: string; least?: number; greatest?: number } => {
    const id = `n${nextNode++}`;
    const n = s.keys.length;
    const kids = s.children ?? [];
    if (n > 2 * t - 1)
      throw new RangeError(
        `${show(s)} has ${n} keys; a node holds at most 2t − 1 = ${2 * t - 1}`,
      );
    if (!root && n < t - 1)
      throw new RangeError(
        `${show(s)} has ${n} key${n === 1 ? '' : 's'}; a node other than the root holds at least t − 1 = ${t - 1}`,
      );
    if (root && n === 0 && kids.length > 0)
      throw new RangeError(
        `The root ${show(s)} has children but no keys; only an empty tree has a root without keys`,
      );
    if (kids.length > 0 && kids.length !== n + 1)
      throw new RangeError(
        `${show(s)} has ${n} keys and ${kids.length} children; it needs ${n + 1}`,
      );
    for (let k = 1; k < n; k++)
      if (s.keys[k - 1]! >= s.keys[k]!)
        throw new RangeError(
          `${show(s)} does not hold its keys in strictly increasing order`,
        );
    if (kids.length === 0) {
      if (leafDepth !== undefined && leafDepth !== depth)
        throw new RangeError(
          `The leaf ${show(s)} is at depth ${depth}, another at ${leafDepth}: every leaf is at one depth`,
        );
      leafDepth = depth;
      const keys = s.keys.map((value) => ({ id: `k${nextKey++}`, value }));
      nodes.set(id, { id, keys, children: [] });
      return n === 0
        ? { id }
        : { id, least: s.keys[0]!, greatest: s.keys.at(-1)! };
    }
    const keys = s.keys.map((value) => ({ id: `s${nextSep++}`, value }));
    const below = kids.map((c) => add(c, depth + 1, false));
    below.forEach((b, i) => {
      const left = s.keys[i - 1];
      const right = s.keys[i];
      if (left !== undefined && b.least !== undefined && b.least < left)
        throw new RangeError(
          `${show(kids[i]!)} holds ${b.least}, less than the separator ${left} of ${show(s)} on its left`,
        );
      if (
        right !== undefined &&
        b.greatest !== undefined &&
        b.greatest >= right
      )
        throw new RangeError(
          `${show(kids[i]!)} holds ${b.greatest}, not less than the separator ${right} of ${show(s)} on its right`,
        );
    });
    nodes.set(id, { id, keys, children: below.map((b) => b.id) });
    const least = below.find((b) => b.least !== undefined)?.least;
    const greatest = [...below]
      .reverse()
      .find((b) => b.greatest !== undefined)?.greatest;
    return {
      id,
      ...(least === undefined ? {} : { least }),
      ...(greatest === undefined ? {} : { greatest }),
    };
  };
  const root = add(shape, 0, true).id;
  const b: BPlusTree = { t, root, nodes, nextNode, nextKey, nextSep };
  const order = keysInOrder(b);
  for (let k = 1; k < order.length; k++)
    if (order[k - 1]! >= order[k]!)
      throw new RangeError(
        order[k - 1] === order[k]
          ? `${order[k]} is in the leaves twice`
          : `${order[k - 1]} comes before ${order[k]} along the leaves, so the keys are not in order`,
      );
  return b;
}
