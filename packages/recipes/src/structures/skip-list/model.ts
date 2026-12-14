/**
 * Pure immutable model for a skip list (ADR 0047): a row of towers sorted
 * by distinct safe integer keys, with deterministic ids `n0`, `n1`, ...
 * and deterministic default heights derived from a 32-bit hash of the key.
 */
import { SKIP_LIST_HEAD } from '@algomotion/spec';

import { MAX_SIZE } from '../../structure.ts';
import { safeKey } from '../b-plus-tree/notation.ts';

/** Maximum allowed `maxLevel` in the `skip-list` module. */
export const MAX_LEVEL = 8;

/** Default `maxLevel` when omitted. */
export const DEFAULT_MAX_LEVEL = 4;

export interface SkipNode {
  readonly id: string;
  readonly key: number;
  readonly height: number;
}

export interface SkipList {
  readonly maxLevel: number;
  /** Nodes strictly sorted by `key`. */
  readonly nodes: readonly SkipNode[];
  /** Counter for the next deterministic node id (`n0`, `n1`, ...). */
  readonly next: number;
}

export function emptyList(maxLevel: number = DEFAULT_MAX_LEVEL): SkipList {
  checkMaxLevel(maxLevel);
  return { maxLevel, nodes: [], next: 0 };
}

export function checkMaxLevel(maxLevel: number): number {
  if (!Number.isSafeInteger(maxLevel) || maxLevel < 1 || maxLevel > MAX_LEVEL) {
    throw new RangeError(
      `maxLevel must be an integer from 1 to ${MAX_LEVEL}, not ${maxLevel}`,
    );
  }
  return maxLevel;
}

export function checkHeight(
  height: number,
  maxLevel: number,
  key: number,
): number {
  if (!Number.isSafeInteger(height) || height < 1 || height > maxLevel) {
    throw new RangeError(
      `Height for key ${key} must be an integer from 1 to ${maxLevel}, not ${height}`,
    );
  }
  return height;
}

const scratch = new DataView(new ArrayBuffer(8));

/**
 * Deterministic tower height in `1..maxLevel` derived purely from `key`
 * (ADR 0047): uses the same 32-bit hash as `treap`'s `defaultPriority`,
 * returning 1 plus the number of trailing 1-bits, capped at `maxLevel`.
 */
export function defaultHeight(key: number, maxLevel: number): number {
  const k = safeKey(key);
  checkMaxLevel(maxLevel);
  scratch.setFloat64(0, k === 0 ? 0 : k, true);
  let h =
    (scratch.getUint32(0, true) ^
      Math.imul(scratch.getUint32(4, true), 0x9e3779b1)) >>>
    0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  let height = 1;
  while (height < maxLevel && (h & 1) === 1) {
    height++;
    h >>>= 1;
  }
  return height;
}

/** Tallest tower height in `list`, or 0 when empty. */
export function tallestHeight(list: SkipList): number {
  let max = 0;
  for (const node of list.nodes) if (node.height > max) max = node.height;
  return max;
}

/** Top 0-based level a search starts from: `max(1, tallest height) - 1`. */
export const topLevel = (list: SkipList): number =>
  Math.max(1, tallestHeight(list)) - 1;

/** Row index of `id`, or -1 for the head. */
export function indexOfId(list: SkipList, id: string): number {
  if (id === SKIP_LIST_HEAD) return -1;
  return list.nodes.findIndex((n) => n.id === id);
}

/** Node with `id`, or undefined for the head or missing id. */
export const nodeById = (list: SkipList, id: string): SkipNode | undefined =>
  id === SKIP_LIST_HEAD ? undefined : list.nodes.find((n) => n.id === id);

/** First node to the right of `towerId` whose height exceeds `level`. */
export function nextAt(
  list: SkipList,
  towerId: string,
  level: number,
): SkipNode | undefined {
  const start = indexOfId(list, towerId) + 1;
  for (let i = start; i < list.nodes.length; i++) {
    const node = list.nodes[i]!;
    if (node.height > level) return node;
  }
  return undefined;
}

/** Inserts a new node at row position `index` with id `n${list.next}`. */
export function insertNode(
  list: SkipList,
  index: number,
  key: number,
  height: number,
): { readonly list: SkipList; readonly node: SkipNode } {
  const node: SkipNode = {
    id: `n${list.next}`,
    key: key === 0 ? 0 : key,
    height,
  };
  const nodes = [
    ...list.nodes.slice(0, index),
    node,
    ...list.nodes.slice(index),
  ];
  return {
    list: { maxLevel: list.maxLevel, nodes, next: list.next + 1 },
    node,
  };
}

/** Removes the node with `id`, preserving `next` so ids never repeat. */
export function removeNode(list: SkipList, id: string): SkipList {
  return {
    maxLevel: list.maxLevel,
    nodes: list.nodes.filter((n) => n.id !== id),
    next: list.next,
  };
}

/**
 * Builds a skip list from `[key, height]` pairs in any order. Ids `n0`,
 * `n1`, ... are assigned in the order given, then sorted by key ascending.
 */
export function buildFromTowers(
  maxLevel: number,
  towers: readonly (readonly [number, number])[],
): SkipList {
  checkMaxLevel(maxLevel);
  if (towers.length > MAX_SIZE) {
    throw new RangeError(`A skip list holds at most ${MAX_SIZE} keys`);
  }
  const seen = new Set<number>();
  const created: SkipNode[] = [];
  for (let i = 0; i < towers.length; i++) {
    const [rawKey, rawHeight] = towers[i]!;
    const key = safeKey(rawKey);
    if (seen.has(key)) throw new RangeError(`The key ${key} is given twice`);
    seen.add(key);
    const height = checkHeight(rawHeight, maxLevel, key);
    created.push({ id: `n${i}`, key, height });
  }
  created.sort((a, b) => a.key - b.key);
  return { maxLevel, nodes: created, next: created.length };
}

/**
 * Builds a skip list from keys in any order using `defaultHeight`. Ids
 * `n0`, `n1`, ... are assigned in the order given, then sorted by key.
 */
export function buildFromKeys(
  maxLevel: number,
  keys: readonly number[],
): SkipList {
  checkMaxLevel(maxLevel);
  if (keys.length > MAX_SIZE) {
    throw new RangeError(`A skip list holds at most ${MAX_SIZE} keys`);
  }
  return buildFromTowers(
    maxLevel,
    keys.map((raw) => {
      const k = safeKey(raw);
      return [k, defaultHeight(k, maxLevel)] as const;
    }),
  );
}

/** Canonical description returned by `after`. */
export function describeList(list: SkipList): {
  readonly maxLevel: number;
  readonly towers: [number, number][];
} {
  return {
    maxLevel: list.maxLevel,
    towers: list.nodes.map((n) => [n.key, n.height]),
  };
}
