/**
 * An independent B+ tree for the tests of `b-plus-tree` (ADR 0046):
 * mutable nodes with leaf links, one-pass insertion and deletion written
 * from the ADR's description, with the same choices where it leaves one
 * open (a full leaf splits at ⌊k/2⌋ and copies the new leaf's first key
 * up; a child short of keys borrows from its left sibling first, then its
 * right one, and otherwise merges with its right sibling, or its left one
 * when it is the last child). It knows nothing of the recipe's code.
 * Beside it, checks of a drawn tree: its notation and the B+ tree
 * invariants of ADR 0046, read from the engine's state.
 */
import { leavesInOrder, type BTreeState } from '@algomotion/core';

interface RNode {
  keys: number[];
  c: RNode[];
  next: RNode | null;
}

const node = (keys: number[] = [], c: RNode[] = []): RNode => ({
  keys,
  c,
  next: null,
});

export class RefBPlusTree {
  root: RNode = node();
  readonly t: number;
  constructor(t: number) {
    this.t = t;
  }

  #leaf = (x: RNode) => x.c.length === 0;
  /** The child of `x` a search for `k` enters: separators at most `k`. */
  #child = (x: RNode, k: number) => x.keys.filter((s) => s <= k).length;

  #leafOf(k: number): RNode {
    let x = this.root;
    while (!this.#leaf(x)) x = x.c[this.#child(x, k)]!;
    return x;
  }

  has(k: number): boolean {
    return this.#leafOf(k).keys.includes(k);
  }

  /** The keys from `lo` to `hi`, walking the leaf links. */
  range(lo: number, hi: number): number[] {
    const out: number[] = [];
    for (let x: RNode | null = this.#leafOf(lo); x !== null; x = x.next) {
      for (const k of x.keys) {
        if (k > hi) return out;
        if (k >= lo) out.push(k);
      }
    }
    return out;
  }

  #split(x: RNode, i: number) {
    const y = x.c[i]!;
    const t = this.t;
    if (this.#leaf(y)) {
      const cut = Math.floor(y.keys.length / 2);
      const z = node(y.keys.slice(cut));
      y.keys = y.keys.slice(0, cut);
      z.next = y.next;
      y.next = z;
      x.keys.splice(i, 0, z.keys[0]!);
      x.c.splice(i + 1, 0, z);
    } else {
      const z = node(y.keys.slice(t), y.c.slice(t));
      x.keys.splice(i, 0, y.keys[t - 1]!);
      x.c.splice(i + 1, 0, z);
      y.keys = y.keys.slice(0, t - 1);
      y.c = y.c.slice(0, t);
    }
  }

  insert(k: number): void {
    if (this.has(k)) return;
    const full = (x: RNode) => x.keys.length === 2 * this.t - 1;
    if (full(this.root)) {
      this.root = node([], [this.root]);
      this.#split(this.root, 0);
    }
    let x = this.root;
    while (!this.#leaf(x)) {
      let i = this.#child(x, k);
      if (full(x.c[i]!)) {
        this.#split(x, i);
        if (k >= x.keys[i]!) i++;
      }
      x = x.c[i]!;
    }
    x.keys.push(k);
    x.keys.sort((a, b) => a - b);
  }

  delete(k: number): void {
    const t = this.t;
    let x = this.root;
    while (!this.#leaf(x)) {
      let i = this.#child(x, k);
      const y = x.c[i]!;
      if (y.keys.length === t - 1) {
        const left = x.c[i - 1];
        const right = x.c[i + 1];
        if (left !== undefined && left.keys.length >= t) {
          if (this.#leaf(y)) {
            y.keys.unshift(left.keys.pop()!);
            x.keys[i - 1] = y.keys[0]!;
          } else {
            y.keys.unshift(x.keys[i - 1]!);
            y.c.unshift(left.c.pop()!);
            x.keys[i - 1] = left.keys.pop()!;
          }
        } else if (right !== undefined && right.keys.length >= t) {
          if (this.#leaf(y)) {
            y.keys.push(right.keys.shift()!);
            x.keys[i] = right.keys[0]!;
          } else {
            y.keys.push(x.keys[i]!);
            y.c.push(right.c.shift()!);
            x.keys[i] = right.keys.shift()!;
          }
        } else {
          if (right === undefined) i--;
          const [l, r] = [x.c[i]!, x.c[i + 1]!];
          if (this.#leaf(l)) {
            l.keys.push(...r.keys);
            l.next = r.next;
          } else {
            l.keys.push(x.keys[i]!, ...r.keys);
            l.c.push(...r.c);
          }
          x.keys.splice(i, 1);
          x.c.splice(i + 1, 1);
          if (x === this.root && x.keys.length === 0) this.root = l;
        }
      }
      x = x.c[i] ?? this.root;
    }
    const at = x.keys.indexOf(k);
    if (at >= 0) x.keys.splice(at, 1);
  }

  /** Every key along the leaf links, from the leftmost leaf. */
  chain(): number[] {
    let x = this.root;
    while (!this.#leaf(x)) x = x.c[0]!;
    const out: number[] = [];
    for (let l: RNode | null = x; l !== null; l = l.next) out.push(...l.keys);
    return out;
  }

  /** The tree in the notation the module prints. */
  print(x: RNode = this.root): string {
    const keys = `[${x.keys.join(' ')}]`;
    return this.#leaf(x)
      ? keys
      : `${keys} (${x.c.map((c) => this.print(c)).join(' ')})`;
  }
}

/** The drawn tree in the notation. */
export function drawn(s: BTreeState): string {
  const byId = new Map(s.data.nodes.map((n) => [n.id, n]));
  const show = (id: string): string => {
    const n = byId.get(id)!;
    const keys = `[${n.keys.map((k) => String(k.value)).join(' ')}]`;
    return n.children.length === 0
      ? keys
      : `${keys} (${n.children.map(show).join(' ')})`;
  };
  return show(s.data.root);
}

/** Problems with a drawn tree as a B+ tree of minimum degree `t`. */
export function bPlusProblems(s: BTreeState, t: number): string[] {
  const byId = new Map(s.data.nodes.map((n) => [n.id, n]));
  const problems: string[] = [];
  const depths = new Set<number>();
  const under = (id: string): number[] => {
    const n = byId.get(id)!;
    return n.children.length === 0
      ? n.keys.map((k) => k.value as number)
      : n.children.flatMap(under);
  };
  const walk = (id: string, depth: number, root: boolean) => {
    const n = byId.get(id)!;
    const leaf = n.children.length === 0;
    if (n.keys.length > 2 * t - 1) problems.push(`${id} is overfull`);
    if (!root && n.keys.length < t - 1) problems.push(`${id} is underfull`);
    if (root && !leaf && n.keys.length < 1) problems.push('empty inner root');
    if (!leaf && n.children.length !== n.keys.length + 1)
      problems.push(`${id} has the wrong number of children`);
    if (leaf) depths.add(depth);
    n.keys.forEach((sep, i) => {
      if (i > 0 && (n.keys[i - 1]!.value as number) >= (sep.value as number))
        problems.push(`${id} is out of order`);
      if (leaf) return;
      const v = sep.value as number;
      if (under(n.children[i]!).some((k) => k >= v))
        problems.push(`separator ${v} is not above the keys to its left`);
      if (under(n.children[i + 1]!).some((k) => k < v))
        problems.push(`separator ${v} is above a key to its right`);
    });
    n.children.forEach((c) => walk(c, depth + 1, false));
  };
  walk(s.data.root, 0, true);
  if (depths.size > 1) problems.push('leaves at different depths');
  const chain = leavesInOrder(s.data).flatMap((id) =>
    byId.get(id)!.keys.map((k) => k.value as number),
  );
  for (let k = 1; k < chain.length; k++)
    if (chain[k - 1]! >= chain[k]!) problems.push('leaf chain out of order');
  if (s.data.leafLinks !== true) problems.push('no leaf links');
  return problems;
}
