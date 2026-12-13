/**
 * Pure immutable model of a pairing heap: at rest, either empty or a single
 * min-heap-ordered multiway tree (`roots` has length 0 or 1). During
 * `extract-min`, `union`, and `decrease-key`, detached subtrees transiently
 * occupy the root list before melding back into one root. Equal keys are
 * allowed; deterministic tie-breaking favors the first (left) root.
 */
import type { Scalar } from '@algomotion/spec';

import { MAX_SIZE } from '../../structure.ts';

export interface PairNode {
  readonly key: number;
  readonly children: readonly string[];
  readonly parent: string | null;
}

export interface PairHeap {
  /** Roots left to right; 0 or 1 root at rest. */
  readonly roots: readonly string[];
  readonly nodes: ReadonlyMap<string, PairNode>;
  /** Counter for the next generated node id. */
  readonly next: number;
}

export const EMPTY: PairHeap = {
  roots: [],
  nodes: new Map(),
  next: 0,
};

export const nodeOf = (h: PairHeap, id: string): PairNode => {
  const n = h.nodes.get(id);
  if (n === undefined) throw new Error(`No node ${id}`);
  return n;
};

export const withNode = (
  h: PairHeap,
  id: string,
  patch: Partial<PairNode>,
): PairHeap => ({
  ...h,
  nodes: new Map(h.nodes).set(id, { ...nodeOf(h, id), ...patch }),
});

/** A key as a node displays it. */
export const valueOf = (key: number): Scalar => key;

/** A key as narration writes it. */
export const keyText = (key: number): string => String(key);

/** Preorder search from roots left to right; first match wins. */
export function findKey(h: PairHeap, key: number): string | undefined {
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

/** One tree entry in notation or JSON form. */
export interface Entry {
  readonly key: number;
  readonly children?: readonly (Entry | number)[];
}

/**
 * Builds and validates an explicit pairing heap (at most one root, satisfying
 * the min-heap property everywhere), assigning ids `prefix0`, `prefix1`, ...
 * in preorder.
 */
export function buildExplicitHeap(
  trees: readonly (Entry | number)[],
  prefix = 'n',
  maxSize = MAX_SIZE,
): PairHeap {
  if (trees.length > maxSize)
    throw new RangeError(
      `A heap holds at most ${maxSize} keys, not ${trees.length}`,
    );
  if (trees.length > 1)
    throw new RangeError(
      `A pairing heap is a single tree, not ${trees.length} roots`,
    );
  const nodes = new Map<string, PairNode>();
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
  return { roots, nodes, next };
}

/** Pure silent pairing-heap insert used to build a heap from a flat key list. */
function insertSilent(h: PairHeap, key: number, prefix: string): PairHeap {
  if (!Number.isFinite(key))
    throw new RangeError(`Key must be a finite number, not ${String(key)}`);
  const id = `${prefix}${h.next}`;
  const fresh: PairNode = { key, children: [], parent: null };
  if (h.roots.length === 0) {
    return {
      roots: [id],
      nodes: new Map(h.nodes).set(id, fresh),
      next: h.next + 1,
    };
  }
  const r = h.roots[0]!;
  const rn = nodeOf(h, r);
  if (rn.key <= key) {
    return {
      roots: [r],
      nodes: new Map(h.nodes)
        .set(id, { ...fresh, parent: r })
        .set(r, { ...rn, children: [id, ...rn.children] }),
      next: h.next + 1,
    };
  }
  return {
    roots: [id],
    nodes: new Map(h.nodes)
      .set(id, { ...fresh, children: [r] })
      .set(r, { ...rn, parent: id }),
    next: h.next + 1,
  };
}

/**
 * Builds a pairing heap from either a flat list of plain keys (inserted in
 * order) or an explicit single-root tree entry (validated strictly).
 */
export function buildHeap(
  trees: readonly (Entry | number)[],
  prefix = 'n',
  maxSize = MAX_SIZE,
): PairHeap {
  if (trees.length > maxSize)
    throw new RangeError(
      `A heap holds at most ${maxSize} keys, not ${trees.length}`,
    );
  if (trees.length > 0 && trees.every((t) => typeof t === 'number')) {
    let h: PairHeap = EMPTY;
    for (const k of trees) h = insertSilent(h, k, prefix);
    return h;
  }
  return buildExplicitHeap(trees, prefix, maxSize);
}

/** The heap in forest/tree notation, e.g. `2(15(24) 6(19 11) 9(22) 4(13) 8)`. */
export function printHeap(h: PairHeap): string {
  const show = (id: string): string => {
    const n = nodeOf(h, id);
    const inner = n.children.map(show).join(' ');
    return `${keyText(n.key)}${inner === '' ? '' : `(${inner})`}`;
  };
  return h.roots.map(show).join(' ');
}
