/**
 * LRU cache operations (`get`, `put`) recorded step by step on a doubly linked
 * list (`cache`, MRU at head index 0 and LRU at tail) paired with a side lookup
 * table (`map`) representing the O(1) key-to-node hash map.
 */
import type { Handle } from '../../recorder.ts';
import type { Applied, Sides } from '../../structure.ts';
import type { Trace } from '../../trace.ts';
import {
  entryLabel,
  nextFreeSlot,
  type LruCacheState,
  type LruNode,
} from './model.ts';
import { assertSafeInt } from './notation.ts';

export type On = Handle<'linkedList'>;

/** Clears any temporary marks or pointers an earlier operation left behind. */
export function clearPointers(on: On, sides: Sides): void {
  on.pointer({ name: 'x', index: null });
  const map = sides['map'] as Handle<'table'> | undefined;
  map?.resetMarks();
}

/** Keeps `head` (MRU) and `tail` (LRU) pointers aligned with list bounds. */
function syncHeadTail(on: On, length: number): void {
  if (length === 0) {
    on.pointer({ name: 'head', index: null }).pointer({
      name: 'tail',
      index: null,
    });
    return;
  }
  on.pointer({ name: 'head', index: 0 }).pointer({
    name: 'tail',
    index: length - 1,
  });
}

/**
 * Slides the node at row position `at` (`1 <= at < length`) to index 0 (MRU)
 * via `move` and rewires all affected `next` and `prev` links in the same step
 * so every frame shows a valid doubly linked list (ADR 0036).
 */
function promoteToHead(on: On, at: number, length: number): void {
  on.move({ from: at, to: 0 });
  // After moving `at` to 0, old predecessor sits at `at`, old successor (if
  // any) sits at `at + 1`, and old head sits at 1.
  on.link({ from: at, to: at + 1 < length ? at + 1 : null, field: 'next' });
  if (at + 1 < length) on.link({ from: at + 1, to: at, field: 'prev' });
  on.link({ from: 0, to: null, field: 'prev' })
    .link({ from: 0, to: 1, field: 'next' })
    .link({ from: 1, to: 0, field: 'prev' });
  syncHeadTail(on, length);
}

/** Looks up `key`; promotes its node to MRU on hit, or returns `null` on miss. */
export function get(
  s: LruCacheState,
  rawKey: number,
  trace: Trace,
  on: On,
  sides: Sides,
): Applied<LruCacheState> {
  const key = assertSafeInt(rawKey, 'Key');
  const map = sides['map'] as Handle<'table'> | undefined;
  const at = s.entries.findIndex((e) => e.key === key);

  if (at < 0) {
    trace.step(
      'miss',
      {
        en: `Look up key ${key} in map: not found, so return a miss.`,
        zh: `在映射表中查找键 ${key}：未命中。`,
      },
      { vars: { key } },
    );
    syncHeadTail(on, s.entries.length);
    on.pointer({ name: 'x', index: null });
    return { state: s, result: null };
  }

  const node = s.entries[at]!;
  const label = entryLabel(node.key, node.value);
  trace.step(
    'hit',
    {
      en: `Look up key ${key} in map: hit with value ${node.value}.`,
      zh: `在映射表中查找键 ${key}：命中，对应的值为 ${node.value}。`,
    },
    { vars: { key, val: node.value } },
  );
  syncHeadTail(on, s.entries.length);
  on.pointer({ name: 'x', index: at }).highlight({ indices: [at] });
  map?.highlight({
    cells: [
      [node.slot, 0],
      [node.slot, 1],
    ],
  });
  trace.highlightLinks([`lnk_${node.id}`]);

  let nextEntries = s.entries;
  if (at > 0) {
    trace.step(
      'promote',
      {
        en: `Move ${label} to the front as the most recently used entry and relink its neighbours.`,
        zh: `将 ${label} 移至表头作为最近使用项，并重新链接相邻节点。`,
      },
      { vars: { key, val: node.value } },
    );
    promoteToHead(on, at, s.entries.length);
    on.pointer({ name: 'x', index: 0 }).highlight({ indices: [0] });
    map?.highlight({
      cells: [
        [node.slot, 0],
        [node.slot, 1],
      ],
    });
    trace.highlightLinks([`lnk_${node.id}`]);
    nextEntries = [node, ...s.entries.slice(0, at), ...s.entries.slice(at + 1)];
  }

  trace.step(
    'done',
    at === 0
      ? {
          en: `${label} is already at the front; return ${node.value}.`,
          zh: `${label} 已位于表头，返回 ${node.value}。`,
        }
      : {
          en: `Return ${node.value}.`,
          zh: `返回 ${node.value}。`,
        },
    { vars: { key, val: node.value } },
  );
  on.pointer({ name: 'x', index: null }).highlight({ indices: [0] });
  map?.highlight({
    cells: [
      [node.slot, 0],
      [node.slot, 1],
    ],
  });
  trace.highlightLinks([`lnk_${node.id}`]);

  return {
    state: at === 0 ? s : { ...s, entries: nextEntries },
    result: node.value,
  };
}

/**
 * Inserts or updates `(key, value)` as the most recently used entry, evicting
 * the least recently used tail entry first when inserting into a full cache.
 */
export function put(
  s: LruCacheState,
  rawKey: number,
  rawValue: number,
  trace: Trace,
  on: On,
  sides: Sides,
): Applied<LruCacheState> {
  const key = assertSafeInt(rawKey, 'Key');
  const value = assertSafeInt(rawValue, 'Value');
  const map = sides['map'] as Handle<'table'> | undefined;
  const at = s.entries.findIndex((e) => e.key === key);
  const label = entryLabel(key, value);

  if (at >= 0) {
    const old = s.entries[at]!;
    const updated: LruNode = { ...old, value };
    trace.step(
      'update',
      {
        en: `Key ${key} is in map: update its value from ${old.value} to ${value}.`,
        zh: `键 ${key} 已在映射表中：将其值从 ${old.value} 更新为 ${value}。`,
      },
      { vars: { key, val: value } },
    );
    syncHeadTail(on, s.entries.length);
    on.set({ index: at, value: label })
      .pointer({ name: 'x', index: at })
      .highlight({ indices: [at] });
    map?.set({ cell: [old.slot, 1], value }).highlight({
      cells: [
        [old.slot, 0],
        [old.slot, 1],
      ],
    });
    trace.highlightLinks([`lnk_${old.id}`]);

    if (at > 0) {
      trace.step(
        'promote',
        {
          en: `Move ${label} to the front as the most recently used entry and relink its neighbours.`,
          zh: `将 ${label} 移至表头作为最近使用项，并重新链接相邻节点。`,
        },
        { vars: { key, val: value } },
      );
      promoteToHead(on, at, s.entries.length);
      on.pointer({ name: 'x', index: null }).highlight({ indices: [0] });
      map?.highlight({
        cells: [
          [old.slot, 0],
          [old.slot, 1],
        ],
      });
      trace.highlightLinks([`lnk_${old.id}`]);
      const entries = [
        updated,
        ...s.entries.slice(0, at),
        ...s.entries.slice(at + 1),
      ];
      return { state: { ...s, entries }, result: null };
    }

    trace.step(
      'done',
      {
        en: `${label} is already at the front; no move is needed.`,
        zh: `${label} 已位于表头，无需移动。`,
      },
      { vars: { key, val: value } },
    );
    on.pointer({ name: 'x', index: null }).highlight({ indices: [0] });
    map?.highlight({
      cells: [
        [old.slot, 0],
        [old.slot, 1],
      ],
    });
    trace.highlightLinks([`lnk_${old.id}`]);
    const entries = [updated, ...s.entries.slice(1)];
    return { state: { ...s, entries }, result: null };
  }

  let entries = s.entries;
  let slot: number;
  const wasFull = entries.length === s.capacity;

  if (wasFull) {
    const last = entries.length - 1;
    const victim = entries[last]!;
    const victimLabel = entryLabel(victim.key, victim.value);
    slot = victim.slot;
    trace.step(
      'evict',
      {
        en: `Key ${key} is not in map and the cache is full (${s.capacity}/${s.capacity}): evict the least recently used entry ${victimLabel} from the tail and remove key ${victim.key} from map.`,
        zh: `键 ${key} 不在映射表中且缓存已满（${s.capacity}/${s.capacity}）：从表尾淘汰最久未使用的 ${victimLabel}，并从映射表中删除键 ${victim.key}。`,
      },
      { vars: { key, val: value, evicted: victim.key } },
    );
    on.remove({ index: last });
    syncHeadTail(on, last);
    on.pointer({ name: 'x', index: null });
    map
      ?.set({ cell: [slot, 0], value: null })
      .set({ cell: [slot, 1], value: null })
      .highlight({
        cells: [
          [slot, 0],
          [slot, 1],
        ],
      });
    trace.unlink(`lnk_${victim.id}`);
    entries = entries.slice(0, last);
  } else {
    slot = nextFreeSlot(s);
  }

  const id = `n${s.made}`;
  const fresh: LruNode = { id, key, value, slot };
  trace.step(
    'insert',
    wasFull
      ? {
          en: `Insert ${label} at the front as the most recently used entry and record key ${key} in map.`,
          zh: `在表头插入 ${label} 作为最近使用项，并在映射表中记录键 ${key}。`,
        }
      : {
          en: `Key ${key} is not in map and the cache has room (${entries.length}/${s.capacity}): insert ${label} at the front and record key ${key} in map.`,
          zh: `键 ${key} 不在映射表中且缓存还有空位（${entries.length}/${s.capacity}）：在表头插入 ${label}，并在映射表中记录键 ${key}。`,
        },
    { vars: { key, val: value } },
  );
  on.insert({ index: 0, element: { id, value: label } });
  if (entries.length > 0) {
    on.link({ from: 0, to: 1, field: 'next' }).link({
      from: 1,
      to: 0,
      field: 'prev',
    });
  }
  syncHeadTail(on, entries.length + 1);
  on.pointer({ name: 'x', index: null }).highlight({ indices: [0] });
  map
    ?.set({ cell: [slot, 0], value: key })
    .set({ cell: [slot, 1], value })
    .highlight({
      cells: [
        [slot, 0],
        [slot, 1],
      ],
    });
  trace.link({
    id: `lnk_${fresh.id}`,
    from: { structure: 'map', cell: [slot, 0] },
    to: { structure: 'cache', id: fresh.id },
  });
  trace.highlightLinks([`lnk_${fresh.id}`]);

  return {
    state: {
      capacity: s.capacity,
      entries: [fresh, ...entries],
      made: s.made + 1,
    },
    result: null,
  };
}
