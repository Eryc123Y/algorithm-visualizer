/**
 * Binomial heap operations recorded step by step on the main forest `H`
 * (`rootList: 'list'`) and, during `union`, on the auxiliary forest `H2`.
 * Every root displays its degree via the named note `deg` (`d=k`); when a
 * root is linked under another root at `slot: 0`, its `deg` note is cleared
 * and the new parent's degree increments.
 */
import type { Handle } from '../../recorder.ts';
import { MAX_SIZE } from '../../structure.ts';
import type { Steps } from '../red-black/engine.ts';
import {
  buildHeap,
  degree,
  findKey,
  keyText,
  minimumRoot,
  nodeOf,
  valueOf,
  withNode,
  type BinHeap,
  type Entry,
} from './model.ts';

/** Immutable heap state plus union counter for unique `H2` node ids. */
export interface BinState {
  readonly heap: BinHeap;
  readonly unions: number;
}

export interface BinRun {
  readonly step: Steps;
  readonly on: Handle<'tree'>;
  readonly H2?: Handle<'tree'>;
}

const key = (h: BinHeap, id: string) => keyText(nodeOf(h, id).key);

const listEn = (items: readonly string[]) =>
  items.length < 2
    ? items.join('')
    : `${items.slice(0, -1).join(', ')} and ${items.at(-1)!}`;

const listZh = (items: readonly string[]) =>
  items.length < 2
    ? items.join('')
    : `${items.slice(0, -1).join('、')} 和 ${items.at(-1)!}`;

const showDegree = (on: Handle<'tree'>, id: string, d: number | null) =>
  on.annotate({ node: id, field: 'deg', text: d === null ? null : `d=${d}` });

/** Shows degree notes on every root of `h`. */
export function showHeap(on: Handle<'tree'>, h: BinHeap): void {
  for (const r of h.roots) showDegree(on, r, degree(h, r));
}

/** Clears temporary pointers left by an operation. */
export function clearPointers(on: Handle<'tree'>): void {
  for (const name of ['x', 'next', 'min', 'y', 'z'] as const)
    on.pointer({ name, node: null });
}

const insertAt = <T>(xs: readonly T[], at: number, x: T): T[] => [
  ...xs.slice(0, at),
  x,
  ...xs.slice(at),
];

/** Adds a subtree of `source` into `on` under `parent` (or as a root at `slot`). */
function drawSubtree(
  on: Handle<'tree'>,
  source: BinHeap,
  id: string,
  parent: string | null,
  rootSlot?: number,
): void {
  const n = nodeOf(source, id);
  on.addNode({
    node: { id, value: valueOf(n.key) },
    parent,
    ...(parent === null && rootSlot !== undefined ? { slot: rootSlot } : {}),
  });
  if (parent === null) showDegree(on, id, degree(source, id));
  for (const c of n.children) drawSubtree(on, source, c, id);
}

/** Draws every tree of `h` into an empty handle `on`. */
function drawAll(on: Handle<'tree'>, h: BinHeap): void {
  for (const r of h.roots) drawSubtree(on, h, r, null);
}

/** Builds and bounds-checks the auxiliary heap `H2` for union number `k`. */
export function secondHeap(
  trees: readonly (Entry | number)[],
  k: number,
): BinHeap {
  const h = buildHeap(trees, `m${k}-`);
  if (h.nodes.size > MAX_SIZE)
    throw new RangeError(
      `A heap holds at most ${MAX_SIZE} keys, not ${h.nodes.size}`,
    );
  return h;
}

/**
 * Merges two strictly-increasing-degree root lists into non-decreasing degree
 * order, placing `first`'s root ahead of `second`'s on equal degree.
 */
function mergeRootLists(
  h: BinHeap,
  first: readonly string[],
  second: readonly string[],
): string[] {
  const out: string[] = [];
  let i = 0;
  let j = 0;
  while (i < first.length && j < second.length) {
    if (degree(h, first[i]!) <= degree(h, second[j]!)) out.push(first[i++]!);
    else out.push(second[j++]!);
  }
  while (i < first.length) out.push(first[i++]!);
  while (j < second.length) out.push(second[j++]!);
  return out;
}

/**
 * Runs the consolidation pass of BINOMIAL-HEAP-UNION on `start`, whose roots
 * are already in non-decreasing degree order with at most two trees per degree.
 */
function consolidate(start: BinHeap, run: BinRun): BinHeap {
  const { on, step } = run;
  let h = start;
  let idx = 0;
  while (idx + 1 < h.roots.length) {
    const x = h.roots[idx]!;
    const nxt = h.roots[idx + 1]!;
    const after = h.roots[idx + 2];
    const dx = degree(h, x);
    const dn = degree(h, nxt);
    if (dx !== dn || (after !== undefined && degree(h, after) === dx)) {
      const triple = dx === dn && after !== undefined;
      const newNext = h.roots[idx + 2] ?? null;
      step(
        'advance',
        triple
          ? {
              en: `Three roots have degree ${dx} (${key(h, x)}, ${key(h, nxt)}, ${key(h, after)}): keep ${key(h, x)} and advance to merge ${key(h, nxt)} and ${key(h, after)}.`,
              zh: `有三个度数为 ${dx} 的根（${key(h, x)}、${key(h, nxt)}、${key(h, after)}）：保留 ${key(h, x)}，前进以合并 ${key(h, nxt)} 和 ${key(h, after)}。`,
            }
          : {
              en: `Degrees differ (${key(h, x)} has degree ${dx}, ${key(h, nxt)} has degree ${dn}): advance along the root list.`,
              zh: `度数不同（${key(h, x)} 的度数为 ${dx}，${key(h, nxt)} 的度数为 ${dn}）：沿根链表继续前进。`,
            },
      );
      on.highlight({
        nodes: triple ? [x, nxt, after] : [x, nxt],
      });
      if (newNext === null) {
        on.pointer({ name: 'x', node: null }).pointer({
          name: 'next',
          node: null,
        });
      } else {
        on.pointer({ name: 'x', node: nxt }).pointer({
          name: 'next',
          node: newNext,
        });
      }
      idx++;
      continue;
    }
    const xk = nodeOf(h, x).key;
    const nk = nodeOf(h, nxt).key;
    if (xk <= nk) {
      step('link-right', {
        en: `Both ${key(h, x)} and ${key(h, nxt)} have degree ${dx}, and ${key(h, x)} ≤ ${key(h, nxt)}: link ${key(h, nxt)} as the leftmost child of ${key(h, x)} (now degree ${dx + 1}).`,
        zh: `${key(h, x)} 和 ${key(h, nxt)} 的度数都是 ${dx}，且 ${key(h, x)} ≤ ${key(h, nxt)}：将 ${key(h, nxt)} 链接为 ${key(h, x)} 的最左孩子（度数变为 ${dx + 1}）。`,
      });
      on.compare({ a: x, b: nxt });
      on.setChild({ parent: x, child: nxt, slot: 0 });
      showDegree(on, nxt, null);
      showDegree(on, x, dx + 1);
      h = {
        ...h,
        roots: [...h.roots.slice(0, idx + 1), ...h.roots.slice(idx + 2)],
        nodes: new Map(h.nodes)
          .set(nxt, { ...nodeOf(h, nxt), parent: x })
          .set(x, {
            ...nodeOf(h, x),
            children: [nxt, ...nodeOf(h, x).children],
          }),
      };
      const newNext = h.roots[idx + 1] ?? null;
      if (newNext === null) {
        on.pointer({ name: 'x', node: null }).pointer({
          name: 'next',
          node: null,
        });
      } else {
        on.pointer({ name: 'x', node: x }).pointer({
          name: 'next',
          node: newNext,
        });
      }
    } else {
      step('link-left', {
        en: `Both ${key(h, x)} and ${key(h, nxt)} have degree ${dx}, and ${key(h, x)} > ${key(h, nxt)}: link ${key(h, x)} as the leftmost child of ${key(h, nxt)} (now degree ${dx + 1}).`,
        zh: `${key(h, x)} 和 ${key(h, nxt)} 的度数都是 ${dx}，且 ${key(h, x)} > ${key(h, nxt)}：将 ${key(h, x)} 链接为 ${key(h, nxt)} 的最左孩子（度数变为 ${dx + 1}）。`,
      });
      on.compare({ a: x, b: nxt });
      on.setChild({ parent: nxt, child: x, slot: 0 });
      showDegree(on, x, null);
      showDegree(on, nxt, dx + 1);
      h = {
        ...h,
        roots: [...h.roots.slice(0, idx), ...h.roots.slice(idx + 1)],
        nodes: new Map(h.nodes)
          .set(x, { ...nodeOf(h, x), parent: nxt })
          .set(nxt, {
            ...nodeOf(h, nxt),
            children: [x, ...nodeOf(h, nxt).children],
          }),
      };
      const newNext = h.roots[idx + 1] ?? null;
      if (newNext === null) {
        on.pointer({ name: 'x', node: null }).pointer({
          name: 'next',
          node: null,
        });
      } else {
        on.pointer({ name: 'x', node: nxt }).pointer({
          name: 'next',
          node: newNext,
        });
      }
    }
  }
  return h;
}

/** BINOMIAL-HEAP-INSERT: adds a degree-0 tree and consolidates carries. */
export function insert(s: BinState, k: number, run: BinRun): BinState {
  const { on, step } = run;
  const h = s.heap;
  if (!Number.isFinite(k))
    throw new RangeError(`Key must be a finite number, not ${String(k)}`);
  if (h.nodes.size >= MAX_SIZE)
    throw new RangeError(`The heap is full: it holds at most ${MAX_SIZE} keys`);
  const id = `n${h.next}`;
  const hasDeg0 = h.roots.length > 0 && degree(h, h.roots[0]!) === 0;
  const slot = hasDeg0 ? 1 : 0;
  step(
    'new',
    h.roots.length === 0
      ? {
          en: `The heap is empty: insert ${keyText(k)} as a single degree-0 binomial tree.`,
          zh: `堆是空的：将 ${keyText(k)} 作为一棵度数为 0 的二项树插入。`,
        }
      : hasDeg0
        ? {
            en: `Create a degree-0 tree for ${keyText(k)} and place it after the existing degree-0 root ${key(h, h.roots[0]!)} to merge.`,
            zh: `为 ${keyText(k)} 建立一棵度数为 0 的树，放在已有的 0 度根 ${key(h, h.roots[0]!)} 之后准备合并。`,
          }
        : {
            en: `Insert ${keyText(k)} as a new degree-0 tree at the head of the root list; no degree collides.`,
            zh: `将 ${keyText(k)} 作为度数为 0 的新树插入根链表表头；没有度数冲突。`,
          },
  );
  on.addNode({ node: { id, value: valueOf(k) }, parent: null, slot });
  showDegree(on, id, 0);
  on.highlight({ nodes: [id] });
  const nextHeap: BinHeap = {
    roots: insertAt(h.roots, slot, id),
    nodes: new Map(h.nodes).set(id, { key: k, children: [], parent: null }),
    next: h.next + 1,
  };
  if (!hasDeg0) return { ...s, heap: nextHeap };
  on.pointer({ name: 'x', node: nextHeap.roots[0]! }).pointer({
    name: 'next',
    node: id,
  });
  return { ...s, heap: consolidate(nextHeap, run) };
}

/** BINOMIAL-HEAP-UNION: merges H2 into H by degree and consolidates. */
export function union(
  s: BinState,
  trees: readonly (Entry | number)[],
  run: BinRun,
): BinState {
  const { on, step, H2 } = run;
  if (H2 === undefined) throw new Error('A union needs the structure H2');
  const h = s.heap;
  const other = secondHeap(trees, s.unions);
  if (h.nodes.size + other.nodes.size > MAX_SIZE)
    throw new RangeError(
      `The union would hold ${h.nodes.size + other.nodes.size} keys; a heap holds at most ${MAX_SIZE}`,
    );
  step(
    'second',
    other.roots.length === 0
      ? { en: 'The second heap H2 is empty.', zh: '第二个堆 H2 是空的。' }
      : {
          en: `The second heap H2 holds ${other.nodes.size} key${other.nodes.size === 1 ? '' : 's'} with roots ${listEn(other.roots.map((r) => key(other, r)))}.`,
          zh: `第二个堆 H2 包含 ${other.nodes.size} 个关键字，根为 ${listZh(other.roots.map((r) => key(other, r)))}。`,
        },
  );
  if (s.unions > 0) drawAll(H2, other);
  showHeap(H2, other);

  if (other.roots.length === 0) {
    step('merge', {
      en: 'Merge the root lists of H and H2: H2 is empty, so H stays unchanged.',
      zh: '按度数归并 H 和 H2 的根链表：H2 是空的，因此 H 保持不变。',
    });
    return { ...s, unions: s.unions + 1 };
  }

  const combinedNodes = new Map([...h.nodes, ...other.nodes]);
  const probe: BinHeap = {
    roots: [...h.roots, ...other.roots],
    nodes: combinedNodes,
    next: h.next,
  };
  const merged = mergeRootLists(probe, h.roots, other.roots);
  step('merge', {
    en: `Merge the root lists of H and H2 in non-decreasing degree order: ${listEn(merged.map((r) => `${key(probe, r)} (d=${degree(probe, r)})`))}.`,
    zh: `按度数非递减顺序归并 H 和 H2 的根链表：${listZh(merged.map((r) => `${key(probe, r)}（d=${degree(probe, r)}）`))}。`,
  });
  for (const r of other.roots) H2.removeNode({ node: r });
  const otherSet = new Set(other.roots);
  // Insert each root from H2 directly into its merged slot in H.
  let currentRoots = [...h.roots];
  for (let slot = 0; slot < merged.length; slot++) {
    const r = merged[slot]!;
    if (otherSet.has(r)) {
      drawSubtree(on, other, r, null, slot);
      currentRoots = insertAt(currentRoots, slot, r);
    }
  }
  const mergedHeap: BinHeap = {
    roots: currentRoots,
    nodes: combinedNodes,
    next: h.next,
  };
  if (h.roots.length === 0 || mergedHeap.roots.length < 2)
    return { ...s, heap: mergedHeap, unions: s.unions + 1 };
  on.pointer({ name: 'x', node: mergedHeap.roots[0]! }).pointer({
    name: 'next',
    node: mergedHeap.roots[1]!,
  });
  return {
    ...s,
    heap: consolidate(mergedHeap, run),
    unions: s.unions + 1,
  };
}

/** BINOMIAL-HEAP-EXTRACT-MIN: removes minimum root, reverses children, merges. */
export function extractMin(
  s: BinState,
  run: BinRun,
): { state: BinState; key: number } {
  const { on, step } = run;
  let h = s.heap;
  const z = minimumRoot(h);
  if (z === null)
    throw new RangeError('The heap is empty: there is no minimum to extract');
  const zKey = nodeOf(h, z).key;
  const zk = keyText(zKey);

  step('find-min', {
    en: `Scan the root list (${listEn(h.roots.map((r) => key(h, r)))}): ${zk} is the minimum root.`,
    zh: `扫描根链表（${listZh(h.roots.map((r) => key(h, r)))}）：${zk} 是最小的根。`,
  });
  clearPointers(on);
  on.pointer({ name: 'min', node: z }).highlight({ nodes: [z] });

  const remaining = h.roots.filter((r) => r !== z);
  const children = nodeOf(h, z).children;
  const reversed = [...children].reverse();

  const nodes = new Map(h.nodes);
  nodes.delete(z);
  for (const c of reversed) nodes.set(c, { ...nodes.get(c)!, parent: null });

  if (reversed.length === 0) {
    step(
      'remove',
      remaining.length === 0
        ? {
            en: `Remove ${zk}; it has no children, so the heap is now empty.`,
            zh: `删去 ${zk}；它没有孩子，堆现在空了。`,
          }
        : {
            en: `Remove ${zk} from the root list; it has no children, so the remaining roots already have strictly increasing degrees.`,
            zh: `从根链表中删去 ${zk}；它没有孩子，其余根的度数已经严格递增。`,
          },
    );
    on.removeNode({ node: z });
    return {
      state: { ...s, heap: { ...h, roots: remaining, nodes } },
      key: zKey,
    };
  }

  step(
    'remove',
    remaining.length === 0
      ? {
          en: `Remove ${zk} and reverse its children into roots of increasing degree: ${listEn(reversed.map((c) => `${key(h, c)} (d=${degree(h, c)})`))}.`,
          zh: `删去 ${zk}，把它的孩子逆序作为度数递增的根：${listZh(reversed.map((c) => `${key(h, c)}（d=${degree(h, c)}）`))}。`,
        }
      : {
          en: `Remove ${zk} and detach its children in reverse order (${listEn(reversed.map((c) => `${key(h, c)} (d=${degree(h, c)})`))}) to form a second root list.`,
          zh: `删去 ${zk}，并把它的孩子逆序拆离为第二个根链表（${listZh(reversed.map((c) => `${key(h, c)}（d=${degree(h, c)}）`))}）。`,
        },
  );
  // Detach children before removing z so removeNode does not delete their subtrees.
  reversed.forEach((c, k) => {
    on.detach({ node: c, slot: remaining.length + 1 + k });
    showDegree(on, c, degree(h, c));
  });
  on.removeNode({ node: z });

  if (remaining.length === 0) {
    return {
      state: { ...s, heap: { ...h, roots: reversed, nodes } },
      key: zKey,
    };
  }

  h = { ...h, roots: [...remaining, ...reversed], nodes };
  const merged = mergeRootLists(h, remaining, reversed);
  step('merge', {
    en: `Merge the remaining roots with the reversed children by degree: ${listEn(merged.map((r) => `${key(h, r)} (d=${degree(h, r)})`))}.`,
    zh: `把剩余的根与逆序后的孩子按度数归并：${listZh(merged.map((r) => `${key(h, r)}（d=${degree(h, r)}）`))}。`,
  });
  merged.forEach((r, k) => {
    on.detach({ node: r, slot: k });
  });
  h = { ...h, roots: merged };
  if (merged.length >= 2) {
    on.pointer({ name: 'x', node: merged[0]! }).pointer({
      name: 'next',
      node: merged[1]!,
    });
  }
  return {
    state: { ...s, heap: consolidate(h, run) },
    key: zKey,
  };
}

/** BINOMIAL-HEAP-DECREASE-KEY: lowers a key and bubbles up via swapValues. */
export function decreaseKey(
  s: BinState,
  k: number,
  to: number,
  run: BinRun,
): BinState {
  const { on, step } = run;
  let h = s.heap;
  const x = findKey(h, k);
  if (x === undefined)
    throw new RangeError(`The heap does not hold ${keyText(k)}`);
  if (!(to < k))
    throw new RangeError(
      `Decreasing ${keyText(k)} needs a smaller key, not ${keyText(to)}`,
    );
  h = withNode(h, x, { key: to });
  const p = nodeOf(h, x).parent;
  const violates = p !== null && to < nodeOf(h, p).key;
  step(
    'decrease',
    p === null
      ? {
          en: `Decrease ${keyText(k)} to ${keyText(to)}. It is already a root, so heap order holds.`,
          zh: `把 ${keyText(k)} 减小为 ${keyText(to)}。它已经是根，堆序保持不变。`,
        }
      : violates
        ? {
            en: `Decrease ${keyText(k)} to ${keyText(to)}, smaller than its parent ${key(h, p)}: bubble it up.`,
            zh: `把 ${keyText(k)} 减小为 ${keyText(to)}，小于父节点 ${key(h, p)}：向上浮起。`,
          }
        : {
            en: `Decrease ${keyText(k)} to ${keyText(to)}. Its parent ${key(h, p)} is no larger, so nothing moves.`,
            zh: `把 ${keyText(k)} 减小为 ${keyText(to)}。它的父节点 ${key(h, p)} 不大于它，因此不需要移动。`,
          },
  );
  on.setValue({ node: x, value: valueOf(to) })
    .pointer({ name: 'y', node: x })
    .highlight({ nodes: [x] });

  let y = x;
  let z = nodeOf(h, y).parent;
  while (z !== null && nodeOf(h, y).key < nodeOf(h, z).key) {
    const yk = nodeOf(h, y).key;
    const zk = nodeOf(h, z).key;
    step('bubble', {
      en: `${keyText(yk)} < ${keyText(zk)}: swap keys with parent ${keyText(zk)}.`,
      zh: `${keyText(yk)} < ${keyText(zk)}：与父节点 ${keyText(zk)} 交换关键字。`,
    });
    on.swapValues({ a: y, b: z }).pointer({ name: 'y', node: z });
    h = withNode(withNode(h, y, { key: zk }), z, { key: yk });
    y = z;
    z = nodeOf(h, y).parent;
  }
  return { ...s, heap: h };
}

/** BINOMIAL-HEAP-DELETE: decreases key to negative infinity, then extracts. */
export function deleteKey(s: BinState, k: number, run: BinRun): BinState {
  const lowered = decreaseKey(s, k, -Infinity, run);
  return extractMin(lowered, run).state;
}
