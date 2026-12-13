/**
 * An independent textbook treap (mutable nodes, recursive rotations) for
 * testing the `treap` recipe module. Knows nothing of the recipe's model or
 * operations. Compares shapes as nested `[key, priority, left, right]`.
 */
import type { TreeState } from '@algomotion/core';

import { defaultPriority } from '../src/structures/treap/index.ts';

interface TNode {
  key: number;
  priority: number;
  left: TNode | null;
  right: TNode | null;
}

export type TreapShape =
  readonly [unknown, number | null, TreapShape, TreapShape] | null;

export class RefTreap {
  root: TNode | null = null;

  search(key: number): boolean {
    let cur = this.root;
    while (cur !== null) {
      if (key === cur.key) return true;
      cur = key < cur.key ? cur.left : cur.right;
    }
    return false;
  }

  insert(key: number, priority?: number): void {
    const p = priority ?? defaultPriority(key);
    this.root = this.#insert(this.root, key, p);
  }

  #rotateRight(y: TNode): TNode {
    const x = y.left!;
    y.left = x.right;
    x.right = y;
    return x;
  }

  #rotateLeft(x: TNode): TNode {
    const y = x.right!;
    x.right = y.left;
    y.left = x;
    return y;
  }

  #insert(node: TNode | null, key: number, priority: number): TNode {
    if (node === null) return { key, priority, left: null, right: null };
    if (key === node.key) return node;
    if (key < node.key) {
      node.left = this.#insert(node.left, key, priority);
      if (node.left.priority < node.priority) return this.#rotateRight(node);
    } else {
      node.right = this.#insert(node.right, key, priority);
      if (node.right.priority < node.priority) return this.#rotateLeft(node);
    }
    return node;
  }

  delete(key: number): boolean {
    if (!this.search(key)) return false;
    this.root = this.#delete(this.root, key);
    return true;
  }

  #delete(node: TNode | null, key: number): TNode | null {
    if (node === null) return null;
    if (key < node.key) {
      node.left = this.#delete(node.left, key);
      return node;
    }
    if (key > node.key) {
      node.right = this.#delete(node.right, key);
      return node;
    }
    if (node.left === null) return node.right;
    if (node.right === null) return node.left;
    if (node.left.priority <= node.right.priority) {
      const lifted = this.#rotateRight(node);
      lifted.right = this.#delete(lifted.right, key);
      return lifted;
    }
    const lifted = this.#rotateLeft(node);
    lifted.left = this.#delete(lifted.left, key);
    return lifted;
  }

  shape(): TreapShape {
    const of = (n: TNode | null): TreapShape =>
      n === null ? null : [n.key, n.priority, of(n.left), of(n.right)];
    return of(this.root);
  }

  shapeKeysOnly(): TreapShape {
    const of = (n: TNode | null): TreapShape =>
      n === null ? null : [n.key, null, of(n.left), of(n.right)];
    return of(this.root);
  }
}

/** Parses `p=<num>` from a tree node annotation, or null if absent. */
export function parsePriorityNote(text: string | undefined): number | null {
  if (text === undefined) return null;
  const m = /^p=(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)$/i.exec(text);
  return m === null ? null : Number(m[1]);
}

/** Drawn treap shape as nested `[key, priority, left, right]`. */
export function drawnTreapShape(
  tree: TreeState,
  includePriority = true,
): TreapShape {
  const byId = new Map(tree.data.nodes.map((n) => [n.id, n]));
  const of = (id: string | null): TreapShape => {
    if (id === null) return null;
    const n = byId.get(id)!;
    return [
      n.value,
      includePriority ? parsePriorityNote(tree.marks.notes[id]) : null,
      of(n.children[0] ?? null),
      of(n.children[1] ?? null),
    ];
  };
  return of(tree.data.roots[0] ?? null);
}

/**
 * Checks treap invariants on a drawn `TreeState`: at most one root,
 * strictly ascending BST keys, every node annotated with `p=<priority>`,
 * and min-heap order (`parent.priority <= child.priority`).
 */
export function treapProblems(tree: TreeState): string[] {
  const problems: string[] = [];
  if (tree.data.roots.length > 1) problems.push('more than one root');
  const byId = new Map(tree.data.nodes.map((n) => [n.id, n]));
  const keys: number[] = [];
  const check = (id: string | null, parentP: number | null) => {
    if (id === null) return;
    const n = byId.get(id)!;
    const p = parsePriorityNote(tree.marks.notes[id]);
    if (p === null)
      problems.push(`missing priority note on ${String(n.value)}`);
    else if (parentP !== null && p < parentP)
      problems.push(
        `heap violation at ${String(n.value)}: p=${p} < parent p=${parentP}`,
      );
    check(n.children[0] ?? null, p);
    keys.push(n.value as number);
    check(n.children[1] ?? null, p);
  };
  check(tree.data.roots[0] ?? null, null);
  for (let k = 1; k < keys.length; k++)
    if (!(keys[k - 1]! < keys[k]!))
      problems.push(`keys out of order: ${keys[k - 1]} before ${keys[k]}`);
  return problems;
}
