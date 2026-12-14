/**
 * Pure immutable model for an LRU cache with bounded capacity (`1..MAX_CAPACITY`).
 *
 * Entries are ordered from most recently used (MRU, index 0) to least recently
 * used (LRU, index `entries.length - 1`). Each entry keeps a stable linked-list
 * node id (`n0`, `n1`, ...) and its assigned row slot (`0..capacity - 1`) in
 * the auxiliary lookup table `map`.
 */
import { assertSafeInt, MAX_CAPACITY, type LruCacheFrom } from './notation.ts';

export type { CacheEntry, LruCacheFrom } from './notation.ts';

export interface LruNode {
  readonly id: string;
  readonly key: number;
  readonly value: number;
  /** Row index (`0..capacity - 1`) of this entry in the auxiliary `map` table. */
  readonly slot: number;
}

export interface LruCacheState {
  readonly capacity: number;
  /** Live entries ordered from MRU (index 0) to LRU (tail). */
  readonly entries: readonly LruNode[];
  /** Monotonic counter for allocating fresh linked-list node ids. */
  readonly made: number;
}

/** Concise `key:value` display label for a doubly linked list node. */
export const entryLabel = (key: number, value: number): string =>
  `${key}:${value}`;

/** Builds an immutable LRU cache state from `from`; throws `RangeError` if invalid. */
export function buildLruCache(from: LruCacheFrom): LruCacheState {
  const capacity = assertSafeInt(from.capacity, 'Cache capacity');
  if (capacity < 1 || capacity > MAX_CAPACITY)
    throw new RangeError(
      `Cache capacity must be between 1 and ${MAX_CAPACITY}, not ${capacity}`,
    );
  if (from.entries.length > capacity)
    throw new RangeError(
      `Initial entries (${from.entries.length}) exceed cache capacity (${capacity})`,
    );
  const seen = new Set<number>();
  const entries: LruNode[] = [];
  for (let i = 0; i < from.entries.length; i++) {
    const raw = from.entries[i]!;
    const key = assertSafeInt(raw.key, `Key at index ${i}`);
    const value = assertSafeInt(raw.value, `Value at index ${i}`);
    if (seen.has(key))
      throw new RangeError(
        `Duplicate key ${key} in initial entries; keys in an LRU cache must be unique`,
      );
    seen.add(key);
    entries.push({ id: `n${i}`, key, value, slot: i });
  }
  return { capacity, entries, made: entries.length };
}

/** Returns the canonical starting description that rebuilds the same cache order. */
export const describeLruCache = (s: LruCacheState): LruCacheFrom => ({
  capacity: s.capacity,
  entries: s.entries.map(({ key, value }) => ({ key, value })),
});

/** Finds the lowest unoccupied row index in `0..capacity - 1` for the auxiliary `map`. */
export function nextFreeSlot(s: LruCacheState): number {
  const used = new Set(s.entries.map((e) => e.slot));
  for (let slot = 0; slot < s.capacity; slot++) {
    if (!used.has(slot)) return slot;
  }
  throw new Error('No free map slot available in non-full LRU cache');
}
