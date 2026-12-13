/**
 * An independent textbook bottom-up splay tree (Sleator and Tarjan, 1985)
 * with mutable parent-linked nodes for testing the `splay-tree` recipe module.
 * Knows nothing of the recipe's model or operations.
 */
import type { TreeState } from '@algomotion/core';

interface SNode {
  key: number;
  left: SNode | null;
  right: SNode | null;
  parent: SNode | null;
}

export type SplayShape = readonly [unknown, SplayShape, SplayShape] | null;

export class RefSplayTree {
  root: SNode | null = null;

  #rotateRight(x: SNode): void {
    const y = x.left!;
    x.left = y.right;
    if (y.right !== null) y.right.parent = x;
    y.parent = x.parent;
    if (x.parent === null) this.root = y;
    else if (x === x.parent.left) x.parent.left = y;
    else x.parent.right = y;
    y.right = x;
    x.parent = y;
  }

  #rotateLeft(x: SNode): void {
    const y = x.right!;
    x.right = y.left;
    if (y.left !== null) y.left.parent = x;
    y.parent = x.parent;
    if (x.parent === null) this.root = y;
    else if (x === x.parent.left) x.parent.left = y;
    else x.parent.right = y;
    y.left = x;
    x.parent = y;
  }

  #splay(x: SNode): void {
    while (x.parent !== null) {
      const p = x.parent;
      const g = p.parent;
      if (g === null) {
        if (x === p.left) this.#rotateRight(p);
        else this.#rotateLeft(p);
      } else if (x === p.left && p === g.left) {
        this.#rotateRight(g);
        this.#rotateRight(p);
      } else if (x === p.right && p === g.right) {
        this.#rotateLeft(g);
        this.#rotateLeft(p);
      } else if (x === p.right && p === g.left) {
        this.#rotateLeft(p);
        this.#rotateRight(g);
      } else {
        this.#rotateRight(p);
        this.#rotateLeft(g);
      }
    }
  }

  search(key: number): boolean {
    let cur = this.root;
    let last: SNode | null = null;
    while (cur !== null) {
      last = cur;
      if (key === cur.key) {
        this.#splay(cur);
        return true;
      }
      cur = key < cur.key ? cur.left : cur.right;
    }
    if (last !== null) this.#splay(last);
    return false;
  }

  insert(key: number): void {
    if (this.root === null) {
      this.root = { key, left: null, right: null, parent: null };
      return;
    }
    let cur: SNode | null = this.root;
    let parent: SNode = this.root;
    while (cur !== null) {
      parent = cur;
      if (key === cur.key) {
        this.#splay(cur);
        return;
      }
      cur = key < cur.key ? cur.left : cur.right;
    }
    const node: SNode = { key, left: null, right: null, parent };
    if (key < parent.key) parent.left = node;
    else parent.right = node;
    this.#splay(node);
  }

  delete(key: number): boolean {
    if (this.root === null) return false;
    if (!this.search(key)) return false;
    const oldRoot = this.root;
    const left = oldRoot.left;
    const right = oldRoot.right;
    if (left === null) {
      this.root = right;
      if (right !== null) right.parent = null;
      return true;
    }
    if (right === null) {
      this.root = left;
      left.parent = null;
      return true;
    }
    left.parent = null;
    right.parent = null;
    this.root = left;
    let max = left;
    while (max.right !== null) max = max.right;
    this.#splay(max);
    max.right = right;
    right.parent = max;
    return true;
  }

  shape(): SplayShape {
    const of = (n: SNode | null): SplayShape =>
      n === null ? null : [n.key, of(n.left), of(n.right)];
    return of(this.root);
  }
}

/** Drawn binary tree shape as nested `[key, left, right]`. */
export function drawnSplayShape(tree: TreeState): SplayShape {
  const byId = new Map(tree.data.nodes.map((n) => [n.id, n]));
  const of = (id: string | null): SplayShape => {
    if (id === null) return null;
    const n = byId.get(id)!;
    return [n.value, of(n.children[0] ?? null), of(n.children[1] ?? null)];
  };
  return of(tree.data.roots[0] ?? null);
}

/** Checks BST order and single root on a drawn `TreeState`. */
export function splayProblems(tree: TreeState): string[] {
  const problems: string[] = [];
  if (tree.data.roots.length > 1) problems.push('more than one root');
  const byId = new Map(tree.data.nodes.map((n) => [n.id, n]));
  const keys: number[] = [];
  const walk = (id: string | null) => {
    if (id === null) return;
    const n = byId.get(id)!;
    walk(n.children[0] ?? null);
    keys.push(n.value as number);
    walk(n.children[1] ?? null);
  };
  walk(tree.data.roots[0] ?? null);
  for (let k = 1; k < keys.length; k++)
    if (!(keys[k - 1]! < keys[k]!))
      problems.push(`keys out of order: ${keys[k - 1]} before ${keys[k]}`);
  return problems;
}
