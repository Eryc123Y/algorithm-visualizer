/**
 * Unit tests for the `skip-list` structure module (ADR 0047):
 * deterministic heights, reference equivalence, input validation (safe
 * integers, -0, O(1) Proxy array guard, text length cap, JSON Schema),
 * Chinese narration coverage, and execution of emitted Python listings
 * under `python3 -I` and `python3 -I -O`.
 */
import { execFileSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  findAlgorithm,
  MAX_SIZE,
  runAlgorithm,
  SKIP_LIST_MAX_TEXT,
  skipListDefaultHeight,
  type SkipListFrom,
} from '../src/index.ts';
import { replay, runOk, stateOf } from './helpers.ts';
import { RefSkipList, skipListStateProblems } from './skip-list-reference.ts';

const PYTHON_HARNESS = `
class SkipNode:
    def __init__(self, key, height):
        self.key = key
        self.forward = [None] * height

class SkipList:
    def __init__(self, max_level, towers=()):
        self.max_level = max_level
        self.head = SkipNode(None, max_level)
        self.level = 0
        for k, h in towers:
            self._seed(k, h)

    def _seed(self, k, h):
        update = [self.head] * self.max_level
        x = self.head
        for i in range(self.level, -1, -1):
            while x.forward[i] is not None and x.forward[i].key < k:
                x = x.forward[i]
            update[i] = x
        node = SkipNode(k, h)
        for i in range(h):
            node.forward[i] = update[i].forward[i]
            update[i].forward[i] = node
        if h - 1 > self.level:
            self.level = h - 1

    def towers(self):
        out = []
        cur = self.head.forward[0]
        while cur is not None:
            out.append([cur.key, len(cur.forward)])
            cur = cur.forward[0]
        return out
`;

function runPython(code: string, flags: string[]): string | null {
  try {
    return execFileSync('python3', [...flags, '-c', code], {
      encoding: 'utf8',
    });
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err.code === 'ENOENT' && !process.env['CI']) return null;
    throw error;
  }
}

describe('skip-list module (ADR 0047)', () => {
  it('pins defaultHeight for representative keys and normalizes -0 to 0', () => {
    expect(skipListDefaultHeight(0, 8)).toBe(1);
    expect(skipListDefaultHeight(-0, 8)).toBe(1);
    expect(skipListDefaultHeight(1, 8)).toBe(1);
    expect(skipListDefaultHeight(3, 8)).toBe(2);
    expect(skipListDefaultHeight(4, 8)).toBe(4);
    expect(skipListDefaultHeight(5, 8)).toBe(3);
    expect(skipListDefaultHeight(25, 8)).toBe(2);
    // Respects maxLevel cap.
    expect(skipListDefaultHeight(4, 2)).toBe(2);
  });

  it('produces protocol 1.2 documents matching RefSkipList across search, insert, delete and sequences', () => {
    const startTowers: [number, number][] = [
      [10, 1],
      [20, 3],
      [30, 1],
      [40, 2],
    ];
    const from: SkipListFrom = { maxLevel: 3, towers: startTowers };
    const ops = [
      { op: 'insert' as const, key: 25, height: 2 },
      { op: 'insert' as const, key: 25, height: 1 }, // present
      { op: 'search' as const, key: 25 },
      { op: 'search' as const, key: 35 },
      { op: 'delete' as const, key: 20 },
      { op: 'delete' as const, key: 99 }, // missing
      { op: 'search' as const, key: 20 },
    ];

    const run = runOk('skip-list', { from, ops });
    expect(run.document.version).toBe('1.2');

    const ref = new RefSkipList(3, startTowers);
    const expectedResults = ops.map((o) => {
      if (o.op === 'search') return ref.search(o.key);
      if (o.op === 'insert') {
        ref.insert(o.key, o.height);
        return null;
      }
      ref.delete(o.key);
      return null;
    });

    expect(run.results).toEqual(expectedResults);
    expect(run.after).toEqual({ maxLevel: 3, towers: ref.towers() });

    const trace = replay(run.document);
    const finalState = stateOf(trace, 'S', 'skipList');
    expect(skipListStateProblems(finalState, ref.towers())).toEqual([]);
    // Every step name across search, insert and delete is reached.
    const anchors = new Set(
      run.document.steps.map((s) => s.meta?.at).filter(Boolean),
    );
    expect(anchors).toEqual(
      new Set([
        'insert-forward',
        'insert-down',
        'insert-link',
        'insert-present',
        'search-forward',
        'search-down',
        'search-found',
        'search-missing',
        'delete-forward',
        'delete-down',
        'delete-unlink',
        'delete-missing',
      ]),
    );
  });

  it('clears settled marks when deleting a previously found node and clears x between operations', () => {
    const run = runOk('skip-list', {
      from: {
        maxLevel: 3,
        towers: [
          [10, 1],
          [20, 2],
        ],
      },
      ops: [
        { op: 'search', key: 20 },
        { op: 'delete', key: 20 },
      ],
    });
    const trace = replay(run.document);
    const finalState = stateOf(trace, 'S', 'skipList');
    expect(finalState.marks.settled).toEqual([]);
    // The deleted node n1 is never referenced by any mark.
    expect(Object.values(finalState.marks.pointers)).not.toContain('n1');
  });

  it('accepts all from notations including empty {} and { maxLevel }', () => {
    const empty1 = runOk('skip-list.search', { from: {}, key: 10 });
    expect(empty1.results).toEqual([false]);
    expect(empty1.after).toEqual({ maxLevel: 4, towers: [] });

    const empty2 = runOk('skip-list.insert', {
      from: { maxLevel: 3 },
      key: 10,
      height: 2,
    });
    expect(empty2.after).toEqual({ maxLevel: 3, towers: [[10, 2]] });

    const fromKeysText = runOk('skip-list.search', {
      from: '30 10 50',
      key: 30,
    });
    expect(fromKeysText.results).toEqual([true]);

    const fromTowersText = runOk('skip-list.search', {
      from: '30:2 10:1',
      key: 10,
    });
    expect(fromTowersText.results).toEqual([true]);
    expect(fromTowersText.after).toEqual({
      maxLevel: 4,
      towers: [
        [10, 1],
        [30, 2],
      ],
    });

    // -0 normalized to 0.
    const negZero = runOk('skip-list.insert', {
      from: [-0, 5],
      key: 1,
      height: 1,
    });
    const after = negZero.after as { towers: [number, number][] };
    expect(Object.is(after.towers[0]![0], 0)).toBe(true);
  });

  it('rejects bad inputs: both keys & towers, duplicates, bad heights, full list, oversized text and 0-read Proxy arrays', () => {
    // Both keys and towers.
    expect(
      runAlgorithm('skip-list.search', {
        from: { keys: [1], towers: [[1, 1]] },
        key: 1,
      }).ok,
    ).toBe(false);

    // Duplicate key.
    const dup = runAlgorithm('skip-list.search', {
      from: [10, 10],
      key: 10,
    });
    expect(dup.ok).toBe(false);
    if (!dup.ok)
      expect(dup.error[0]!.message).toContain('The key 10 is given twice');

    // Out-of-range height checked even when key is already present.
    const badHeight = runAlgorithm('skip-list.insert', {
      from: { maxLevel: 3, towers: [[10, 1]] },
      key: 10,
      height: 4,
    });
    expect(badHeight.ok).toBe(false);
    if (!badHeight.ok) expect(badHeight.error[0]!.message).toContain('10');

    // Full 32-key list refuses a new key, but accepts an already-present key.
    const fullKeys = Array.from({ length: MAX_SIZE }, (_, i) => i + 1);
    const fullNew = runAlgorithm('skip-list.insert', {
      from: fullKeys,
      key: 999,
      height: 1,
    });
    expect(fullNew.ok).toBe(false);
    if (!fullNew.ok) {
      expect(fullNew.error[0]!.message).toContain(
        `The skip list is full: it holds at most ${MAX_SIZE} keys`,
      );
    }
    const fullPresent = runOk('skip-list.insert', {
      from: fullKeys,
      key: 1,
      height: 1,
    });
    expect((fullPresent.after as { towers: unknown[] }).towers).toHaveLength(
      MAX_SIZE,
    );

    // Unsafe integer.
    expect(
      runAlgorithm('skip-list.search', {
        from: [Number.MAX_SAFE_INTEGER + 1],
        key: 1,
      }).ok,
    ).toBe(false);

    // Text over MAX_TEXT (4096).
    const longText = '1 '.repeat(SKIP_LIST_MAX_TEXT);
    expect(
      runAlgorithm('skip-list.search', { from: longText, key: 1 }).ok,
    ).toBe(false);

    // Oversized array refused in O(1) with ZERO element reads (Proxy check).
    let reads = 0;
    const huge = new Proxy(new Array(MAX_SIZE + 1), {
      get(target, prop, receiver) {
        if (typeof prop === 'string' && /^\d+$/.test(prop)) reads++;
        return Reflect.get(target, prop, receiver);
      },
    });
    const hugeRes = runAlgorithm('skip-list.search', { from: huge, key: 1 });
    expect(hugeRes.ok).toBe(false);
    expect(reads).toBe(0);
  });

  it('publishes valid Draft 2020-12 JSON Schema with maxLength 4096, maxItems 32 and no dangling $ref', () => {
    for (const id of [
      'skip-list',
      'skip-list.search',
      'skip-list.insert',
      'skip-list.delete',
    ]) {
      const mod = findAlgorithm(id);
      expect(mod).toBeDefined();
      const schema = z.toJSONSchema(mod!.input, {
        io: 'input',
        target: 'draft-2020-12',
      });
      const json = JSON.stringify(schema);
      expect(json).toContain(`"maxLength":${SKIP_LIST_MAX_TEXT}`);
      expect(json).toContain(`"maxItems":${MAX_SIZE}`);
      expect(json).not.toContain('"$ref"');
    }
  });

  it('emits Chinese narrations with no English words', () => {
    const run = runOk(
      'skip-list',
      {
        from: {
          maxLevel: 3,
          towers: [
            [10, 1],
            [20, 3],
            [30, 1],
            [40, 2],
          ],
        },
        ops: [
          { op: 'insert', key: 25, height: 2 },
          { op: 'insert', key: 25, height: 2 },
          { op: 'search', key: 25 },
          { op: 'search', key: 99 },
          { op: 'delete', key: 20 },
          { op: 'delete', key: 99 },
        ],
      },
      'zh',
    );
    for (const step of run.document.steps) {
      const narration = step.meta?.narration ?? '';
      expect(narration).not.toMatch(/[A-Za-z]/);
    }
  });

  it('executes exact emitted Python listings under python3 -I and python3 -I -O', () => {
    const startTowers: [number, number][] = [
      [10, 1],
      [20, 3],
      [30, 1],
      [40, 2],
    ];
    const from: SkipListFrom = { maxLevel: 3, towers: startTowers };

    // 1. Standalone search, insert, delete.
    const searchDoc = runOk('skip-list.search', { from, key: 40 }).document;
    const insertDoc = runOk('skip-list.insert', {
      from,
      key: 25,
      height: 2,
    }).document;
    const deleteDoc = runOk('skip-list.delete', { from, key: 20 }).document;
    const seqRun = runOk('skip-list', {
      from,
      ops: [
        { op: 'insert', key: 25, height: 2 },
        { op: 'search', key: 25 },
        { op: 'delete', key: 20 },
        { op: 'search', key: 20 },
      ],
    });

    const pythonOf = (doc: {
      readonly sources?:
        | readonly { readonly language: string; readonly code: string }[]
        | undefined;
    }) => {
      const src = doc.sources?.find((s) => s.language === 'python');
      if (src === undefined) throw new Error('missing python source');
      return src.code;
    };

    const standaloneScripts = [
      `${PYTHON_HARNESS}\n${pythonOf(searchDoc)}\nL = SkipList(3, ${JSON.stringify(startTowers)})\nassert skip_list_search(L, 40) is True\nassert skip_list_search(L, 35) is False\nprint("ok")`,
      `${PYTHON_HARNESS}\n${pythonOf(insertDoc)}\nL = SkipList(3, ${JSON.stringify(startTowers)})\nskip_list_insert(L, 25, 2)\nassert L.towers() == [[10, 1], [20, 3], [25, 2], [30, 1], [40, 2]]\nskip_list_insert(L, 25, 1)\nassert L.towers() == [[10, 1], [20, 3], [25, 2], [30, 1], [40, 2]]\nprint("ok")`,
      `${PYTHON_HARNESS}\n${pythonOf(deleteDoc)}\nL = SkipList(3, ${JSON.stringify(startTowers)})\nskip_list_delete(L, 20)\nassert L.towers() == [[10, 1], [30, 1], [40, 2]]\nskip_list_delete(L, 99)\nassert L.towers() == [[10, 1], [30, 1], [40, 2]]\nprint("ok")`,
      `${PYTHON_HARNESS}\n${pythonOf(seqRun.document)}\nL = SkipList(3, ${JSON.stringify(startTowers)})\nskip_list_insert(L, 25, 2)\nassert skip_list_search(L, 25) is True\nskip_list_delete(L, 20)\nassert skip_list_search(L, 20) is False\nassert L.towers() == ${JSON.stringify((seqRun.after as { towers: unknown }).towers)}\nprint("ok")`,
    ];

    for (const flags of [['-I'], ['-I', '-O']]) {
      for (const script of standaloneScripts) {
        const out = runPython(script, flags);
        if (out === null) return;
        expect(out.trim()).toBe('ok');
      }
    }
  });
});
