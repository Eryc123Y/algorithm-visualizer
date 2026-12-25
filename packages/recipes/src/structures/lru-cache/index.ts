/**
 * LRU cache operations: `lru-cache.get`, `lru-cache.put`, and the sequence
 * `lru-cache`. Maintains recency order in a doubly linked list (`cache`, MRU
 * at head and LRU at tail) alongside a side lookup table (`map`) for O(1)
 * key lookup.
 */
import type { StructureDeclInput } from '@algomotion/spec';

import { defineStructure, operationsOf } from '../../structure.ts';
import { textIn } from '../../text.ts';
import { LRU_GET, LRU_PUT } from './listings.ts';
import {
  buildLruCache,
  describeLruCache,
  entryLabel,
  type LruCacheFrom,
  type LruCacheState,
} from './model.ts';
import { LruCacheFromSchema, SafeInt } from './notation.ts';
import { clearPointers, get, put } from './operations.ts';

export type {
  CacheEntry,
  LruCacheFrom,
  LruCacheState,
  LruNode,
} from './model.ts';
export {
  MAX_CAPACITY as LRU_MAX_CAPACITY,
  parseCacheEntries,
} from './notation.ts';

function declareCache(
  s: LruCacheState,
): StructureDeclInput & { kind: 'linkedList' } {
  return {
    kind: 'linkedList',
    doubly: true,
    initial: s.entries.map((e) => ({
      id: e.id,
      value: entryLabel(e.key, e.value),
    })),
  };
}

const SAMPLE: LruCacheFrom = {
  capacity: 3,
  entries: [
    { key: 3, value: 30 },
    { key: 2, value: 20 },
    { key: 1, value: 10 },
  ],
};

const op = operationsOf<LruCacheState, LruCacheFrom, 'linkedList'>();

const getOp = op({
  name: 'get',
  title: { en: 'get', zh: '查询' },
  summary: {
    en: 'Looks up a key in O(1) via the map; on a hit, promotes its node to the front as most recently used and returns its value.',
    zh: '借助映射表在 O(1) 时间内查找键；若命中，则将其节点移至表头作为最近使用项并返回对应的值。',
  },
  args: {
    key: SafeInt.describe('The safe integer key to look up.'),
  },
  examples: [
    { from: SAMPLE, key: 1 },
    { from: SAMPLE, key: 4 },
  ],
  code: LRU_GET,
  titleOf: ({ key }) => ({ en: `get ${key}`, zh: `查询 ${key}` }),
  apply: (s, { key }, trace, on, sides) => get(s, key, trace, on, sides),
});

const putOp = op({
  name: 'put',
  title: { en: 'put', zh: '写入' },
  summary: {
    en: 'Updates an existing key and moves it to the front, or inserts a new key at the front after evicting the least recently used tail if full.',
    zh: '若键已存在则更新其值并移至表头；否则在表头插入新键，若缓存已满则先从表尾淘汰最久未使用的项。',
  },
  args: {
    key: SafeInt.describe('The safe integer key to insert or update.'),
    value: SafeInt.describe('The safe integer value to store for the key.'),
  },
  examples: [
    { from: SAMPLE, key: 4, value: 40 },
    { from: SAMPLE, key: 2, value: 25 },
  ],
  code: LRU_PUT,
  titleOf: ({ key, value }) => ({
    en: `put ${key} ${value}`,
    zh: `写入 ${key}:${value}`,
  }),
  apply: (s, { key, value }, trace, on, sides) =>
    put(s, key, value, trace, on, sides),
});

/** Operations on an LRU cache with a doubly linked list and auxiliary lookup map. */
export const lruCache = defineStructure<
  LruCacheState,
  LruCacheFrom,
  'linkedList'
>({
  id: 'lru-cache',
  title: { en: 'LRU cache', zh: 'LRU 缓存' },
  topic: 'lists',
  summary: {
    en: 'Serves O(1) get and put operations by pairing a doubly linked recency list with a key lookup map, evicting the least recently used tail entry when full.',
    zh: '将维护访问次序的双向链表与键映射表结合，以 O(1) 时间完成查询与写入，缓存满时从表尾淘汰最久未使用的项。',
  },
  name: 'cache',
  heading: { en: 'cache (MRU → LRU)', zh: '缓存（最近 → 最久）' },
  kind: 'linkedList',
  from: LruCacheFromSchema,
  examples: [
    {
      from: {
        capacity: 3,
        entries: [
          { key: 2, value: 20 },
          { key: 1, value: 10 },
        ],
      },
      ops: [
        { op: 'put', key: 3, value: 30 },
        { op: 'get', key: 1 },
        { op: 'put', key: 4, value: 40 },
        { op: 'get', key: 2 },
        { op: 'put', key: 3, value: 35 },
      ],
    },
  ],
  start: buildLruCache,
  describe: describeLruCache,
  declare: declareCache,
  auxiliary(from, _calls, locale = 'en') {
    const initial: (number | null)[][] = Array.from(
      { length: from.capacity },
      (_, r) => {
        const entry = from.entries[r];
        return entry === undefined ? [null, null] : [entry.key, entry.value];
      },
    );
    return {
      map: {
        kind: 'table',
        place: 'side',
        label: textIn({ en: 'map', zh: '映射表' }, locale),
        rows: from.capacity,
        columns: 2,
        initial,
        columnLabels: [
          textIn({ en: 'key', zh: '键' }, locale),
          textIn({ en: 'value', zh: '值' }, locale),
        ],
      },
    };
  },
  clear: clearPointers,
  initialLinks(state) {
    return state.entries.map((entry) => ({
      id: `lnk_${entry.id}`,
      from: { structure: 'map', cell: [entry.slot, 0] as [number, number] },
      to: { structure: 'cache', id: entry.id },
    }));
  },
  operations: [getOp, putOp],
});
