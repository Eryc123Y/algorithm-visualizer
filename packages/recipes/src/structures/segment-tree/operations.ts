/**
 * Segment tree operations (`query`, `update`) recorded step by step on a
 * binary `tree` handle alongside the underlying `array` `A`.
 *
 * Every node carries its range annotation (`[lo,hi]` or `[lo]`) from the first
 * step via `afterFirstStep`. Traversal edges use `markEdge` (`selected` /
 * `rejected`), covered segments use clearable `group` marks, and `A`
 * highlights the active query range or updated cell. Stale edge and group
 * marks from an earlier operation in a sequence are cleared on the first step
 * of the next operation.
 */
import type { Handle } from '../../recorder.ts';
import type { Applied, Sides } from '../../structure.ts';
import { afterFirstStep, type Trace } from '../../trace.ts';
import {
  nodeOf,
  rangeNote,
  rangeText,
  withUpdatedValue,
  type SegTreeState,
} from './model.ts';
import { assertSafeInt, checkedAdd } from './notation.ts';

export type On = Handle<'tree'>;

const indicesIn = (lo: number, hi: number): number[] =>
  Array.from({ length: hi - lo + 1 }, (_, k) => lo + k);

/** Clears pointers an earlier operation may have left behind. */
export function clearPointers(on: On, sides: Sides): void {
  on.pointer({ name: 'v', node: null });
  const A = sides['A'] as Handle<'array'> | undefined;
  A?.pointer({ name: 'idx', index: null });
}

/**
 * Ensures range annotations exist on every node and clears edge and covered-
 * node group marks left by a previous operation on the first step of the
 * current operation.
 */
function prepareTrace(s: SegTreeState, trace: Trace, on: On): Trace {
  return afterFirstStep(trace, () => {
    for (const id of s.markedEdges) on.markEdge({ node: id, mark: null });
    for (const id of s.coveredNodes) on.group({ node: id, group: null });
    for (const [id, n] of s.nodes)
      on.annotate({ node: id, text: rangeNote(n.lo, n.hi) });
  });
}

/** Validates a 0-based closed query range `[l, r]` against array length `n`. */
function checkRange(l: number, r: number, n: number): void {
  if (!Number.isInteger(l) || !Number.isInteger(r))
    throw new RangeError(
      `Query bounds must be integers, not [${String(l)}, ${String(r)}]`,
    );
  if (l < 0 || l >= n)
    throw new RangeError(
      `Left bound l = ${l} is out of range for an array of length ${n} (0 to ${n - 1})`,
    );
  if (r < 0 || r >= n)
    throw new RangeError(
      `Right bound r = ${r} is out of range for an array of length ${n} (0 to ${n - 1})`,
    );
  if (l > r)
    throw new RangeError(
      `Invalid query range [${l}, ${r}]: l must be at most r`,
    );
}

/** Validates a 0-based index and safe-integer replacement value for point update. */
function checkUpdate(index: number, value: number, n: number): void {
  if (!Number.isInteger(index) || index < 0 || index >= n)
    throw new RangeError(
      `Index ${index} is out of range for an array of length ${n} (0 to ${n - 1})`,
    );
  assertSafeInt(value, 'Update value');
}

/** Computes the range sum over `[l, r]` by decomposing into covered segments. */
export function query(
  s: SegTreeState,
  l: number,
  r: number,
  trace: Trace,
  on: On,
  sides: Sides,
): Applied<SegTreeState> {
  const n = s.values.length;
  checkRange(l, r, n);
  const A = sides['A'] as Handle<'array'> | undefined;
  const marked = prepareTrace(s, trace, on);
  const markedEdges = new Set<string>();
  const covered: string[] = [];
  const queryIndices = indicesIn(l, r);

  function visit(id: string): number {
    const node = nodeOf(s, id);
    const { lo, hi, sum, parent, left, right } = node;
    const span = rangeText(lo, hi);
    const target = rangeText(l, r);

    if (r < lo || hi < l) {
      marked.step(
        'disjoint',
        {
          en: `Node ${span} is disjoint from ${target}: contribute 0.`,
          zh: `节点 ${span} 与查询区间 ${target} 不相交：贡献 0。`,
        },
        { vars: { lo, hi, l, r } },
      );
      if (parent !== null) {
        on.markEdge({ node: id, mark: 'rejected' });
        markedEdges.add(id);
      }
      on.pointer({ name: 'v', node: id }).highlight({ nodes: [id] });
      A?.highlight({ indices: queryIndices });
      return 0;
    }

    if (l <= lo && hi <= r) {
      covered.push(id);
      const isRoot = parent === null;
      marked.step(
        'covered',
        isRoot
          ? {
              en: `Root ${span} lies completely inside ${target}: take sum ${sum}. Range sum of ${target} is ${sum}.`,
              zh: `根节点 ${span} 完全包含在 ${target} 内：直接取区间和 ${sum}。区间 ${target} 的和为 ${sum}。`,
            }
          : {
              en: `Node ${span} lies completely inside ${target}: take sum ${sum} without descending.`,
              zh: `节点 ${span} 完全包含在 ${target} 内：直接取区间和 ${sum}，不再向下递归。`,
            },
        { vars: { lo, hi, sum } },
      );
      if (!isRoot) {
        on.markEdge({ node: id, mark: 'selected' });
        markedEdges.add(id);
      }
      on.pointer({ name: 'v', node: isRoot ? null : id })
        .group({ node: id, group: 0 })
        .highlight({ nodes: [id] });
      A?.highlight({ indices: indicesIn(lo, hi) });
      return sum;
    }

    const mid = (lo + hi) >> 1;
    marked.step(
      'descend',
      {
        en: `Node ${span} partially overlaps ${target}: split at ${mid} into ${rangeText(lo, mid)} and ${rangeText(mid + 1, hi)}.`,
        zh: `节点 ${span} 与 ${target} 部分重叠：在中点 ${mid} 处拆分为 ${rangeText(lo, mid)} 和 ${rangeText(mid + 1, hi)}。`,
      },
      { vars: { lo, hi, mid } },
    );
    if (parent !== null) {
      on.markEdge({ node: id, mark: 'selected' });
      markedEdges.add(id);
    }
    on.pointer({ name: 'v', node: id }).highlight({ nodes: [id] });
    A?.highlight({ indices: indicesIn(Math.max(lo, l), Math.min(hi, r)) });

    const leftSum = visit(left!);
    const rightSum = visit(right!);
    const total = checkedAdd(leftSum, rightSum);
    const isRoot = parent === null;
    marked.step(
      'combine',
      isRoot
        ? {
            en: `Combine ${span}: ${leftSum} + ${rightSum} = ${total}. Range sum of ${target} is ${total}.`,
            zh: `合并 ${span}：${leftSum} + ${rightSum} = ${total}。区间 ${target} 的和为 ${total}。`,
          }
        : {
            en: `Combine ${span}: ${leftSum} + ${rightSum} = ${total}.`,
            zh: `合并 ${span}：${leftSum} + ${rightSum} = ${total}。`,
          },
      { vars: { lo, hi, left: leftSum, right: rightSum, total } },
    );
    on.pointer({ name: 'v', node: isRoot ? null : id }).highlight({
      nodes: isRoot ? [id, ...covered] : [id, left!, right!],
    });
    A?.highlight({
      indices: isRoot
        ? queryIndices
        : indicesIn(Math.max(lo, l), Math.min(hi, r)),
    });
    return total;
  }

  const total = visit(s.root);
  return {
    state: { ...s, markedEdges, coveredNodes: new Set(covered) },
    result: total,
  };
}

/** Assigns `A[index] = value` and recomputes sums along the root-to-leaf path. */
export function update(
  s: SegTreeState,
  index: number,
  value: number,
  trace: Trace,
  on: On,
  sides: Sides,
): Applied<SegTreeState> {
  const n = s.values.length;
  checkUpdate(index, value, n);
  const A = sides['A'] as Handle<'array'> | undefined;
  const marked = prepareTrace(s, trace, on);
  const markedEdges = new Set<string>();
  const oldValue = s.values[index]!;

  function descend(id: string): number {
    const node = nodeOf(s, id);
    const { lo, hi, parent, left, right } = node;
    const span = rangeText(lo, hi);
    const isRoot = parent === null;

    if (lo === hi) {
      marked.step(
        'leaf',
        {
          en: `Reached leaf ${span}: assign A[${index}] from ${oldValue} to ${value}.`,
          zh: `到达叶子 ${span}：将 A[${index}] 从 ${oldValue} 更新为 ${value}。`,
        },
        { vars: { idx: index, val: value } },
      );
      if (!isRoot) {
        on.markEdge({ node: id, mark: 'selected' });
        markedEdges.add(id);
      }
      on.pointer({ name: 'v', node: isRoot ? null : id })
        .setValue({ node: id, value })
        .highlight({ nodes: [id] });
      A?.pointer({ name: 'idx', index: isRoot ? null : index })
        .set({ index, value })
        .highlight({ indices: [index] });
      return value;
    }

    const mid = (lo + hi) >> 1;
    const goLeft = index <= mid;
    marked.step(
      'descend',
      goLeft
        ? {
            en: `At ${span}, index ${index} ≤ ${mid}: go left to ${rangeText(lo, mid)}.`,
            zh: `在 ${span}，下标 ${index} ≤ ${mid}：向左进入 ${rangeText(lo, mid)}。`,
          }
        : {
            en: `At ${span}, index ${index} > ${mid}: go right to ${rangeText(mid + 1, hi)}.`,
            zh: `在 ${span}，下标 ${index} > ${mid}：向右进入 ${rangeText(mid + 1, hi)}。`,
          },
      { vars: { lo, hi, mid, idx: index } },
    );
    if (!isRoot) {
      on.markEdge({ node: id, mark: 'selected' });
      markedEdges.add(id);
    }
    on.pointer({ name: 'v', node: id }).highlight({ nodes: [id] });
    A?.pointer({ name: 'idx', index }).highlight({ indices: [index] });

    const leftSum = goLeft ? descend(left!) : nodeOf(s, left!).sum;
    const rightSum = goLeft ? nodeOf(s, right!).sum : descend(right!);
    const newSum = checkedAdd(leftSum, rightSum);
    marked.step(
      'pull',
      {
        en: `Recompute ${span}: ${leftSum} + ${rightSum} = ${newSum}.`,
        zh: `回溯更新 ${span}：${leftSum} + ${rightSum} = ${newSum}。`,
      },
      { vars: { lo, hi, sum: newSum } },
    );
    on.pointer({ name: 'v', node: isRoot ? null : id })
      .setValue({ node: id, value: newSum })
      .highlight({ nodes: [id, left!, right!] });
    if (isRoot) A?.pointer({ name: 'idx', index: null });
    A?.highlight({ indices: [index] });
    return newSum;
  }

  descend(s.root);
  return {
    state: withUpdatedValue(s, index, value, markedEdges),
    result: null,
  };
}
