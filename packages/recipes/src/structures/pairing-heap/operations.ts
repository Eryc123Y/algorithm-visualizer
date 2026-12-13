/**
 * Pairing heap operations recorded step by step on `H` (`rootList: 'list'`)
 * and, during `union`, on the auxiliary heap `H2`. Melding two roots always
 * links the larger root as the leftmost child (`slot: 0`) of the smaller root
 * (left root wins ties).
 */
import type { Handle } from '../../recorder.ts';
import { MAX_SIZE } from '../../structure.ts';
import type { Steps } from '../red-black/engine.ts';
import {
  buildHeap,
  findKey,
  keyText,
  nodeOf,
  valueOf,
  withNode,
  type Entry,
  type PairHeap,
} from './model.ts';

/** Immutable heap state plus union counter for unique `H2` node ids. */
export interface PairState {
  readonly heap: PairHeap;
  readonly unions: number;
}

export interface PairRun {
  readonly step: Steps;
  readonly on: Handle<'tree'>;
  readonly H2?: Handle<'tree'>;
}

const key = (h: PairHeap, id: string) => keyText(nodeOf(h, id).key);

const listEn = (items: readonly string[]) =>
  items.length < 2
    ? items.join('')
    : `${items.slice(0, -1).join(', ')} and ${items.at(-1)!}`;

const listZh = (items: readonly string[]) =>
  items.length < 2
    ? items.join('')
    : `${items.slice(0, -1).join('、')} 和 ${items.at(-1)!}`;

/** Shows the `min` pointer on the heap's root when non-empty. */
export function showHeap(on: Handle<'tree'>, h: PairHeap): void {
  if (h.roots.length > 0) on.pointer({ name: 'min', node: h.roots[0]! });
}

/** Clears temporary pointers left by an operation. */
export function clearPointers(on: Handle<'tree'>): void {
  on.pointer({ name: 'x', node: null });
}

/** Adds a subtree of `source` into `on` under `parent` (or as a root). */
function drawSubtree(
  on: Handle<'tree'>,
  source: PairHeap,
  id: string,
  parent: string | null,
  slot?: number,
): void {
  const n = nodeOf(source, id);
  on.addNode({
    node: { id, value: valueOf(n.key) },
    parent,
    ...(slot === undefined ? {} : { slot }),
  });
  for (const c of n.children) drawSubtree(on, source, c, id);
}

/** Draws `h` into an empty handle `on`. */
function drawAll(on: Handle<'tree'>, h: PairHeap): void {
  for (const r of h.roots) drawSubtree(on, h, r, null);
}

/** Builds and bounds-checks the auxiliary heap `H2` for union number `k`. */
export function secondHeap(
  trees: readonly (Entry | number)[],
  k: number,
): PairHeap {
  const h = buildHeap(trees, `m${k}-`);
  if (h.nodes.size > MAX_SIZE)
    throw new RangeError(
      `A heap holds at most ${MAX_SIZE} keys, not ${h.nodes.size}`,
    );
  return h;
}

/** Pure model meld of two roots `a` and `b` in `h` (`a` wins ties). */
function meldModel(
  h: PairHeap,
  a: string,
  b: string,
): { heap: PairHeap; winner: string; loser: string } {
  const an = nodeOf(h, a);
  const bn = nodeOf(h, b);
  const [winner, loser] = an.key <= bn.key ? [a, b] : [b, a];
  const wn = nodeOf(h, winner);
  const ln = nodeOf(h, loser);
  const heap: PairHeap = {
    ...h,
    roots: h.roots.filter((r) => r !== loser),
    nodes: new Map(h.nodes)
      .set(loser, { ...ln, parent: winner })
      .set(winner, { ...wn, children: [loser, ...wn.children] }),
  };
  return { heap, winner, loser };
}

/** PAIRING-HEAP-INSERT: creates a single-node tree and melds it with the root. */
export function insert(s: PairState, k: number, run: PairRun): PairState {
  const { on, step } = run;
  const h = s.heap;
  if (!Number.isFinite(k))
    throw new RangeError(`Key must be a finite number, not ${String(k)}`);
  if (h.nodes.size >= MAX_SIZE)
    throw new RangeError(`The heap is full: it holds at most ${MAX_SIZE} keys`);
  const id = `n${h.next}`;
  if (h.roots.length === 0) {
    step('first', {
      en: `The heap is empty: ${keyText(k)} becomes its sole root and minimum.`,
      zh: `堆是空的：${keyText(k)} 成为它唯一的根，也是最小值。`,
    });
    on.addNode({ node: { id, value: valueOf(k) }, parent: null });
    on.pointer({ name: 'min', node: id });
    return {
      ...s,
      heap: {
        roots: [id],
        nodes: new Map(h.nodes).set(id, { key: k, children: [], parent: null }),
        next: h.next + 1,
      },
    };
  }
  const root = h.roots[0]!;
  step('new', {
    en: `Create a single-node tree for ${keyText(k)} beside the root ${key(h, root)}.`,
    zh: `在根 ${key(h, root)} 旁为 ${keyText(k)} 建立一棵单节点树。`,
  });
  on.addNode({ node: { id, value: valueOf(k) }, parent: null, slot: 1 });
  on.highlight({ nodes: [id] });
  const expanded: PairHeap = {
    roots: [root, id],
    nodes: new Map(h.nodes).set(id, { key: k, children: [], parent: null }),
    next: h.next + 1,
  };
  const { heap, winner, loser } = meldModel(expanded, root, id);
  const rk = nodeOf(expanded, root).key;
  step(
    'meld',
    rk <= k
      ? {
          en: `${keyText(rk)} ≤ ${keyText(k)}: link ${keyText(k)} as the leftmost child of ${keyText(rk)}.`,
          zh: `${keyText(rk)} ≤ ${keyText(k)}：将 ${keyText(k)} 链接为 ${keyText(rk)} 的最左孩子。`,
        }
      : {
          en: `${keyText(k)} < ${keyText(rk)}: link ${keyText(rk)} as the leftmost child of ${keyText(k)}, which becomes the new root.`,
          zh: `${keyText(k)} < ${keyText(rk)}：将 ${keyText(rk)} 链接为 ${keyText(k)} 的最左孩子，${keyText(k)} 成为新的根。`,
        },
  );
  on.compare({ a: root, b: id });
  on.setChild({ parent: winner, child: loser, slot: 0 });
  if (winner !== root) on.pointer({ name: 'min', node: winner });
  return { ...s, heap };
}

/** PAIRING-HEAP-UNION: melds H2 into H in O(1) time. */
export function union(
  s: PairState,
  trees: readonly (Entry | number)[],
  run: PairRun,
): PairState {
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
          en: `The second heap H2 holds ${other.nodes.size} key${other.nodes.size === 1 ? '' : 's'}, rooted at ${key(other, other.roots[0]!)}.`,
          zh: `第二个堆 H2 包含 ${other.nodes.size} 个关键字，根节点为 ${key(other, other.roots[0]!)}。`,
        },
  );
  if (s.unions > 0) drawAll(H2, other);
  showHeap(H2, other);

  if (other.roots.length === 0) {
    step('meld', {
      en: 'Meld H and H2: H2 is empty, so H stays unchanged.',
      zh: '合并 H 和 H2：H2 是空的，因此 H 保持不变。',
    });
    return { ...s, unions: s.unions + 1 };
  }

  const r2 = other.roots[0]!;
  if (h.roots.length === 0) {
    step('meld', {
      en: `H is empty, so H2’s tree rooted at ${key(other, r2)} becomes H.`,
      zh: `H 是空的，因此 H2 中以 ${key(other, r2)} 为根的树成为 H。`,
    });
    H2.removeNode({ node: r2 });
    drawSubtree(on, other, r2, null, 0);
    on.pointer({ name: 'min', node: r2 });
    return {
      ...s,
      heap: { roots: [r2], nodes: new Map(other.nodes), next: h.next },
      unions: s.unions + 1,
    };
  }

  const r1 = h.roots[0]!;
  const k1 = nodeOf(h, r1).key;
  const k2 = nodeOf(other, r2).key;
  const combined: PairHeap = {
    roots: [r1, r2],
    nodes: new Map([...h.nodes, ...other.nodes]),
    next: h.next,
  };
  const { heap, winner } = meldModel(combined, r1, r2);
  step(
    'meld',
    k1 <= k2
      ? {
          en: `${keyText(k1)} ≤ ${keyText(k2)}: link H2’s root ${keyText(k2)} as the leftmost child of ${keyText(k1)}.`,
          zh: `${keyText(k1)} ≤ ${keyText(k2)}：将 H2 的根 ${keyText(k2)} 链接为 ${keyText(k1)} 的最左孩子。`,
        }
      : {
          en: `${keyText(k2)} < ${keyText(k1)}: link ${keyText(k1)} as the leftmost child of H2’s root ${keyText(k2)}, which becomes the new root.`,
          zh: `${keyText(k2)} < ${keyText(k1)}：将 ${keyText(k1)} 链接为 H2 的根 ${keyText(k2)} 的最左孩子，${keyText(k2)} 成为新的根。`,
        },
  );
  H2.removeNode({ node: r2 });
  if (winner === r1) {
    drawSubtree(on, other, r2, r1, 0);
  } else {
    drawSubtree(on, other, r2, null, 0);
    on.setChild({ parent: r2, child: r1, slot: 0 });
    on.pointer({ name: 'min', node: r2 });
  }
  on.highlight({ nodes: [r1, r2] });
  return { ...s, heap, unions: s.unions + 1 };
}

/**
 * PAIRING-HEAP-EXTRACT-MIN: removes the root, detaches its children into the
 * root list, runs pass-1 left-to-right pairing, then pass-2 right-to-left
 * merging.
 */
export function extractMin(
  s: PairState,
  run: PairRun,
): { state: PairState; key: number } {
  const { on, step } = run;
  let h = s.heap;
  if (h.roots.length === 0)
    throw new RangeError('The heap is empty: there is no minimum to extract');
  const z = h.roots[0]!;
  const zKey = nodeOf(h, z).key;
  const zk = keyText(zKey);
  const children = nodeOf(h, z).children;

  if (children.length === 0) {
    step('empty', {
      en: `${zk} is the only node: remove it, and the heap is now empty.`,
      zh: `${zk} 是唯一的节点：删去它，堆现在空了。`,
    });
    on.removeNode({ node: z });
    const nodes = new Map(h.nodes);
    nodes.delete(z);
    return {
      state: { ...s, heap: { ...h, roots: [], nodes } },
      key: zKey,
    };
  }

  const nodes = new Map(h.nodes);
  nodes.delete(z);
  for (const c of children) nodes.set(c, { ...nodes.get(c)!, parent: null });

  if (children.length === 1) {
    const only = children[0]!;
    step('detach', {
      en: `Remove the minimum ${zk}; its only child ${key(h, only)} becomes the new root.`,
      zh: `删去最小值 ${zk}；它唯一的孩子 ${key(h, only)} 成为新的根。`,
    });
    on.detach({ node: only, slot: 1 });
    on.removeNode({ node: z });
    on.pointer({ name: 'min', node: only });
    return {
      state: { ...s, heap: { ...h, roots: [only], nodes } },
      key: zKey,
    };
  }

  step('detach', {
    en: `Remove the minimum ${zk} and detach its children (${listEn(children.map((c) => key(h, c)))}) into the root list for two-pass merging.`,
    zh: `删去最小值 ${zk}，把它的孩子（${listZh(children.map((c) => key(h, c)))}）拆离到根链表中，准备两趟合并。`,
  });
  // Detach every child before removing z so removeNode does not delete them.
  children.forEach((c, idx) => {
    on.detach({ node: c, slot: idx + 1 });
  });
  on.removeNode({ node: z });
  h = { ...h, roots: [...children], nodes };

  // Pass 1: left-to-right pairwise melding.
  const paired: string[] = [];
  for (let i = 0; i < children.length; i += 2) {
    const a = children[i]!;
    const b = children[i + 1];
    if (b === undefined) {
      paired.push(a);
      break;
    }
    const ak = nodeOf(h, a).key;
    const bk = nodeOf(h, b).key;
    const res = meldModel(h, a, b);
    h = res.heap;
    paired.push(res.winner);
    const singlePair = children.length === 2;
    step('pair', {
      en: `Pass 1: pair ${keyText(ak)} and ${keyText(bk)}: ${key(h, res.winner)} ≤ ${key(h, res.loser)}, so ${key(h, res.loser)} becomes the leftmost child of ${key(h, res.winner)}${singlePair ? ', leaving one root' : ''}.`,
      zh: `第一趟配对 ${keyText(ak)} 和 ${keyText(bk)}：${key(h, res.winner)} ≤ ${key(h, res.loser)}，将 ${key(h, res.loser)} 链接为 ${key(h, res.winner)} 的最左孩子${singlePair ? '，只剩一个根' : ''}。`,
    });
    on.compare({ a, b });
    on.setChild({ parent: res.winner, child: res.loser, slot: 0 });
    if (singlePair) {
      on.pointer({ name: 'x', node: null }).pointer({
        name: 'min',
        node: res.winner,
      });
    } else {
      on.pointer({ name: 'x', node: res.winner });
    }
  }

  // Pass 2: right-to-left merging of paired trees.
  let acc = paired.at(-1)!;
  for (let j = paired.length - 2; j >= 0; j--) {
    const left = paired[j]!;
    const lk = nodeOf(h, left).key;
    const rk = nodeOf(h, acc).key;
    const res = meldModel(h, left, acc);
    h = res.heap;
    const isLast = j === 0;
    step('merge', {
      en: `Pass 2: merge ${keyText(lk)} with ${keyText(rk)} from right to left: ${key(h, res.winner)} ≤ ${key(h, res.loser)}, so ${key(h, res.loser)} becomes the leftmost child of ${key(h, res.winner)}${isLast ? ', completing the heap' : ''}.`,
      zh: `第二趟从右到左合并 ${keyText(lk)} 和 ${keyText(rk)}：${key(h, res.winner)} ≤ ${key(h, res.loser)}，将 ${key(h, res.loser)} 链接为 ${key(h, res.winner)} 的最左孩子${isLast ? '，合并完成' : ''}。`,
    });
    on.compare({ a: left, b: acc });
    on.setChild({ parent: res.winner, child: res.loser, slot: 0 });
    acc = res.winner;
    if (isLast) {
      on.pointer({ name: 'x', node: null }).pointer({ name: 'min', node: acc });
    } else {
      on.pointer({ name: 'x', node: acc });
    }
  }

  return { state: { ...s, heap: h }, key: zKey };
}

/**
 * PAIRING-HEAP-DECREASE-KEY: lowers a key; if the node is not the root,
 * detaches its subtree and melds it with the root.
 */
export function decreaseKey(
  s: PairState,
  k: number,
  to: number,
  run: PairRun,
): PairState {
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
  if (p === null) {
    step('decrease', {
      en: `Decrease ${keyText(k)} to ${keyText(to)}. It is already the root, so nothing moves.`,
      zh: `把 ${keyText(k)} 减小为 ${keyText(to)}。它已经是根，因此不需要移动。`,
    });
    on.setValue({ node: x, value: valueOf(to) }).highlight({ nodes: [x] });
    return { ...s, heap: h };
  }

  step('decrease', {
    en: `Decrease ${keyText(k)} to ${keyText(to)}. Because it is not the root, detach its subtree to meld with the root.`,
    zh: `把 ${keyText(k)} 减小为 ${keyText(to)}。因为它不是根，需要将其子树切下并与根合并。`,
  });
  on.setValue({ node: x, value: valueOf(to) })
    .pointer({ name: 'x', node: x })
    .highlight({ nodes: [x] });

  const root = h.roots[0]!;
  step('cut', {
    en: `Detach ${keyText(to)}’s subtree from its parent ${key(h, p)} into the root list.`,
    zh: `把以 ${keyText(to)} 为根的子树从父节点 ${key(h, p)} 上切下，放入根链表。`,
  });
  on.detach({ node: x, slot: 1 }).highlight({ nodes: [x] });
  h = {
    ...h,
    roots: [root, x],
    nodes: new Map(h.nodes).set(x, { ...nodeOf(h, x), parent: null }).set(p, {
      ...nodeOf(h, p),
      children: nodeOf(h, p).children.filter((c) => c !== x),
    }),
  };

  const rk = nodeOf(h, root).key;
  const res = meldModel(h, root, x);
  h = res.heap;
  step(
    'meld',
    rk <= to
      ? {
          en: `Meld ${keyText(rk)} and ${keyText(to)}: ${keyText(rk)} ≤ ${keyText(to)}, so ${keyText(to)} becomes the leftmost child of ${keyText(rk)}.`,
          zh: `合并 ${keyText(rk)} 和 ${keyText(to)}：${keyText(rk)} ≤ ${keyText(to)}，将 ${keyText(to)} 链接为 ${keyText(rk)} 的最左孩子。`,
        }
      : {
          en: `Meld ${keyText(rk)} and ${keyText(to)}: ${keyText(to)} < ${keyText(rk)}, so ${keyText(rk)} becomes the leftmost child of ${keyText(to)}, the new root.`,
          zh: `合并 ${keyText(rk)} 和 ${keyText(to)}：${keyText(to)} < ${keyText(rk)}，将 ${keyText(rk)} 链接为 ${keyText(to)} 的最左孩子，${keyText(to)} 成为新的根。`,
        },
  );
  on.compare({ a: root, b: x });
  on.setChild({ parent: res.winner, child: res.loser, slot: 0 });
  on.pointer({ name: 'x', node: null });
  if (res.winner !== root) on.pointer({ name: 'min', node: res.winner });
  return { ...s, heap: h };
}
