/**
 * Independent reference implementation of an LRU cache using standard JS `Map`
 * insertion-order semantics, plus structural validators for the drawn doubly
 * linked list (`cache`) and auxiliary lookup table (`map`).
 */
import type { LinkedListState, TableState } from '@algomotion/core';

import type { CacheEntry } from '../src/structures/lru-cache/model.ts';

/**
 * Reference LRU cache backed by a JS `Map` where iteration order runs from
 * oldest (LRU) to newest (MRU).
 */
export class RefLruCache {
  readonly capacity: number;
  readonly #map = new Map<number, number>();

  constructor(capacity: number, initial: readonly CacheEntry[] = []) {
    if (!Number.isSafeInteger(capacity) || capacity < 1)
      throw new RangeError(`Invalid capacity ${capacity}`);
    if (initial.length > capacity)
      throw new RangeError(
        `Initial entries (${initial.length}) exceed capacity (${capacity})`,
      );
    this.capacity = capacity;
    // `initial` is MRU -> LRU; insert in reverse so Map iteration is LRU -> MRU.
    for (let i = initial.length - 1; i >= 0; i--) {
      const { key, value } = initial[i]!;
      const k = key === 0 ? 0 : key;
      const v = value === 0 ? 0 : value;
      if (this.#map.has(k)) throw new RangeError(`Duplicate key ${k}`);
      this.#map.set(k, v);
    }
  }

  get(key: number): number | null {
    const k = key === 0 ? 0 : key;
    if (!this.#map.has(k)) return null;
    const value = this.#map.get(k)!;
    this.#map.delete(k);
    this.#map.set(k, value);
    return value;
  }

  put(key: number, value: number): void {
    const k = key === 0 ? 0 : key;
    const v = value === 0 ? 0 : value;
    if (this.#map.has(k)) {
      this.#map.delete(k);
      this.#map.set(k, v);
      return;
    }
    if (this.#map.size === this.capacity) {
      const oldest = this.#map.keys().next().value;
      if (oldest !== undefined) this.#map.delete(oldest);
    }
    this.#map.set(k, v);
  }

  /** Entries ordered from MRU (index 0) to LRU (tail). */
  entries(): CacheEntry[] {
    return [...this.#map.entries()]
      .reverse()
      .map(([key, value]) => ({ key, value }));
  }
}

/** Canonical value-only view of the drawn `cache` list for ADR 0018 checks. */
export function drawnLruCache(list: LinkedListState): readonly unknown[] {
  return list.data.map((n) => n.value);
}

/**
 * Checks structural invariants of the drawn `cache` doubly linked list and
 * auxiliary `map` lookup table against `expected` entries and `capacity`.
 */
export function lruCacheProblems(
  list: LinkedListState,
  table: TableState,
  expected: readonly CacheEntry[],
  capacity: number,
  checkPointers = true,
): string[] {
  const problems: string[] = [];
  if (!list.doubly) problems.push('cache list must be doubly linked');
  if (list.data.length > capacity)
    problems.push(
      `cache length ${list.data.length} exceeds capacity ${capacity}`,
    );

  const expectedLabels = expected.map((e) => `${e.key}:${e.value}`);
  const actualLabels = list.data.map((n) => n.value);
  if (
    actualLabels.length !== expectedLabels.length ||
    actualLabels.some((v, i) => v !== expectedLabels[i])
  ) {
    problems.push(
      `cache order mismatch: got ${JSON.stringify(actualLabels)}, expected ${JSON.stringify(expectedLabels)}`,
    );
  }

  // Doubly linked list pointer integrity
  for (let i = 0; i < list.data.length; i++) {
    const node = list.data[i]!;
    const wantNext = i + 1 < list.data.length ? list.data[i + 1]!.id : null;
    const wantPrev = i > 0 ? list.data[i - 1]!.id : null;
    if (node.next !== wantNext)
      problems.push(
        `node ${i} (${node.id}) next is ${String(node.next)}, expected ${String(wantNext)}`,
      );
    if (node.prev !== wantPrev)
      problems.push(
        `node ${i} (${node.id}) prev is ${String(node.prev)}, expected ${String(wantPrev)}`,
      );
  }

  if (checkPointers) {
    const head = list.marks.pointers['head'];
    const tail = list.marks.pointers['tail'];
    if (list.data.length === 0) {
      if (head !== undefined) problems.push(`empty cache has head=${head}`);
      if (tail !== undefined) problems.push(`empty cache has tail=${tail}`);
    } else {
      if (head !== list.data[0]!.id)
        problems.push(`head is ${String(head)}, expected ${list.data[0]!.id}`);
      if (tail !== list.data.at(-1)!.id)
        problems.push(
          `tail is ${String(tail)}, expected ${list.data.at(-1)!.id}`,
        );
    }
  }

  // Auxiliary `map` table integrity
  if (table.data.length !== capacity)
    problems.push(
      `map table has ${table.data.length} rows, expected ${capacity}`,
    );
  const mapEntries = new Map<number, number>();
  for (let r = 0; r < table.data.length; r++) {
    const row = table.data[r]!;
    if (row.length !== 2) {
      problems.push(`map row ${r} has ${row.length} columns, expected 2`);
      continue;
    }
    const [k, v] = row;
    if (k === null && v === null) continue;
    if (typeof k !== 'number' || typeof v !== 'number') {
      problems.push(`map row ${r} is malformed: [${String(k)}, ${String(v)}]`);
      continue;
    }
    if (mapEntries.has(k)) problems.push(`map has duplicate key ${k}`);
    mapEntries.set(k, v);
  }
  if (mapEntries.size !== expected.length)
    problems.push(
      `map has ${mapEntries.size} live entries, expected ${expected.length}`,
    );
  for (const { key, value } of expected) {
    if (mapEntries.get(key) !== value)
      problems.push(
        `map[${key}] is ${String(mapEntries.get(key))}, expected ${value}`,
      );
  }

  return problems;
}
