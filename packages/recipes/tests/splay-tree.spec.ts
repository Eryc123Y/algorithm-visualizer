/**
 * Tests for the `splay-tree` structure module against an independent
 * Sleator-Tarjan bottom-up reference implementation (ADR 0018 invariants,
 * zig/zig-zig/zig-zag rotations, split-and-join deletion, chaining, edge
 * cases, and random sequences).
 */
import { spawnSync } from 'node:child_process';

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { TreeState } from '@algomotion/core';
import type { VisualizationInput } from '@algomotion/spec';

import { SPLAY_DELETE } from '../src/structures/splay-tree/listings.ts';
import { fuzz, replay, runError, runOk, stateOf } from './helpers.ts';
import {
  drawnSplayShape,
  RefSplayTree,
  splayProblems,
} from './splay-tree-reference.ts';

type SplayCall =
  | { readonly op: 'search'; readonly key: number }
  | { readonly op: 'insert'; readonly key: number }
  | { readonly op: 'delete'; readonly key: number };

const treeAt = (doc: VisualizationInput, frame?: number): TreeState =>
  stateOf(replay(doc), 'splay', 'tree', frame);

const names = (doc: VisualizationInput) =>
  doc.steps.map((s) => s.meta?.id ?? '');

function reference(from: readonly number[], ops: readonly SplayCall[] = []) {
  const t = new RefSplayTree();
  for (const key of from) t.insert(key);
  const results = ops.map((c) => {
    if (c.op === 'search') return t.search(c.key);
    if (c.op === 'insert') {
      t.insert(c.key);
      return null;
    }
    return t.delete(c.key);
  });
  return { ref: t, results };
}

const SPINE = [10, 20, 30, 40, 50];

describe('splay-tree', () => {
  it('starts from frame 0 matching start(from) without animating the build', () => {
    const { document } = runOk('splay-tree.search', { from: SPINE, key: 10 });
    expect(drawnSplayShape(treeAt(document, 0))).toEqual(
      reference(SPINE).ref.shape(),
    );
    expect(drawnSplayShape(treeAt(document))).toEqual(
      reference(SPINE, [{ op: 'search', key: 10 }]).ref.shape(),
    );
  });

  it('performs zig, zig-zig and zig-zag rotations with x, p, g pointers', () => {
    // Searching 10 on the left spine [10,20,30,40,50] performs two zig-zigs.
    const zigZig = runOk('splay-tree.search', { from: SPINE, key: 10 });
    expect(zigZig.results).toEqual([true]);
    expect(names(zigZig.document).filter((n) => n === 'zig-zig')).toHaveLength(
      2,
    );
    const trace = replay(zigZig.document);
    const pointerSets = Array.from({ length: trace.length + 1 }, (_, k) =>
      Object.keys(stateOf(trace, 'splay', 'tree', k).marks.pointers).sort(),
    );
    expect(pointerSets).toContainEqual(['g', 'p', 'x']);
    expect(treeAt(zigZig.document).marks.settled).toHaveLength(1);

    // Searching 40 on the spine performs a single zig.
    const zig = runOk('splay-tree.search', { from: SPINE, key: 40 });
    expect(names(zig.document)).toContain('zig');
    expect(drawnSplayShape(treeAt(zig.document))).toEqual(
      reference(SPINE, [{ op: 'search', key: 40 }]).ref.shape(),
    );

    // Inserting 25 into [10, 50, 20, 40, 30] triggers zig-zag.
    const zigZag = runOk('splay-tree.insert', {
      from: [10, 50, 20, 40],
      key: 30,
    });
    expect(names(zigZag.document)).toContain('zig-zag');
    expect(drawnSplayShape(treeAt(zigZag.document))).toEqual(
      reference([10, 50, 20, 40], [{ op: 'insert', key: 30 }]).ref.shape(),
    );
  });

  it('splays the last accessed node when a search or delete misses', () => {
    const missSearch = runOk('splay-tree.search', { from: SPINE, key: 15 });
    expect(missSearch.results).toEqual([false]);
    expect(drawnSplayShape(treeAt(missSearch.document))).toEqual(
      reference(SPINE, [{ op: 'search', key: 15 }]).ref.shape(),
    );
    expect(treeAt(missSearch.document).marks.settled).toEqual([]);

    const missDelete = runOk('splay-tree.delete', { from: SPINE, key: 15 });
    expect(missDelete.results).toEqual([false]);
    expect(drawnSplayShape(treeAt(missDelete.document))).toEqual(
      reference(SPINE, [{ op: 'delete', key: 15 }]).ref.shape(),
    );
  });

  it('splits into two roots and joins on two-child root deletion', () => {
    const from = [10, 50, 20, 40, 30, 15];
    const run = runOk('splay-tree.delete', { from, key: 30 });
    expect(run.results).toEqual([true]);
    expect(drawnSplayShape(treeAt(run.document))).toEqual(
      reference(from, [{ op: 'delete', key: 30 }]).ref.shape(),
    );
    expect(names(run.document)).toContain('split');
    expect(names(run.document)).toContain('max-left');
    expect(names(run.document)).toContain('join');

    // Verify intermediate split frame has two roots [L, R] and final frame has one.
    const t = replay(run.document);
    const splitStep = run.document.steps.findIndex(
      (s) => s.meta?.id === 'split',
    );
    expect(stateOf(t, 'splay', 'tree', splitStep + 1).data.roots).toHaveLength(
      2,
    );
    expect(stateOf(t, 'splay', 'tree').data.roots).toHaveLength(1);
    expect(splayProblems(treeAt(run.document))).toEqual([]);
  });

  it('performs multi-step splaying inside L while R remains detached during deep join', () => {
    const cases: {
      levelOrder: (number | null)[];
      key: number;
      minSplaySteps: number;
    }[] = [
      {
        levelOrder: [10, 5, 15, null, 8, null, null, null, 9, 8.5],
        key: 10,
        minSplaySteps: 1,
      },
      {
        levelOrder: [10, 4, 15, null, 7, null, null, null, 8, null, 9],
        key: 10,
        minSplaySteps: 2,
      },
    ];
    for (const { levelOrder, key, minSplaySteps } of cases) {
      const run = runOk('splay-tree.delete', {
        from: { levelOrder },
        key,
      });
      expect(run.results).toEqual([true]);
      const stepIds = names(run.document);
      const splitIdx = stepIds.indexOf('split');
      const maxIdx = stepIds.indexOf('max-left');
      const joinIdx = stepIds.indexOf('join');
      expect(splitIdx).toBeGreaterThanOrEqual(0);
      expect(maxIdx).toBeGreaterThan(splitIdx);
      expect(joinIdx).toBeGreaterThan(maxIdx);

      const innerSplays = stepIds
        .slice(maxIdx + 1, joinIdx)
        .filter((id) => id === 'zig' || id === 'zig-zig' || id === 'zig-zag');
      expect(innerSplays.length).toBeGreaterThanOrEqual(minSplaySteps);

      // Every frame from split until before join keeps two roots with R intact.
      const t = replay(run.document);
      const rRootId = stateOf(t, 'splay', 'tree', splitIdx + 1).data.roots[1]!;
      for (let f = splitIdx + 1; f <= joinIdx; f++) {
        const frame = stateOf(t, 'splay', 'tree', f);
        expect(frame.data.roots, `frame ${f}`).toHaveLength(2);
        expect(frame.data.roots[1], `frame ${f}`).toBe(rRootId);
      }

      // After join, one root remains and BST invariants + `after` round-trip hold.
      const finalTree = stateOf(t, 'splay', 'tree');
      expect(finalTree.data.roots).toHaveLength(1);
      expect(splayProblems(finalTree)).toEqual([]);
      const probe = runOk('splay-tree.search', { from: run.after, key: 15 });
      expect(drawnSplayShape(treeAt(probe.document, 0))).toEqual(
        drawnSplayShape(finalTree),
      );
    }
  });

  it('keeps SPLAY_DELETE pseudocode and Python listings parent-safe and executable', () => {
    const pseudocode = SPLAY_DELETE.code.pseudocode.code;
    const python = SPLAY_DELETE.code.python.code;

    // Both listings clear parent pointers on promoted roots and detached subtrees,
    // and pass the tree wrapper `T` (not node `L`) to SPLAY / splay.
    expect(pseudocode).toContain('T.root.p = NIL');
    expect(pseudocode).toContain('L.p = NIL; R.p = NIL; T.root = L');
    expect(pseudocode).toContain('SPLAY(T, m)');
    expect(pseudocode).not.toContain('SPLAY(L, m)');

    expect(python).toContain('T.root.p = None');
    expect(python).toContain('L.p = R.p = None');
    expect(python).toContain('T.root = L');
    expect(python).toContain('splay(T, m)');
    expect(python).not.toContain('splay(L, m)');

    // Execute the Python listing verbatim when python3 is available.
    const harness = [
      'import json',
      'class Node:',
      '    def __init__(self, key, p=None):',
      '        self.key = key; self.left = None; self.right = None; self.p = p',
      'class Tree:',
      '    def __init__(self): self.root = None',
      'def maximum(x):',
      '    while x.right is not None: x = x.right',
      '    return x',
      'def rotate_up(T, x):',
      '    p = x.p',
      '    assert p is not None, "rotate_up called on root"',
      '    g = p.p',
      '    if x is p.left:',
      '        p.left = x.right',
      '        if x.right is not None: x.right.p = p',
      '        x.right = p',
      '    else:',
      '        p.right = x.left',
      '        if x.left is not None: x.left.p = p',
      '        x.left = p',
      '    p.p = x; x.p = g',
      '    if g is None: T.root = x',
      '    elif p is g.left: g.left = x',
      '    else: g.right = x',
      python,
      'def build(level_order):',
      '    T = Tree()',
      '    if not level_order or level_order[0] is None: return T',
      '    T.root = Node(level_order[0])',
      '    q = [T.root]; i = 1',
      '    while q and i < len(level_order):',
      '        cur = q.pop(0)',
      '        if i < len(level_order) and level_order[i] is not None:',
      '            cur.left = Node(level_order[i], cur); q.append(cur.left)',
      '        i += 1',
      '        if i < len(level_order) and level_order[i] is not None:',
      '            cur.right = Node(level_order[i], cur); q.append(cur.right)',
      '        i += 1',
      '    return T',
      'def check_links(node, expected_p):',
      '    if node is None: return None',
      '    assert node.p is expected_p, f"bad parent on {node.key}"',
      '    return [node.key, check_links(node.left, node), check_links(node.right, node)]',
      'cases = [',
      '    ([10, 5, 15], 10),',
      '    ([10], 10),',
      '    ([10, None, 15], 10),',
      '    ([10, 5, None], 10),',
      '    ([10, 5, 15, None, 8, None, None, None, 9, 8.5], 10),',
      '    ([10, 4, 15, None, 7, None, None, None, 8, None, 9], 10),',
      ']',
      'out = []',
      'for lo, k in cases:',
      '    T = build(lo)',
      '    assert delete(T, k) is True',
      '    out.append(check_links(T.root, None))',
      'print(json.dumps(out))',
    ].join('\n');

    const py = spawnSync('python3', ['-c', harness], { encoding: 'utf8' });
    if (py.error === undefined) {
      expect(py.status, py.stderr).toBe(0);
      const shapes = JSON.parse(py.stdout) as unknown[];
      const expected = [
        [10, 5, 15],
        [10],
        [10, null, 15],
        [10, 5, null],
        [10, 5, 15, null, 8, null, null, null, 9, 8.5],
        [10, 4, 15, null, 7, null, null, null, 8, null, 9],
      ].map((levelOrder) =>
        drawnSplayShape(
          treeAt(
            runOk('splay-tree.delete', { from: { levelOrder }, key: 10 })
              .document,
          ),
        ),
      );
      expect(shapes).toEqual(expected);
    }
  });

  it('handles empty tree, single node, already-root, and duplicate insert', () => {
    expect(runOk('splay-tree.search', { from: [], key: 5 }).results).toEqual([
      false,
    ]);
    expect(runOk('splay-tree.delete', { from: [], key: 5 }).results).toEqual([
      false,
    ]);

    const insEmpty = runOk('splay-tree.insert', { from: [], key: 7 });
    expect(insEmpty.after).toEqual({ levelOrder: [7] });

    const delSingle = runOk('splay-tree.delete', { from: [7], key: 7 });
    expect(delSingle.results).toEqual([true]);
    expect(delSingle.after).toEqual({ levelOrder: [] });

    // Searching root directly settles it in one step.
    const atRoot = runOk('splay-tree.search', { from: SPINE, key: 50 });
    expect(atRoot.document.steps).toHaveLength(1);
    expect(atRoot.results).toEqual([true]);

    // Inserting an existing key splays it to the root without duplicating it.
    const dup = runOk('splay-tree.insert', { from: SPINE, key: 20 });
    expect(drawnSplayShape(treeAt(dup.document))).toEqual(
      reference(SPINE, [{ op: 'insert', key: 20 }]).ref.shape(),
    );
  });

  it('starts from explicit `{ levelOrder }` and validates invalid trees', () => {
    const from = { levelOrder: [30, 10, 50, null, 20, 40, null] };
    const run = runOk('splay-tree.search', { from, key: 20 });
    expect(drawnSplayShape(treeAt(run.document, 0))).toEqual([
      30,
      [10, null, [20, null, null]],
      [50, [40, null, null], null],
    ]);
    expect(names(run.document)).toContain('zig-zag');

    // `after` rebuilds the exact final shape verbatim.
    const next = runOk('splay-tree.search', { from: run.after, key: 20 });
    expect(drawnSplayShape(treeAt(next.document, 0))).toEqual(
      drawnSplayShape(treeAt(run.document)),
    );

    expect(
      runError('splay-tree.search', {
        from: { levelOrder: [5, 8, 3] },
        key: 5,
      }).message,
    ).toMatch(/not a search tree/);
    expect(
      runError('splay-tree.search', {
        from: { levelOrder: [5, 3, 5] },
        key: 5,
      }).message,
    ).toMatch(/twice/);
    expect(
      runError('splay-tree.search', {
        from: { levelOrder: [5, null, null, 4] },
        key: 5,
      }).message,
    ).toMatch(/no parent/);
  });

  it('enforces MAX_SIZE and rejects invalid inputs', () => {
    const full = Array.from({ length: 32 }, (_, k) => k);
    expect(
      runError('splay-tree.insert', { from: full, key: 99 }),
    ).toMatchObject({
      code: 'INVALID_ARGUMENT',
      message: 'The tree is full: it holds at most 32 keys',
    });
    // Existing key is allowed even when full (splays it to root).
    expect(runOk('splay-tree.insert', { from: full, key: 0 }).results).toEqual([
      null,
    ]);
    // 32-node degenerate spine round-trips through `after` cleanly.
    const spineAfter = runOk('splay-tree.search', {
      from: full,
      key: 31,
    }).after;
    expect(
      runOk('splay-tree.search', { from: spineAfter, key: 0 }).results,
    ).toEqual([true]);
  });

  it('matches the independent reference on random operations, composed and chained', () => {
    const key = fc.integer({ min: -20, max: 20 });
    const call: fc.Arbitrary<SplayCall> = fc.oneof(
      key.map((k) => ({ op: 'search' as const, key: k })),
      key.map((k) => ({ op: 'insert' as const, key: k })),
      key.map((k) => ({ op: 'delete' as const, key: k })),
    );
    fc.assert(
      fc.property(
        fc.uniqueArray(key, { maxLength: 16 }),
        fc.array(call, { minLength: 2, maxLength: 6 }),
        (from, ops) => {
          const whole = runOk('splay-tree', { from, ops });
          const { ref, results } = reference(from, ops);
          expect(whole.results).toEqual(results);
          expect(drawnSplayShape(treeAt(whole.document))).toEqual(ref.shape());
          expect(splayProblems(treeAt(whole.document))).toEqual([]);

          // Chained runs match composed runs exactly.
          let cur: unknown = from;
          for (const op of ops)
            cur = runOk('splay-tree', { from: cur, ops: [op] }).after;
          expect(cur).toEqual(whole.after);

          // Determinism.
          expect(runOk('splay-tree', { from, ops })).toEqual(whole);
        },
      ),
      fuzz,
    );
  });
});
