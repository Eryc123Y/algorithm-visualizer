/**
 * Pure immutable model of a binomial heap: a forest of min-heap-ordered
 * binomial trees whose roots stand in strictly increasing order of degree.
 * Each node of degree k has k children of degrees k - 1, k - 2, ..., 0 from
 * left to right. Equal keys are allowed; tie-breaking is deterministic
 * (leftmost root / earlier node wins).
 */
import type { Scalar } from '@algomotion/spec';

import { MAX_SIZE } from '../../structure.ts';

export interface BinNode {
  readonly key: number;
  readonly children: readonly string[];
  readonly parent: string | null;
}

export interface BinHeap {
  /** Roots left to right, in strictly increasing order of degree at rest. */
  readonly roots: readonly string[];
  readonly nodes: ReadonlyMap<string, BinNode>;
  /** Counter for the next generated node id. */
  readonly next: number;
}

export const EMPTY: BinHeap = {
  roots: [],
  nodes: new Map(),
  next: 0,
};

export const nodeOf = (h: BinHeap, id: string): BinNode => {
  const n = h.nodes.get(id);
  if (n === undefined) throw new Error(`No node ${id}`);
  return n;
};

export const withNode = (
  h: BinHeap,
  id: string,
  patch: Partial<BinNode>,
): BinHeap => ({
  ...h,
  nodes: new Map(h.nodes).set(id, { ...nodeOf(h, id), ...patch }),
});

/** A key as a node displays it: negative infinity as "-∞". */
export const valueOf = (key: number): Scalar =>
  key === -Infinity ? '-∞' : key;

/** A key as narration writes it. */
export const keyText = (key: number): string =>
  key === -Infinity ? '−∞' : String(key);

export const degree = (h: BinHeap, id: string): number =>
  nodeOf(h, id).children.length;

/** Preorder search across roots and children left to right; first match wins. */
export function findKey(h: BinHeap, key: number): string | undefined {
  const search = (ids: readonly string[]): string | undefined => {
    for (const id of ids) {
      const n = nodeOf(h, id);
      if (n.key === key) return id;
      const below = search(n.children);
      if (below !== undefined) return below;
    }
    return undefined;
  };
  return search(h.roots);
}

/** The leftmost root of minimum key, or null when empty. */
export function minimumRoot(h: BinHeap): string | null {
  let best: string | null = null;
  for (const r of h.roots)
    if (best === null || nodeOf(h, r).key < nodeOf(h, best).key) best = r;
  return best;
}

/** One tree of a forest, as the notation and the JSON form describe it. */
export interface Entry {
  readonly key: number;
  readonly children?: readonly (Entry | number)[];
}

/**
 * Validates that every subtree rooted at `id` is a proper binomial tree B_k:
 * its children have degrees k - 1, k - 2, ..., 0 left to right.
 */
function checkBinomialTree(h: BinHeap, id: string): number {
  const n = nodeOf(h, id);
  const k = n.children.length;
  for (let i = 0; i < k; i++) {
    const childId = n.children[i]!;
    const childDeg = checkBinomialTree(h, childId);
    const expected = k - 1 - i;
    if (childDeg !== expected)
      throw new RangeError(
        `Child ${keyText(nodeOf(h, childId).key)} of ${keyText(n.key)} has degree ${childDeg}, expected ${expected} for a binomial tree of degree ${k}`,
      );
  }
  return k;
}

/**
 * Builds and validates an explicit binomial heap from forest entries left to
 * right, assigning ids `prefix0`, `prefix1`, ... in preorder. Enforces the
 * min-heap property, binomial-tree structure for every tree, and strictly
 * increasing root degrees.
 */
export function buildExplicitHeap(
  trees: readonly (Entry | number)[],
  prefix = 'n',
  maxSize = MAX_SIZE,
): BinHeap {
  if (trees.length > maxSize)
    throw new RangeError(
      `A heap holds at most ${maxSize} keys, not ${trees.length}`,
    );
  const nodes = new Map<string, BinNode>();
  let next = 0;
  const add = (entry: Entry | number, parent: string | null): string => {
    if (next >= maxSize)
      throw new RangeError(`A heap holds at most ${maxSize} keys`);
    const e = typeof entry === 'number' ? { key: entry } : entry;
    if (!Number.isFinite(e.key))
      throw new RangeError(`Key must be a finite number, not ${String(e.key)}`);
    if (parent !== null && e.key < nodes.get(parent)!.key)
      throw new RangeError(
        `${keyText(e.key)} is below ${keyText(nodes.get(parent)!.key)}, which is larger: a heap keeps every key at least its parent's`,
      );
    const id = `${prefix}${next++}`;
    const childEntries = e.children ?? [];
    if (next + childEntries.length > maxSize)
      throw new RangeError(`A heap holds at most ${maxSize} keys`);
    nodes.set(id, { key: e.key, children: [], parent });
    const children = childEntries.map((c) => add(c, id));
    nodes.set(id, { ...nodes.get(id)!, children });
    return id;
  };
  const roots = trees.map((t) => add(t, null));
  const h: BinHeap = { roots, nodes, next };
  let prevDeg = -1;
  for (const r of roots) {
    const d = checkBinomialTree(h, r);
    if (d <= prevDeg)
      throw new RangeError(
        `Root ${keyText(nodeOf(h, r).key)} has degree ${d} after degree ${prevDeg}: binomial heap roots must have strictly increasing degrees`,
      );
    prevDeg = d;
  }
  return h;
}

/** Pure silent binomial insert used to build a heap from a flat key list. */
function insertSilent(h: BinHeap, key: number, prefix: string): BinHeap {
  if (!Number.isFinite(key))
    throw new RangeError(`Key must be a finite number, not ${String(key)}`);
  const id = `${prefix}${h.next}`;
  const nodes = new Map(h.nodes).set(id, { key, children: [], parent: null });
  const slot = h.roots.length > 0 && degree(h, h.roots[0]!) === 0 ? 1 : 0;
  const roots = [...h.roots.slice(0, slot), id, ...h.roots.slice(slot)];
  let cur: BinHeap = { roots, nodes, next: h.next + 1 };
  let i = 0;
  while (i + 1 < cur.roots.length) {
    const x = cur.roots[i]!;
    const nxt = cur.roots[i + 1]!;
    const after = cur.roots[i + 2];
    const dx = degree(cur, x);
    if (
      dx !== degree(cur, nxt) ||
      (after !== undefined && degree(cur, after) === dx)
    ) {
      i++;
      continue;
    }
    const xn = nodeOf(cur, x);
    const nn = nodeOf(cur, nxt);
    if (xn.key <= nn.key) {
      cur = {
        ...cur,
        roots: [...cur.roots.slice(0, i + 1), ...cur.roots.slice(i + 2)],
        nodes: new Map(cur.nodes)
          .set(nxt, { ...nn, parent: x })
          .set(x, { ...xn, children: [nxt, ...xn.children] }),
      };
    } else {
      cur = {
        ...cur,
        roots: [...cur.roots.slice(0, i), ...cur.roots.slice(i + 1)],
        nodes: new Map(cur.nodes)
          .set(x, { ...xn, parent: nxt })
          .set(nxt, { ...nn, children: [x, ...nn.children] }),
      };
    }
  }
  return cur;
}

/**
 * Builds a binomial heap from either a flat list of plain keys (inserted in
 * order) or an explicit forest of binomial tree entries (validated strictly).
 */
export function buildHeap(
  trees: readonly (Entry | number)[],
  prefix = 'n',
  maxSize = MAX_SIZE,
): BinHeap {
  if (trees.length > maxSize)
    throw new RangeError(
      `A heap holds at most ${maxSize} keys, not ${trees.length}`,
    );
  if (trees.length > 0 && trees.every((t) => typeof t === 'number')) {
    let h: BinHeap = EMPTY;
    for (const k of trees) h = insertSilent(h, k, prefix);
    return h;
  }
  return buildExplicitHeap(trees, prefix, maxSize);
}

/** The heap in forest notation, e.g. `10 7(25) 1(18(37) 28)`. */
export function printHeap(h: BinHeap): string {
  const show = (id: string): string => {
    const n = nodeOf(h, id);
    const inner = n.children.map(show).join(' ');
    return `${keyText(n.key)}${inner === '' ? '' : `(${inner})`}`;
  };
  return h.roots.map(show).join(' ');
}
