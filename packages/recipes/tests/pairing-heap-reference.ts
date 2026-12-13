/**
 * Independent textbook reference implementation of a pairing heap using
 * mutable left-child / right-sibling / prev pointers (Fredman-Sedgewick-
 * Sleator-Tarjan 1986), completely separate from the recipe's immutable model.
 */
import type { TreeState } from '@algomotion/core';

interface RefPairNode {
  key: number;
  child: RefPairNode | null;
  sibling: RefPairNode | null;
  prev: RefPairNode | null;
}

function makeNode(key: number): RefPairNode {
  return { key, child: null, sibling: null, prev: null };
}

function meldNodes(
  a: RefPairNode | null,
  b: RefPairNode | null,
): RefPairNode | null {
  if (a === null) return b;
  if (b === null) return a;
  if (a.key <= b.key) {
    b.prev = a;
    b.sibling = a.child;
    if (a.child !== null) a.child.prev = b;
    a.child = b;
    a.prev = null;
    a.sibling = null;
    return a;
  }
  a.prev = b;
  a.sibling = b.child;
  if (b.child !== null) b.child.prev = a;
  b.child = a;
  b.prev = null;
  b.sibling = null;
  return b;
}

export class RefPairingHeap {
  root: RefPairNode | null = null;

  static fromKeys(keys: readonly number[]): RefPairingHeap {
    const h = new RefPairingHeap();
    for (const k of keys) h.insert(k);
    return h;
  }

  static parse(text: string): RefPairingHeap {
    const h = new RefPairingHeap();
    let at = 0;
    const skip = () => {
      while (at < text.length && /[\s,]/.test(text[at]!)) at++;
    };
    const forest = (): RefPairNode[] => {
      const out: RefPairNode[] = [];
      for (skip(); at < text.length && text[at] !== ')'; skip()) {
        const m = /^-?\d+(\.\d+)?/.exec(text.slice(at))!;
        at += m[0].length;
        const node = makeNode(Number(m[0]));
        if (text[at] === '(') {
          at++;
          const kids = forest();
          at++;
          node.child = kids[0] ?? null;
          for (let i = 0; i < kids.length; i++) {
            kids[i]!.sibling = kids[i + 1] ?? null;
            kids[i]!.prev = i === 0 ? node : kids[i - 1]!;
          }
        }
        out.push(node);
      }
      return out;
    };
    const roots = forest();
    if (roots.length > 1) throw new Error('expected single tree');
    h.root = roots[0] ?? null;
    return h;
  }

  get size(): number {
    return this.keys().length;
  }

  keys(): number[] {
    const out: number[] = [];
    const walk = (n: RefPairNode | null): void => {
      for (let cur = n; cur !== null; cur = cur.sibling) {
        out.push(cur.key);
        walk(cur.child);
      }
    };
    walk(this.root);
    return out;
  }

  print(): string {
    if (this.root === null) return '';
    const show = (n: RefPairNode): string => {
      const kids: string[] = [];
      for (let c = n.child; c !== null; c = c.sibling) kids.push(show(c));
      return kids.length === 0 ? String(n.key) : `${n.key}(${kids.join(' ')})`;
    };
    return show(this.root);
  }

  insert(key: number): void {
    this.root = meldNodes(this.root, makeNode(key));
  }

  union(other: RefPairingHeap): void {
    this.root = meldNodes(this.root, other.root);
    other.root = null;
  }

  extractMin(): number {
    if (this.root === null) throw new Error('empty');
    const z = this.root;
    const first = z.child;
    z.child = null;
    if (first === null) {
      this.root = null;
      return z.key;
    }
    // Pass 1: left-to-right pairing.
    const paired: RefPairNode[] = [];
    let cur: RefPairNode | null = first;
    while (cur !== null) {
      const a: RefPairNode = cur;
      const b: RefPairNode | null = a.sibling;
      cur = b !== null ? b.sibling : null;
      a.prev = null;
      a.sibling = null;
      if (b !== null) {
        b.prev = null;
        b.sibling = null;
        paired.push(meldNodes(a, b)!);
      } else {
        paired.push(a);
      }
    }
    // Pass 2: right-to-left merging.
    let acc = paired.pop()!;
    while (paired.length > 0) acc = meldNodes(paired.pop()!, acc)!;
    this.root = acc;
    return z.key;
  }

  #find(key: number): RefPairNode | null {
    const walk = (n: RefPairNode | null): RefPairNode | null => {
      for (let cur = n; cur !== null; cur = cur.sibling) {
        if (cur.key === key) return cur;
        const found = walk(cur.child);
        if (found !== null) return found;
      }
      return null;
    };
    return walk(this.root);
  }

  decreaseKey(key: number, to: number): void {
    const x = this.#find(key);
    if (x === null) throw new Error(`missing ${key}`);
    x.key = to;
    if (x === this.root) return;
    const p = x.prev!;
    if (p.child === x) p.child = x.sibling;
    else p.sibling = x.sibling;
    if (x.sibling !== null) x.sibling.prev = p;
    x.prev = null;
    x.sibling = null;
    this.root = meldNodes(this.root, x);
  }
}

/** Prints a drawn TreeState in tree notation for comparison with `after`. */
export function drawnPairingHeap(tree: TreeState): string {
  const byId = new Map(tree.data.nodes.map((n) => [n.id, n]));
  const show = (id: string): string => {
    const n = byId.get(id)!;
    const kids = n.children.filter((c) => c !== null).map(show);
    return kids.length === 0
      ? String(n.value)
      : `${String(n.value)}(${kids.join(' ')})`;
  };
  return tree.data.roots.map(show).join(' ');
}

/**
 * Checks pairing-heap invariants on a drawn TreeState at rest: at most one
 * root, min-heap order everywhere, and `min` pointer on the root when
 * non-empty.
 */
export function pairingProblems(tree: TreeState, checkMin = true): string[] {
  const problems: string[] = [];
  if (tree.data.roots.length > 1)
    problems.push(`expected at most 1 root, got ${tree.data.roots.length}`);
  const byId = new Map(tree.data.nodes.map((n) => [n.id, n]));
  for (const n of tree.data.nodes) {
    for (const c of n.children) {
      if (c !== null && (byId.get(c)!.value as number) < (n.value as number))
        problems.push(`${String(byId.get(c)!.value)} below ${String(n.value)}`);
    }
  }
  if (checkMin && tree.data.roots.length === 1) {
    if (tree.marks.pointers['min'] !== tree.data.roots[0])
      problems.push('min pointer is not on the root');
  }
  return problems;
}
