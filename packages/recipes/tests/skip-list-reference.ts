/**
 * Independent reference skip list built directly on Pugh's forward pointer
 * arrays (no shared code with `packages/recipes/src/structures/skip-list/`).
 */
import { forwardLinks, type SkipListState } from '@algomotion/core';
import { SKIP_LIST_HEAD } from '@algomotion/spec';

interface RefNode {
  readonly key: number;
  readonly height: number;
  readonly forward: (RefNode | null)[];
}

export class RefSkipList {
  readonly maxLevel: number;
  private readonly head: (RefNode | null)[];
  private level = 0;

  constructor(
    maxLevel: number,
    towers: readonly (readonly [number, number])[] = [],
  ) {
    this.maxLevel = maxLevel;
    this.head = Array.from({ length: maxLevel }, () => null);
    for (const [k, h] of towers) this.insert(k, h);
  }

  search(key: number): boolean {
    let forward = this.head;
    for (let i = this.level; i >= 0; i--) {
      while (forward[i] !== null && forward[i]!.key < key) {
        forward = forward[i]!.forward;
      }
    }
    const nxt = forward[0]!;
    return nxt !== null && nxt.key === key;
  }

  insert(key: number, height: number): boolean {
    const update: (RefNode | null)[][] = Array.from(
      { length: this.maxLevel },
      () => this.head,
    );
    let forward = this.head;
    for (let i = this.level; i >= 0; i--) {
      while (forward[i] !== null && forward[i]!.key < key) {
        forward = forward[i]!.forward;
      }
      update[i] = forward;
    }
    const nxt = forward[0]!;
    if (nxt !== null && nxt.key === key) return false;
    const node: RefNode = {
      key,
      height,
      forward: Array.from({ length: height }, () => null),
    };
    for (let i = 0; i < height; i++) {
      node.forward[i] = update[i]![i]!;
      update[i]![i] = node;
    }
    if (height - 1 > this.level) this.level = height - 1;
    return true;
  }

  delete(key: number): boolean {
    const update: (RefNode | null)[][] = Array.from(
      { length: this.maxLevel },
      () => this.head,
    );
    let forward = this.head;
    for (let i = this.level; i >= 0; i--) {
      while (forward[i] !== null && forward[i]!.key < key) {
        forward = forward[i]!.forward;
      }
      update[i] = forward;
    }
    const target = forward[0]!;
    if (target === null || target.key !== key) return false;
    for (let i = 0; i < target.height; i++) {
      update[i]![i] = target.forward[i]!;
    }
    while (this.level > 0 && this.head[this.level] === null) this.level--;
    return true;
  }

  towers(): [number, number][] {
    const out: [number, number][] = [];
    let cur = this.head[0]!;
    while (cur !== null) {
      out.push([cur.key, cur.height]);
      cur = cur.forward[0]!;
    }
    return out;
  }
}

/**
 * Checks all ADR 0047 skip-list invariants on a rendered core `SkipListState`
 * against expected `[key, height]` towers.
 */
export function skipListStateProblems(
  state: SkipListState,
  expectedTowers: readonly (readonly [number, number])[],
): string[] {
  const problems: string[] = [];
  const { maxLevel, nodes } = state.data;

  // Strictly increasing keys and valid heights.
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]!;
    if (typeof n.value !== 'number') {
      problems.push(`node ${n.id} has non-numeric value ${String(n.value)}`);
    } else if (i > 0 && n.value <= (nodes[i - 1]!.value as number)) {
      problems.push(`keys not strictly increasing at index ${i}`);
    }
    if (n.height < 1 || n.height > maxLevel) {
      problems.push(`node ${n.id} height ${n.height} outside [1, ${maxLevel}]`);
    }
  }

  const actual = nodes.map((n) => [n.value, n.height]);
  if (JSON.stringify(actual) !== JSON.stringify(expectedTowers)) {
    problems.push(
      `towers mismatch: got ${JSON.stringify(actual)}, expected ${JSON.stringify(expectedTowers)}`,
    );
  }

  // Forward links at every level visit exactly the nodes taller than `l`
  // in increasing key order and terminate at null.
  const links = forwardLinks(state.data);
  const byFrom = new Map<string, string | null>();
  for (const link of links) byFrom.set(`${link.from}:${link.level}`, link.to);
  const byId = new Map(nodes.map((n) => [n.id, n]));

  for (let l = 0; l < maxLevel; l++) {
    const visited: string[] = [];
    let cur: string | null = byFrom.get(`${SKIP_LIST_HEAD}:${l}`) ?? null;
    while (cur !== null && visited.length <= nodes.length) {
      visited.push(cur);
      cur = byFrom.get(`${cur}:${l}`) ?? null;
    }
    if (cur !== null) problems.push(`cycle in forward links at level ${l}`);
    const expectedIds = nodes.filter((n) => n.height > l).map((n) => n.id);
    if (JSON.stringify(visited) !== JSON.stringify(expectedIds)) {
      problems.push(
        `level ${l} links visited ${JSON.stringify(visited)}, expected ${JSON.stringify(expectedIds)}`,
      );
    }
    for (let i = 1; i < visited.length; i++) {
      const prev = byId.get(visited[i - 1]!)!.value as number;
      const next = byId.get(visited[i]!)!.value as number;
      if (next <= prev)
        problems.push(`level ${l} keys not strictly increasing`);
    }
  }

  return problems;
}
