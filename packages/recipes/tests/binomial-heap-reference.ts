/**
 * Independent textbook reference implementation of a binomial heap using
 * mutable left-child / right-sibling / parent pointers (CLRS binomial heaps),
 * completely separate from the recipe's immutable model.
 */
import type { TreeState } from '@algomotion/core';

interface RefBinNode {
  key: number;
  degree: number;
  p: RefBinNode | null;
  child: RefBinNode | null;
  sibling: RefBinNode | null;
}

function makeNode(key: number): RefBinNode {
  return { key, degree: 0, p: null, child: null, sibling: null };
}

function linkTrees(y: RefBinNode, z: RefBinNode): void {
  y.p = z;
  y.sibling = z.child;
  z.child = y;
  z.degree += 1;
}

function mergeRootLists(
  a: RefBinNode | null,
  b: RefBinNode | null,
): RefBinNode | null {
  const dummy = makeNode(0);
  let tail = dummy;
  let p = a;
  let q = b;
  while (p !== null && q !== null) {
    if (p.degree <= q.degree) {
      tail.sibling = p;
      p = p.sibling;
    } else {
      tail.sibling = q;
      q = q.sibling;
    }
    tail = tail.sibling;
  }
  tail.sibling = p ?? q;
  return dummy.sibling;
}

export class RefBinomialHeap {
  head: RefBinNode | null = null;

  static fromKeys(keys: readonly number[]): RefBinomialHeap {
    const h = new RefBinomialHeap();
    for (const k of keys) h.insert(k);
    return h;
  }

  static parse(text: string): RefBinomialHeap {
    const h = new RefBinomialHeap();
    let at = 0;
    const skip = () => {
      while (at < text.length && /[\s,]/.test(text[at]!)) at++;
    };
    const forest = (parent: RefBinNode | null): RefBinNode[] => {
      const out: RefBinNode[] = [];
      for (skip(); at < text.length && text[at] !== ')'; skip()) {
        const m = /^-?\d+(\.\d+)?/.exec(text.slice(at))!;
        at += m[0].length;
        const node = makeNode(Number(m[0]));
        node.p = parent;
        if (text[at] === '(') {
          at++;
          const kids = forest(node);
          at++;
          node.degree = kids.length;
          for (let i = 0; i < kids.length; i++) {
            kids[i]!.sibling = kids[i + 1] ?? null;
          }
          node.child = kids[0] ?? null;
        }
        out.push(node);
      }
      return out;
    };
    const roots = forest(null);
    for (let i = 0; i < roots.length; i++)
      roots[i]!.sibling = roots[i + 1] ?? null;
    h.head = roots[0] ?? null;
    return h;
  }

  get size(): number {
    return this.keys().length;
  }

  keys(): number[] {
    const out: number[] = [];
    const walk = (n: RefBinNode | null): void => {
      for (let cur = n; cur !== null; cur = cur.sibling) {
        out.push(cur.key);
        walk(cur.child);
      }
    };
    walk(this.head);
    return out;
  }

  print(): string {
    const show = (n: RefBinNode): string => {
      const kids: string[] = [];
      for (let c = n.child; c !== null; c = c.sibling) kids.push(show(c));
      const k = n.key === -Infinity ? '−∞' : String(n.key);
      return kids.length === 0 ? k : `${k}(${kids.join(' ')})`;
    };
    const out: string[] = [];
    for (let r = this.head; r !== null; r = r.sibling) out.push(show(r));
    return out.join(' ');
  }

  union(other: RefBinomialHeap): void {
    this.head = mergeRootLists(this.head, other.head);
    other.head = null;
    if (this.head === null) return;
    let prev: RefBinNode | null = null;
    let x: RefBinNode = this.head;
    let next: RefBinNode | null = x.sibling;
    while (next !== null) {
      if (
        x.degree !== next.degree ||
        (next.sibling !== null && next.sibling.degree === x.degree)
      ) {
        prev = x;
        x = next;
      } else if (x.key <= next.key) {
        x.sibling = next.sibling;
        linkTrees(next, x);
      } else {
        if (prev === null) this.head = next;
        else prev.sibling = next;
        linkTrees(x, next);
        x = next;
      }
      next = x.sibling;
    }
  }

  insert(key: number): void {
    const single = new RefBinomialHeap();
    single.head = makeNode(key);
    this.union(single);
  }

  extractMin(): number {
    if (this.head === null) throw new Error('empty');
    let prev: RefBinNode | null = null;
    let cur: RefBinNode | null = this.head;
    let minPrev: RefBinNode | null = null;
    let minNode: RefBinNode = this.head;
    while (cur !== null) {
      if (cur.key < minNode.key) {
        minPrev = prev;
        minNode = cur;
      }
      prev = cur;
      cur = cur.sibling;
    }
    if (minPrev === null) this.head = minNode.sibling;
    else minPrev.sibling = minNode.sibling;
    let rev: RefBinNode | null = null;
    let child = minNode.child;
    while (child !== null) {
      const nxt = child.sibling;
      child.p = null;
      child.sibling = rev;
      rev = child;
      child = nxt;
    }
    const sub = new RefBinomialHeap();
    sub.head = rev;
    this.union(sub);
    return minNode.key;
  }

  #find(key: number): RefBinNode | null {
    const walk = (n: RefBinNode | null): RefBinNode | null => {
      for (let cur = n; cur !== null; cur = cur.sibling) {
        if (cur.key === key) return cur;
        const found = walk(cur.child);
        if (found !== null) return found;
      }
      return null;
    };
    return walk(this.head);
  }

  decreaseKey(key: number, to: number): void {
    const x = this.#find(key);
    if (x === null) throw new Error(`missing ${key}`);
    x.key = to;
    let y = x;
    let z = y.p;
    while (z !== null && y.key < z.key) {
      const tmp = y.key;
      y.key = z.key;
      z.key = tmp;
      y = z;
      z = y.p;
    }
  }

  delete(key: number): void {
    this.decreaseKey(key, -Infinity);
    this.extractMin();
  }
}

/** Prints a drawn TreeState in forest notation for comparison with `after`. */
export function drawnBinomialHeap(tree: TreeState): string {
  const byId = new Map(tree.data.nodes.map((n) => [n.id, n]));
  const show = (id: string): string => {
    const n = byId.get(id)!;
    const kids = n.children.filter((c) => c !== null).map(show);
    const val = n.value === '-∞' ? '−∞' : String(n.value);
    return kids.length === 0 ? val : `${val}(${kids.join(' ')})`;
  };
  return tree.data.roots.map(show).join(' ');
}

/**
 * Checks all binomial-heap structural invariants on a drawn TreeState:
 * min-heap order, strict B_k child degree sequence (k-1..0), strictly
 * increasing root degrees, and accurate `deg` notes on roots only.
 */
export function binomialProblems(
  tree: TreeState,
  checkDegNotes = true,
): string[] {
  const problems: string[] = [];
  const byId = new Map(tree.data.nodes.map((n) => [n.id, n]));
  const rootSet = new Set(tree.data.roots);
  const num = (id: string) => {
    const v = byId.get(id)!.value;
    return v === '-∞' ? -Infinity : (v as number);
  };
  const checkTree = (id: string): number => {
    const n = byId.get(id)!;
    const kids = n.children.filter((c): c is string => c !== null);
    const k = kids.length;
    for (let i = 0; i < k; i++) {
      const c = kids[i]!;
      if (num(c) < num(id))
        problems.push(`${String(byId.get(c)!.value)} below ${String(n.value)}`);
      const cd = checkTree(c);
      if (cd !== k - 1 - i)
        problems.push(
          `child ${c} of ${id} has degree ${cd}, expected ${k - 1 - i}`,
        );
    }
    if (checkDegNotes) {
      const note = tree.marks.namedNotes[id]?.['deg'];
      if (rootSet.has(id)) {
        if (note !== `d=${k}`)
          problems.push(
            `root ${id} deg note is ${String(note)}, expected d=${k}`,
          );
      } else if (note !== undefined) {
        problems.push(`non-root ${id} has stray deg note ${note}`);
      }
    }
    return k;
  };
  let prevDeg = -1;
  for (const r of tree.data.roots) {
    const d = checkTree(r);
    if (d <= prevDeg)
      problems.push(
        `root ${r} degree ${d} not strictly greater than ${prevDeg}`,
      );
    prevDeg = d;
  }
  return problems;
}
