/**
 * Tests for the `lru-cache` structure module against an independent JS `Map`
 * reference implementation: ADR 0018 invariants, edge cases (capacity = 1,
 * empty cache, head/middle/tail hits and updates, full-cache tail evictions,
 * repeated hit-then-evict ordering), input hardening (safe integers, duplicate
 * keys, capacity overflow, Proxy O(1) zero-read oversized-array rejection,
 * MAX_TEXT character limit), Draft 2020-12 JSON Schema verification, per-frame
 * zero-stale-mark assertions, isolated verbatim Python execution (`-I` and
 * `-I -O`) of emitted standalone and chained listings, and fast-check random
 * operation sequences.
 */
import { spawnSync } from 'node:child_process';

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import type { Trace } from '@algomotion/core';

import {
  findAlgorithm,
  LRU_MAX_CAPACITY,
  parseCacheEntries,
  runAlgorithm,
  type CacheEntry,
  type LruCacheFrom,
} from '../src/index.ts';
import { MAX_TEXT } from '../src/structures/lru-cache/notation.ts';
import {
  checkOperations,
  fuzz,
  replay,
  runError,
  runOk,
  stateOf,
} from './helpers.ts';
import {
  drawnLruCache,
  lruCacheProblems,
  RefLruCache,
} from './lru-cache-reference.ts';

function checkNoStaleMarks(trace: Trace, capacity: number): void {
  const sectionStarts = new Set(
    (trace.visualization.sections ?? []).map((sec) => sec.start),
  );
  for (let f = 0; f <= trace.length; f++) {
    const list = stateOf(trace, 'cache', 'linkedList', f);
    const live = new Set(list.data.map((n) => n.id));
    expect(list.doubly, `frame ${f} doubly`).toBe(true);
    expect(list.data.length <= capacity, `frame ${f} len <= cap`).toBe(true);
    expect(list.marks.settled, `frame ${f} settled`).toEqual([]);
    expect(list.marks.visited, `frame ${f} visited`).toEqual([]);
    for (const idx of list.marks.highlight)
      expect(
        idx >= 0 && idx < list.data.length,
        `frame ${f} cache highlight ${idx}`,
      ).toBe(true);
    for (const [name, id] of Object.entries(list.marks.pointers))
      expect(live.has(id), `frame ${f} dangling pointer ${name}`).toBe(true);

    // Every frame keeps a well-formed doubly linked list (ADR 0036).
    for (let i = 0; i < list.data.length; i++) {
      const node = list.data[i]!;
      expect(node.next, `frame ${f} node ${i} next`).toBe(
        i + 1 < list.data.length ? list.data[i + 1]!.id : null,
      );
      expect(node.prev, `frame ${f} node ${i} prev`).toBe(
        i > 0 ? list.data[i - 1]!.id : null,
      );
    }

    if (f > 0) {
      if (list.data.length === 0) {
        expect(
          list.marks.pointers['head'],
          `frame ${f} empty head`,
        ).toBeUndefined();
        expect(
          list.marks.pointers['tail'],
          `frame ${f} empty tail`,
        ).toBeUndefined();
      } else {
        expect(list.marks.pointers['head'], `frame ${f} head`).toBe(
          list.data[0]!.id,
        );
        expect(list.marks.pointers['tail'], `frame ${f} tail`).toBe(
          list.data.at(-1)!.id,
        );
      }
    }

    // No temporary pointer `x` persists at the end of a section (just before
    // the next section's first step) or on the final frame.
    if (f === trace.length || (f > 0 && sectionStarts.has(f))) {
      expect(
        list.marks.pointers['x'],
        `frame ${f} lingering x`,
      ).toBeUndefined();
    }

    const map = stateOf(trace, 'map', 'table', f);
    expect(map.data.length, `frame ${f} map rows`).toBe(capacity);
    expect(map.marks.settled, `frame ${f} map settled`).toEqual([]);
    expect(map.marks.depend, `frame ${f} map depend`).toBeNull();
    for (const [r, c] of map.marks.highlight) {
      expect(r >= 0 && r < capacity, `frame ${f} map row ${r}`).toBe(true);
      expect(c >= 0 && c < 2, `frame ${f} map col ${c}`).toBe(true);
    }

    // Cross-structure links form a 1:1 bijection between occupied map rows and
    // live cache nodes (ADR 0049, protocol 1.3).
    const activeLinks = trace.frame(f).links?.links ?? [];
    expect(activeLinks.length, `frame ${f} link count`).toBe(list.data.length);
    for (const lnk of activeLinks) {
      expect(lnk.from.structure).toBe('map');
      expect(lnk.to.structure).toBe('cache');
      if ('id' in lnk.to) expect(live.has(lnk.to.id)).toBe(true);
    }
  }
}

describe('lru-cache', () => {
  it('handles capacity = 1, empty cache, hits at head/middle/tail, misses, updates, and evictions', () => {
    // Empty initial cache (explicit [], empty string, and omitted entries)
    const emptyMiss = runOk('lru-cache.get', {
      from: { capacity: 2, entries: [] },
      key: 99,
    });
    expect(emptyMiss.results).toEqual([null]);
    expect(emptyMiss.after).toEqual({ capacity: 2, entries: [] });
    const tEmptyMiss = replay(emptyMiss.document);
    checkNoStaleMarks(tEmptyMiss, 2);
    expect(
      lruCacheProblems(
        stateOf(tEmptyMiss, 'cache', 'linkedList'),
        stateOf(tEmptyMiss, 'map', 'table'),
        [],
        2,
      ),
    ).toEqual([]);

    const omittedEntries = runOk('lru-cache.put', {
      from: { capacity: 2 },
      key: 5,
      value: 50,
    });
    expect(omittedEntries.after).toEqual({
      capacity: 2,
      entries: [{ key: 5, value: 50 }],
    });

    const emptyText = runOk('lru-cache.put', {
      from: { capacity: 2, entries: '' },
      key: 5,
      value: 50,
    });
    expect(emptyText).toEqual(omittedEntries);

    // capacity = 1: every new put evicts immediately; get hit and update work cleanly
    const cap1 = runOk('lru-cache', {
      from: { capacity: 1, entries: [] },
      ops: [
        { op: 'get', key: 1 },
        { op: 'put', key: 1, value: 10 },
        { op: 'get', key: 1 },
        { op: 'put', key: 1, value: 15 },
        { op: 'put', key: 2, value: 20 },
        { op: 'get', key: 1 },
        { op: 'get', key: 2 },
      ],
    });
    expect(cap1.results).toEqual([null, null, 10, null, null, null, 20]);
    expect(cap1.after).toEqual({
      capacity: 1,
      entries: [{ key: 2, value: 20 }],
    });
    const tCap1 = replay(cap1.document);
    checkNoStaleMarks(tCap1, 1);
    expect(
      lruCacheProblems(
        stateOf(tCap1, 'cache', 'linkedList'),
        stateOf(tCap1, 'map', 'table'),
        [{ key: 2, value: 20 }],
        1,
      ),
    ).toEqual([]);

    // Hit at head (no-op move), hit in middle, hit at tail
    const base: LruCacheFrom = {
      capacity: 3,
      entries: [
        { key: 3, value: 30 },
        { key: 2, value: 20 },
        { key: 1, value: 10 },
      ],
    };
    const hitHead = runOk('lru-cache.get', { from: base, key: 3 });
    expect(hitHead.results).toEqual([30]);
    expect(hitHead.after).toEqual(base);
    checkNoStaleMarks(replay(hitHead.document), 3);

    const hitMid = runOk('lru-cache.get', { from: base, key: 2 });
    expect(hitMid.results).toEqual([20]);
    expect(hitMid.after).toEqual({
      capacity: 3,
      entries: [
        { key: 2, value: 20 },
        { key: 3, value: 30 },
        { key: 1, value: 10 },
      ],
    });
    checkNoStaleMarks(replay(hitMid.document), 3);

    const hitTail = runOk('lru-cache.get', { from: base, key: 1 });
    expect(hitTail.results).toEqual([10]);
    expect(hitTail.after).toEqual({
      capacity: 3,
      entries: [
        { key: 1, value: 10 },
        { key: 3, value: 30 },
        { key: 2, value: 20 },
      ],
    });
    checkNoStaleMarks(replay(hitTail.document), 3);

    // Put updating existing key at head, middle, and tail when full (never evicts!)
    const updHead = runOk('lru-cache.put', { from: base, key: 3, value: 33 });
    expect(updHead.after).toEqual({
      capacity: 3,
      entries: [
        { key: 3, value: 33 },
        { key: 2, value: 20 },
        { key: 1, value: 10 },
      ],
    });
    checkNoStaleMarks(replay(updHead.document), 3);

    const updMid = runOk('lru-cache.put', { from: base, key: 2, value: 22 });
    expect(updMid.after).toEqual({
      capacity: 3,
      entries: [
        { key: 2, value: 22 },
        { key: 3, value: 30 },
        { key: 1, value: 10 },
      ],
    });
    checkNoStaleMarks(replay(updMid.document), 3);

    const updTail = runOk('lru-cache.put', { from: base, key: 1, value: 11 });
    expect(updTail.after).toEqual({
      capacity: 3,
      entries: [
        { key: 1, value: 11 },
        { key: 3, value: 30 },
        { key: 2, value: 20 },
      ],
    });
    checkNoStaleMarks(replay(updTail.document), 3);

    // Repeated hit-then-evict ordering proof
    const ordering = runOk('lru-cache', {
      from: { capacity: 3, entries: [] },
      ops: [
        { op: 'put', key: 1, value: 100 },
        { op: 'put', key: 2, value: 200 },
        { op: 'put', key: 3, value: 300 },
        { op: 'get', key: 1 }, // order: 1, 3, 2
        { op: 'put', key: 4, value: 400 }, // evicts 2 -> 4, 1, 3
        { op: 'get', key: 3 }, // order: 3, 4, 1
        { op: 'put', key: 5, value: 500 }, // evicts 1 -> 5, 3, 4
        { op: 'get', key: 1 }, // miss
      ],
    });
    expect(ordering.results).toEqual([
      null,
      null,
      null,
      100,
      null,
      300,
      null,
      null,
    ]);
    expect(ordering.after).toEqual({
      capacity: 3,
      entries: [
        { key: 5, value: 500 },
        { key: 3, value: 300 },
        { key: 4, value: 400 },
      ],
    });
    const tOrd = replay(ordering.document);
    checkNoStaleMarks(tOrd, 3);
    expect(
      lruCacheProblems(
        stateOf(tOrd, 'cache', 'linkedList'),
        stateOf(tOrd, 'map', 'table'),
        [
          { key: 5, value: 500 },
          { key: 3, value: 300 },
          { key: 4, value: 400 },
        ],
        3,
      ),
    ).toEqual([]);

    // Text notation for entries and ops agrees with structured JSON
    const textRun = runOk('lru-cache', {
      from: { capacity: 3, entries: '[2:20, 1:10]' },
      ops: 'put 3 30, get 1, put 4 40, get 2, put 3 35',
    });
    const jsonRun = runOk('lru-cache', {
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
    });
    expect(textRun).toEqual(jsonRun);

    // Negative keys/values and -0 normalization
    const negRun = runOk('lru-cache', {
      from: { capacity: 2, entries: '-1:-10, 0:0' },
      ops: [
        { op: 'get', key: -0 },
        { op: 'put', key: -2, value: -20 },
      ],
    });
    expect(negRun.results).toEqual([0, null]);
    expect(negRun.after).toEqual({
      capacity: 2,
      entries: [
        { key: -2, value: -20 },
        { key: 0, value: 0 },
      ],
    });
  });

  it('satisfies ADR 0018 frame-0, final-frame, and chained-vs-composed invariants', () => {
    const initial: LruCacheFrom = {
      capacity: 3,
      entries: [
        { key: 2, value: 20 },
        { key: 1, value: 10 },
      ],
    };
    const ops = [
      { op: 'put', key: 3, value: 30 },
      { op: 'get', key: 1 },
      { op: 'put', key: 4, value: 40 },
      { op: 'get', key: 2 },
      { op: 'put', key: 3, value: 35 },
    ];
    const startView = ['2:20', '1:10'];
    checkOperations(
      'lru-cache',
      initial,
      ops,
      (tr, f) => drawnLruCache(stateOf(tr, 'cache', 'linkedList', f)),
      startView,
    );

    const whole = runOk('lru-cache', { from: initial, ops });
    expect(whole.results).toEqual([null, 10, null, null, null]);
    expect(whole.after).toEqual({
      capacity: 3,
      entries: [
        { key: 3, value: 35 },
        { key: 4, value: 40 },
        { key: 1, value: 10 },
      ],
    });
    const trace = replay(whole.document);
    checkNoStaleMarks(trace, 3);
    expect(
      lruCacheProblems(
        stateOf(trace, 'cache', 'linkedList'),
        stateOf(trace, 'map', 'table'),
        [
          { key: 3, value: 35 },
          { key: 4, value: 40 },
          { key: 1, value: 10 },
        ],
        3,
      ),
    ).toEqual([]);
  });

  it('enforces capacity, uniqueness, safe-integer, MAX_TEXT, and O(1) Proxy array guards cleanly', () => {
    // LRU_MAX_CAPACITY (32) succeeds
    const maxEntries: CacheEntry[] = Array.from(
      { length: LRU_MAX_CAPACITY },
      (_, i) => ({ key: i + 1, value: (i + 1) * 10 }),
    );
    const okMax = runOk('lru-cache.put', {
      from: { capacity: LRU_MAX_CAPACITY, entries: maxEntries },
      key: 99,
      value: 990,
    });
    expect((okMax.after as LruCacheFrom).entries.length).toBe(LRU_MAX_CAPACITY);
    expect((okMax.after as LruCacheFrom).entries[0]).toEqual({
      key: 99,
      value: 990,
    });

    // Invalid capacity bounds
    expect(
      runError('lru-cache.get', {
        from: { capacity: 0, entries: [] },
        key: 1,
      }).code,
    ).toBe('INVALID_SHAPE');
    expect(
      runError('lru-cache.get', {
        from: { capacity: -3, entries: [] },
        key: 1,
      }).code,
    ).toBe('INVALID_SHAPE');
    expect(
      runError('lru-cache.get', {
        from: { capacity: LRU_MAX_CAPACITY + 1, entries: [] },
        key: 1,
      }).code,
    ).toBe('INVALID_SHAPE');
    expect(
      runError('lru-cache.get', {
        from: { capacity: 2.5, entries: [] },
        key: 1,
      }).code,
    ).toBe('INVALID_SHAPE');
    expect(
      runError('lru-cache.get', {
        from: { capacity: Number.NaN, entries: [] },
        key: 1,
      }).code,
    ).toBe('INVALID_SHAPE');
    expect(
      runError('lru-cache.get', {
        from: { capacity: Number.POSITIVE_INFINITY, entries: [] },
        key: 1,
      }).code,
    ).toBe('INVALID_SHAPE');

    // entries.length > capacity rejected cleanly (JSON and text)
    expect(
      runError('lru-cache.get', {
        from: {
          capacity: 2,
          entries: [
            { key: 1, value: 10 },
            { key: 2, value: 20 },
            { key: 3, value: 30 },
          ],
        },
        key: 1,
      }).message,
    ).toMatch(/exceed cache capacity/);
    expect(
      runError('lru-cache.get', {
        from: { capacity: 2, entries: '1:10, 2:20, 3:30' },
        key: 1,
      }).message,
    ).toMatch(/exceed cache capacity/);

    // Duplicate initial keys rejected cleanly (JSON and text)
    expect(
      runError('lru-cache.get', {
        from: {
          capacity: 3,
          entries: [
            { key: 1, value: 10 },
            { key: 2, value: 20 },
            { key: 1, value: 30 },
          ],
        },
        key: 1,
      }).message,
    ).toMatch(/Duplicate key 1/);
    expect(
      runError('lru-cache.get', {
        from: { capacity: 3, entries: '1:10, 2:20, 1:30' },
        key: 1,
      }).message,
    ).toMatch(/Duplicate key 1/);

    // Floats, unsafe integers, NaN, Infinity rejected on keys and values
    const unsafe = Number.MAX_SAFE_INTEGER + 1;
    for (const bad of [
      0.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      unsafe,
      Number.MAX_VALUE,
    ]) {
      expect(
        runError('lru-cache.get', {
          from: { capacity: 2, entries: [] },
          key: bad,
        }).code,
      ).toBe('INVALID_SHAPE');
      expect(
        runError('lru-cache.put', {
          from: { capacity: 2, entries: [] },
          key: 1,
          value: bad,
        }).code,
      ).toBe('INVALID_SHAPE');
      expect(
        runError('lru-cache.get', {
          from: { capacity: 2, entries: [{ key: bad, value: 1 }] },
          key: 1,
        }).code,
      ).toBe('INVALID_SHAPE');
    }

    // Text notation rejects floats, unsafe ints, and malformed pairs
    expect(() => parseCacheEntries('1.5:10')).toThrow(/integer/i);
    expect(() => parseCacheEntries('1:2.5')).toThrow(/integer/i);
    expect(() => parseCacheEntries('9007199254740992:1')).toThrow(
      /safe integer/i,
    );
    expect(() => parseCacheEntries('1')).toThrow(/key:value/i);
    expect(() => parseCacheEntries('1:')).toThrow(/key:value/i);
    expect(() => parseCacheEntries(':10')).toThrow(/key:value/i);
    expect(() => parseCacheEntries('1:2:3')).toThrow(/single ":"/i);
    expect(
      runError('lru-cache', {
        from: { capacity: 2, entries: [] },
        ops: 'put 1 0.5',
      }).code,
    ).toBe('INVALID_NOTATION');

    // Proxy zero-out-of-bounds-read test on oversized `entries` arrays
    const makeProxy = (arr: unknown[]) => {
      let reads = 0;
      const proxy = new Proxy(arr, {
        get(target, prop, receiver) {
          if (typeof prop === 'string' && /^\d+$/.test(prop)) reads++;
          return Reflect.get(target, prop, receiver);
        },
      });
      return { proxy, reads: () => reads };
    };

    const pGet = makeProxy(Array(5000).fill({ key: 1, value: 1 }));
    expect(
      runError('lru-cache.get', {
        from: { capacity: 3, entries: pGet.proxy },
        key: 1,
      }).message,
    ).toMatch(/at most 32/);
    expect(pGet.reads()).toBe(0);

    const pPut = makeProxy(Array(5000).fill({ key: 1, value: 1 }));
    expect(
      runError('lru-cache.put', {
        from: { capacity: 3, entries: pPut.proxy },
        key: 1,
        value: 2,
      }).message,
    ).toMatch(/at most 32/);
    expect(pPut.reads()).toBe(0);

    const pSeq = makeProxy(Array(5000).fill({ key: 1, value: 1 }));
    expect(
      runError('lru-cache', {
        from: { capacity: 3, entries: pSeq.proxy },
        ops: [{ op: 'get', key: 1 }],
      }).message,
    ).toMatch(/at most 32/);
    expect(pSeq.reads()).toBe(0);

    // Text notation entry-count cap stops before trailing bad token
    const overEntriesText = `${Array.from({ length: 33 }, (_, i) => `${i}:${i}`).join(' ')} badtoken`;
    expect(() => parseCacheEntries(overEntriesText)).toThrow(/at most 32/);
    expect(
      runError('lru-cache.get', {
        from: { capacity: 32, entries: overEntriesText },
        key: 1,
      }).message,
    ).toMatch(/at most 32/);

    // Text notation raw length MAX_TEXT = 4096 reports truthful character-limit error
    const padded = `${' '.repeat(MAX_TEXT - 3)}1:10`;
    expect(padded.length).toBe(MAX_TEXT + 1);
    const paddedErr = runError('lru-cache.get', {
      from: { capacity: 2, entries: padded },
      key: 1,
    }).message;
    expect(paddedErr).toMatch(/at most 4096 characters/);
    expect(paddedErr).not.toMatch(/32 entries/);
  });

  it('exports full Draft 2020-12 JSON Schema with structured items, safe-integer bounds, maxLength, and zero dangling refs', () => {
    const resolveRef = (
      root: Record<string, unknown>,
      ref: string,
    ): Record<string, unknown> => {
      expect(ref.startsWith('#/')).toBe(true);
      let cur: unknown = root;
      for (const seg of ref.slice(2).split('/')) {
        expect(cur && typeof cur === 'object' && seg in cur, ref).toBe(true);
        cur = (cur as Record<string, unknown>)[seg];
      }
      return cur as Record<string, unknown>;
    };
    const assertAllRefsResolve = (root: Record<string, unknown>) => {
      const seen = new Set<unknown>();
      const walk = (node: unknown) => {
        if (!node || typeof node !== 'object' || seen.has(node)) return;
        seen.add(node);
        if (Array.isArray(node)) {
          for (const item of node) walk(item);
          return;
        }
        const rec = node as Record<string, unknown>;
        if (typeof rec['$ref'] === 'string') resolveRef(root, rec['$ref']);
        for (const v of Object.values(rec)) walk(v);
      };
      walk(root);
    };

    for (const id of ['lru-cache.get', 'lru-cache.put', 'lru-cache']) {
      const alg = findAlgorithm(id)!;
      for (const opts of [
        { target: 'draft-2020-12' as const, io: 'input' as const },
        { io: 'input' as const },
      ]) {
        const schema = z.toJSONSchema(alg.input, opts) as Record<
          string,
          unknown
        >;
        assertAllRefsResolve(schema);
        const props = schema['properties'] as Record<
          string,
          Record<string, unknown>
        >;
        const fromProps = props['from']!['properties'] as Record<
          string,
          Record<string, unknown>
        >;
        expect(fromProps['capacity']).toMatchObject({
          type: 'integer',
          minimum: 1,
          maximum: LRU_MAX_CAPACITY,
        });
        const entriesBranches = fromProps['entries']!['anyOf'] as Record<
          string,
          unknown
        >[];
        const str = entriesBranches.find((b) => b['type'] === 'string')!;
        expect(str).toBeDefined();
        expect(str['maxLength']).toBe(MAX_TEXT);
        const arr = entriesBranches.find((b) => b['type'] === 'array')!;
        expect(arr).toBeDefined();
        expect(arr['maxItems']).toBe(LRU_MAX_CAPACITY);
        const itemSchema = arr['items'] as Record<string, unknown>;
        expect(itemSchema['type']).toBe('object');
        const itemProps = itemSchema['properties'] as Record<
          string,
          Record<string, unknown>
        >;
        expect(itemProps['key']).toMatchObject({
          type: 'integer',
          minimum: Number.MIN_SAFE_INTEGER,
          maximum: Number.MAX_SAFE_INTEGER,
        });
        expect(itemProps['value']).toMatchObject({
          type: 'integer',
          minimum: Number.MIN_SAFE_INTEGER,
          maximum: Number.MAX_SAFE_INTEGER,
        });

        if (id === 'lru-cache.get') {
          expect(props['key']).toMatchObject({
            type: 'integer',
            minimum: Number.MIN_SAFE_INTEGER,
            maximum: Number.MAX_SAFE_INTEGER,
          });
        }
        if (id === 'lru-cache.put') {
          expect(props['key']).toMatchObject({
            type: 'integer',
            minimum: Number.MIN_SAFE_INTEGER,
            maximum: Number.MAX_SAFE_INTEGER,
          });
          expect(props['value']).toMatchObject({
            type: 'integer',
            minimum: Number.MIN_SAFE_INTEGER,
            maximum: Number.MAX_SAFE_INTEGER,
          });
        }
      }
    }
  });

  it('executes exact emitted Python listings in python3 -I and -I -O for standalone get, standalone put, and chained lru-cache', () => {
    const getRun = runAlgorithm('lru-cache.get', {
      from: {
        capacity: 3,
        entries: [
          { key: 3, value: 30 },
          { key: 2, value: 20 },
          { key: 1, value: 10 },
        ],
      },
      key: 1,
    });
    expect(getRun.ok).toBe(true);
    if (!getRun.ok) return;
    const getPy = getRun.value.document.sources!.find(
      (s) => s.language === 'python',
    )!.code;

    const putRun = runAlgorithm('lru-cache.put', {
      from: {
        capacity: 3,
        entries: [
          { key: 3, value: 30 },
          { key: 2, value: 20 },
          { key: 1, value: 10 },
        ],
      },
      key: 4,
      value: 40,
    });
    expect(putRun.ok).toBe(true);
    if (!putRun.ok) return;
    const putPy = putRun.value.document.sources!.find(
      (s) => s.language === 'python',
    )!.code;

    const seqInput = {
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
    };
    const seqRun = runAlgorithm('lru-cache', seqInput);
    expect(seqRun.ok).toBe(true);
    if (!seqRun.ok) return;
    const seqPy = seqRun.value.document.sources!.find(
      (s) => s.language === 'python',
    )!.code;

    const runPy = (flags: readonly string[], script: string): string | null => {
      const py = spawnSync('python3', [...flags, '-c', script], {
        encoding: 'utf8',
      });
      if (py.error !== undefined) {
        const code = (py.error as NodeJS.ErrnoException).code;
        if (code === 'ENOENT' && !process.env['CI']) return null;
        throw py.error;
      }
      expect(py.status, `python3 ${flags.join(' ')}: ${py.stderr}`).toBe(0);
      return py.stdout;
    };

    const cacheHelper = [
      'import ast, json',
      'class Cache:',
      '    def __init__(self, capacity):',
      '        self.capacity = capacity',
      '        self.map = {}',
      '        self.head = None',
      '        self.tail = None',
      'def dump_entries(c):',
      '    out = []',
      '    cur, prev = c.head, None',
      '    while cur is not None:',
      '        if cur.prev is not prev:',
      '            raise RuntimeError("broken prev link")',
      '        out.append({"key": cur.key, "value": cur.val})',
      '        prev, cur = cur, cur.next',
      '    if prev is not c.tail:',
      '        raise RuntimeError("broken tail pointer")',
      '    if len(out) != len(c.map):',
      '        raise RuntimeError("map size mismatch")',
      '    return out',
    ].join('\n');

    // 1. Standalone lru-cache.get (no extra helpers assumed except node/cache objects)
    const getScript = [
      cacheHelper,
      getPy,
      'class N:',
      '    def __init__(self, k, v):',
      '        self.key, self.val, self.prev, self.next = k, v, None, None',
      'c = Cache(3)',
      'n3, n2, n1 = N(3, 30), N(2, 20), N(1, 10)',
      'n3.next, n2.prev, n2.next, n1.prev = n2, n3, n1, n2',
      'c.head, c.tail = n3, n1',
      'c.map = {3: n3, 2: n2, 1: n1}',
      'r_hit = lru_get(c, 1)',
      'r_miss = lru_get(c, 99)',
      'bad = Cache(0)',
      'try:',
      '    lru_get(bad, 1)',
      '    raise RuntimeError("expected ValueError for capacity < 1")',
      'except ValueError:',
      '    pass',
      'print(json.dumps([r_hit, r_miss, dump_entries(c)]))',
    ].join('\n');

    // 2. Standalone lru-cache.put (uses its own Node definition)
    const putScript = [
      cacheHelper,
      putPy,
      'c = Cache(3)',
      'for k, v in [(1, 10), (2, 20), (3, 30)]:',
      '    lru_put(c, k, v)',
      'lru_put(c, 4, 40)',
      'c1 = Cache(1)',
      'lru_put(c1, 7, 70)',
      'lru_put(c1, 8, 80)',
      'bad = Cache(0)',
      'try:',
      '    lru_put(bad, 1, 10)',
      '    raise RuntimeError("expected ValueError for capacity < 1")',
      'except ValueError:',
      '    pass',
      'print(json.dumps([dump_entries(c), dump_entries(c1)]))',
    ].join('\n');

    // 3. Chained lru-cache (assert zero duplicate top-level defs + full parity)
    const seqScript = [
      cacheHelper,
      `tree = ast.parse(${JSON.stringify(seqPy)})`,
      'top_names = [n.name for n in tree.body if isinstance(n, (ast.FunctionDef, ast.ClassDef))]',
      'if len(top_names) != len(set(top_names)):',
      '    raise RuntimeError(f"duplicate top-level defs: {top_names}")',
      seqPy,
      'c = Cache(3)',
      'lru_put(c, 1, 10)',
      'lru_put(c, 2, 20)',
      'r0 = lru_put(c, 3, 30)',
      'r1 = lru_get(c, 1)',
      'r2 = lru_put(c, 4, 40)',
      'r3 = lru_get(c, 2)',
      'r4 = lru_put(c, 3, 35)',
      'print(json.dumps([[r0, r1, r2, r3, r4], dump_entries(c)]))',
    ].join('\n');

    for (const flags of [['-I'], ['-I', '-O']] as const) {
      const outGet = runPy(flags, getScript);
      if (outGet === null) return;
      const [hitVal, missVal, getEntries] = JSON.parse(outGet) as [
        number,
        null,
        CacheEntry[],
      ];
      expect(hitVal).toBe(10);
      expect(missVal).toBeNull();
      expect(getEntries).toEqual((getRun.value.after as LruCacheFrom).entries);

      const outPut = runPy(flags, putScript)!;
      const [putEntries, cap1Entries] = JSON.parse(outPut) as [
        CacheEntry[],
        CacheEntry[],
      ];
      expect(putEntries).toEqual((putRun.value.after as LruCacheFrom).entries);
      expect(cap1Entries).toEqual([{ key: 8, value: 80 }]);

      const outSeq = runPy(flags, seqScript)!;
      const [seqResults, seqEntries] = JSON.parse(outSeq) as [
        (number | null)[],
        CacheEntry[],
      ];
      expect(seqResults).toEqual(seqRun.value.results);
      expect(seqEntries).toEqual((seqRun.value.after as LruCacheFrom).entries);
    }
  });

  it('agrees with the independent reference on random capacities and operation sequences', () => {
    const keyArb = fc.integer({ min: -8, max: 12 });
    const valArb = fc.integer({ min: -50, max: 50 });
    const caseArb = fc.integer({ min: 1, max: 10 }).chain((capacity) =>
      fc.record({
        capacity: fc.constant(capacity),
        entries: fc
          .uniqueArray(keyArb, { minLength: 0, maxLength: capacity })
          .chain((keys) =>
            fc
              .array(valArb, {
                minLength: keys.length,
                maxLength: keys.length,
              })
              .map((vals) => keys.map((key, i) => ({ key, value: vals[i]! }))),
          ),
        ops: fc.array(
          fc.oneof(
            fc.record({ op: fc.constant('get' as const), key: keyArb }),
            fc.record({
              op: fc.constant('put' as const),
              key: keyArb,
              value: valArb,
            }),
          ),
          { minLength: 1, maxLength: 8 },
        ),
      }),
    );

    fc.assert(
      fc.property(caseArb, ({ capacity, entries, ops }) => {
        const ref = new RefLruCache(capacity, entries);
        const expected: (number | null)[] = [];
        for (const c of ops) {
          if (c.op === 'get') {
            expected.push(ref.get(c.key));
          } else {
            ref.put(c.key, c.value);
            expected.push(null);
          }
        }
        const from: LruCacheFrom = { capacity, entries };
        const { document, results, after } = runOk('lru-cache', { from, ops });
        expect(results).toEqual(expected);
        expect(after).toEqual({ capacity, entries: ref.entries() });
        const trace = replay(document);
        checkNoStaleMarks(trace, capacity);
        expect(
          lruCacheProblems(
            stateOf(trace, 'cache', 'linkedList'),
            stateOf(trace, 'map', 'table'),
            ref.entries(),
            capacity,
          ),
        ).toEqual([]);
        const startView = entries.map((e) => `${e.key}:${e.value}`);
        checkOperations(
          'lru-cache',
          from,
          ops,
          (tr, f) => drawnLruCache(stateOf(tr, 'cache', 'linkedList', f)),
          startView,
        );
      }),
      fuzz,
    );
  });
});
