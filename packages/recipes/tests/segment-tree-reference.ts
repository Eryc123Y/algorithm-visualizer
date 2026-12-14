/**
 * Independent naive-array reference implementation for sum segment trees,
 * plus tree-drawing verification helpers for testing `segment-tree`.
 */
import type { TreeState } from '@algomotion/core';

import {
  assertSafeInt,
  checkedAdd,
} from '../src/structures/segment-tree/notation.ts';

export class RefSegmentTree {
  readonly values: number[];

  constructor(initial: readonly number[]) {
    this.values = initial.map((v, i) =>
      assertSafeInt(v, `Value at index ${i}`),
    );
  }

  query(l: number, r: number): number {
    let total = 0;
    for (let i = l; i <= r; i++) total = checkedAdd(total, this.values[i]!);
    return total;
  }

  update(index: number, value: number): void {
    this.values[index] = assertSafeInt(value, 'Update value');
  }
}

/**
 * Extracts the canonical preorder structure `[id, value, leftId, rightId]`
 * from a rendered `TreeState` so frame 0 / final frame can be compared cleanly.
 */
export function drawnSegmentTree(
  state: TreeState,
): readonly (readonly [string, number, string | null, string | null])[] {
  const byId = new Map(state.data.nodes.map((n) => [n.id, n]));
  const out: (readonly [string, number, string | null, string | null])[] = [];
  const walk = (id: string | null) => {
    if (id === null) return;
    const node = byId.get(id);
    if (node === undefined) throw new Error(`Missing node ${id}`);
    const left = node.children[0] ?? null;
    const right = node.children[1] ?? null;
    out.push([id, Number(node.value), left, right]);
    walk(left);
    walk(right);
  };
  for (const r of state.data.roots) walk(r);
  return out;
}

/**
 * Checks every segment-tree invariant on a rendered `TreeState`:
 * - Single root, binary tree of exactly `2 * n - 1` nodes.
 * - Leaves in left-to-right order equal `expectedValues`.
 * - Every internal node equals the exact sum of its two children.
 */
export function segmentTreeProblems(
  state: TreeState,
  expectedValues: readonly number[],
): string[] {
  const problems: string[] = [];
  if (state.data.roots.length !== 1) {
    problems.push(`expected 1 root, got ${state.data.roots.length}`);
    return problems;
  }
  const byId = new Map(state.data.nodes.map((n) => [n.id, n]));
  const leaves: number[] = [];

  const check = (id: string): number => {
    const node = byId.get(id);
    if (node === undefined) {
      problems.push(`missing node ${id}`);
      return 0;
    }
    const left = node.children[0] ?? null;
    const right = node.children[1] ?? null;
    const val = Number(node.value);
    if (left === null && right === null) {
      leaves.push(val);
      return val;
    }
    if (left === null || right === null) {
      problems.push(`node ${id} has only one child`);
      return val;
    }
    const expected = checkedAdd(check(left), check(right));
    if (val !== expected)
      problems.push(`node ${id} holds ${val}, expected ${expected}`);
    return val;
  };

  check(state.data.roots[0]!);
  if (state.data.nodes.length !== 2 * expectedValues.length - 1)
    problems.push(
      `expected ${2 * expectedValues.length - 1} nodes, got ${state.data.nodes.length}`,
    );
  if (
    leaves.length !== expectedValues.length ||
    leaves.some((v, k) => v !== expectedValues[k])
  )
    problems.push(
      `leaves [${leaves.join(', ')}] do not match [${expectedValues.join(', ')}]`,
    );
  return problems;
}
