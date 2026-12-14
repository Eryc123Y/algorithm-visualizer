/**
 * Fenwick tree operations (`prefix-sum`, `update`, `range-sum`) recorded step
 * by step on the 1-based `array` `BIT` alongside auxiliary `array` `A` and
 * side `table` `bits` (showing 1-based index, binary form, `i & -i`, and
 * covered range).
 */
import type { Cell } from '@algomotion/spec';

import type { Handle } from '../../recorder.ts';
import type { Applied, Sides } from '../../structure.ts';
import type { Trace } from '../../trace.ts';
import {
  assertSafeInt,
  checkedAdd,
  checkedSub,
} from '../segment-tree/notation.ts';
import {
  coveredRange,
  formatBinary,
  lowbit,
  withPointAdd,
  type FenwickState,
} from './model.ts';

export type On = Handle<'array'>;

const indicesIn = (lo: number, hi: number): number[] =>
  Array.from({ length: hi - lo + 1 }, (_, k) => lo + k);

const rowCells = (row: number): Cell[] => [
  [row, 0],
  [row, 1],
  [row, 2],
];

/** Clears pointers and side-table marks between operations in a sequence. */
export function clearMarks(on: On, sides: Sides): void {
  on.pointer({ name: 'i', index: null });
  const A = sides['A'] as Handle<'array'> | undefined;
  A?.pointer({ name: 'i', index: null });
  const bits = sides['bits'] as Handle<'table'> | undefined;
  bits?.resetMarks();
}

function checkIndex(index: number, n: number, name = 'index'): void {
  if (!Number.isInteger(index) || index < 1 || index > n)
    throw new RangeError(
      `${name} ${index} is out of range for a Fenwick tree of length ${n} (1 to ${n})`,
    );
}

function checkRange(l: number, r: number, n: number): void {
  checkIndex(l, n, 'l');
  checkIndex(r, n, 'r');
  if (l > r)
    throw new RangeError(`Invalid range [${l}, ${r}]: l must be at most r`);
}

/** Computes the 1-based prefix sum of elements `1..index`. */
export function prefixSum(
  s: FenwickState,
  index: number,
  trace: Trace,
  on: On,
  sides: Sides,
): Applied<FenwickState> {
  const n = s.values.length;
  checkIndex(index, n);
  const A = sides['A'] as Handle<'array'> | undefined;
  const bits = sides['bits'] as Handle<'table'> | undefined;
  const width = Math.max(1, n.toString(2).length);
  const visited: number[] = [];
  let total = 0;

  for (let i = index; i > 0;) {
    const lb = lowbit(i);
    const [lo, hi] = coveredRange(i);
    const bin = formatBinary(i, width);
    const val = s.bit[i]!;
    const next = i - lb;
    total = checkedAdd(total, val);
    visited.push(i);
    trace.step(
      'step',
      {
        en: `At i = ${i} (${bin}₂, lowbit ${lb}, covers [${lo}, ${hi}]): add BIT[${i}] = ${val} to get ${total}, then step to ${i} - ${lb} = ${next}.`,
        zh: `在 i = ${i}（二进制 ${bin}，最低位 ${lb}，覆盖 [${lo}, ${hi}]）：加上 BIT[${i}] = ${val} 得 ${total}，再跳到 ${i} - ${lb} = ${next}。`,
      },
      { vars: { i, lowbit: lb, total } },
    );
    on.pointer({ name: 'i', index: i }).highlight({ indices: [i] });
    A?.highlight({ indices: indicesIn(lo - 1, hi - 1) });
    bits
      ?.highlight({ cells: rowCells(i - 1) })
      .settle({ cells: rowCells(i - 1) });
    i = next;
  }

  trace.step(
    'done',
    {
      en: `i reached 0: prefix sum of [1, ${index}] is ${total}.`,
      zh: `i 到达 0：前缀 [1, ${index}] 的和为 ${total}。`,
    },
    { vars: { i: 0, total } },
  );
  on.pointer({ name: 'i', index: null }).highlight({ indices: visited });
  A?.highlight({ indices: indicesIn(0, index - 1) });

  return { state: s, result: total };
}

/** Adds `delta` to 1-based position `index` (`A[index - 1]`) and its BIT ancestors. */
export function update(
  s: FenwickState,
  index: number,
  delta: number,
  trace: Trace,
  on: On,
  sides: Sides,
): Applied<FenwickState> {
  const n = s.values.length;
  checkIndex(index, n);
  assertSafeInt(delta, 'Delta');

  const A = sides['A'] as Handle<'array'> | undefined;
  const bits = sides['bits'] as Handle<'table'> | undefined;
  const width = Math.max(1, n.toString(2).length);
  const oldA = s.values[index - 1]!;
  const newA = checkedAdd(oldA, delta);
  const nextState = withPointAdd(s, index, delta);
  const sign = delta >= 0 ? `+ ${delta}` : `- ${Math.abs(delta)}`;

  trace.step(
    'start',
    {
      en: `Add ${delta} at position ${index}: A[${index - 1}] changes from ${oldA} to ${newA}.`,
      zh: `在第 ${index} 个位置加上 ${delta}：A[${index - 1}] 从 ${oldA} 变为 ${newA}。`,
    },
    { vars: { i: index, delta } },
  );
  on.pointer({ name: 'i', index });
  A?.set({ index: index - 1, value: newA }).highlight({ indices: [index - 1] });

  const touched: number[] = [];

  for (let i = index; i <= n;) {
    const lb = lowbit(i);
    const [lo, hi] = coveredRange(i);
    const bin = formatBinary(i, width);
    const oldBit = s.bit[i]!;
    const newBit = nextState.bit[i]!;
    const next = i + lb;
    touched.push(i);
    trace.step(
      'step',
      {
        en: `At i = ${i} (${bin}₂, lowbit ${lb}, covers [${lo}, ${hi}]): BIT[${i}] becomes ${oldBit} ${sign} = ${newBit}, then jump to ${i} + ${lb} = ${next}.`,
        zh: `在 i = ${i}（二进制 ${bin}，最低位 ${lb}，覆盖 [${lo}, ${hi}]）：BIT[${i}] 更新为 ${oldBit} ${sign} = ${newBit}，再跳到 ${i} + ${lb} = ${next}。`,
      },
      { vars: { i, lowbit: lb, next } },
    );
    on.pointer({ name: 'i', index: i })
      .set({ index: i, value: newBit })
      .highlight({ indices: [i] });
    A?.highlight({ indices: [index - 1] });
    bits
      ?.highlight({ cells: rowCells(i - 1) })
      .settle({ cells: rowCells(i - 1) });
    i = next;
  }

  trace.step(
    'done',
    {
      en: `Next index exceeds ${n}: updated BIT at ${touched.join(', ')}.`,
      zh: `下一个下标超过 ${n}：已完成 BIT 位置 ${touched.join('、')} 的更新。`,
    },
    { vars: { n } },
  );
  on.pointer({ name: 'i', index: null }).highlight({ indices: touched });
  A?.highlight({ indices: [index - 1] });

  return { state: nextState, result: null };
}

/** Computes the 1-based closed range sum `[l, r]` via `prefixSum(r) - prefixSum(l - 1)`. */
export function rangeSum(
  s: FenwickState,
  l: number,
  r: number,
  trace: Trace,
  on: On,
  sides: Sides,
): Applied<FenwickState> {
  const n = s.values.length;
  checkRange(l, r, n);
  const A = sides['A'] as Handle<'array'> | undefined;
  const bits = sides['bits'] as Handle<'table'> | undefined;
  const width = Math.max(1, n.toString(2).length);

  let right = 0;
  const rightVisited: number[] = [];
  for (let i = r; i > 0;) {
    const lb = lowbit(i);
    const [lo, hi] = coveredRange(i);
    const bin = formatBinary(i, width);
    const val = s.bit[i]!;
    const next = i - lb;
    right = checkedAdd(right, val);
    rightVisited.push(i);
    trace.step(
      'prefix-r',
      {
        en: `Prefix [1, ${r}], i = ${i} (${bin}₂, lowbit ${lb}, [${lo}, ${hi}]): add BIT[${i}] = ${val}, right = ${right}, next = ${next}.`,
        zh: `计算前缀 [1, ${r}]，i = ${i}（二进制 ${bin}，最低位 ${lb}，[${lo}, ${hi}]）：加上 BIT[${i}] = ${val}，右前缀和为 ${right}，下一步到 ${next}。`,
      },
      { vars: { i, right } },
    );
    on.pointer({ name: 'i', index: i }).highlight({ indices: [i] });
    A?.highlight({ indices: indicesIn(lo - 1, hi - 1) });
    bits
      ?.highlight({ cells: rowCells(i - 1) })
      .settle({ cells: rowCells(i - 1) });
    i = next;
  }

  let left = 0;
  const leftVisited: number[] = [];
  if (l === 1) {
    trace.step(
      'prefix-l',
      {
        en: `Left bound is 1, so prefix [1, 0] is empty: left = 0.`,
        zh: `左端点为 1，左侧前缀 [1, 0] 为空：左前缀和为 0。`,
      },
      { vars: { l, left: 0 } },
    );
    on.pointer({ name: 'i', index: 0 }).highlight({ indices: [0] });
    bits?.resetMarks();
  } else {
    let firstLeft = true;
    for (let i = l - 1; i > 0;) {
      const lb = lowbit(i);
      const [lo, hi] = coveredRange(i);
      const bin = formatBinary(i, width);
      const val = s.bit[i]!;
      const next = i - lb;
      left = checkedAdd(left, val);
      leftVisited.push(i);
      trace.step(
        'prefix-l',
        {
          en: `Prefix [1, ${l - 1}], i = ${i} (${bin}₂, lowbit ${lb}, [${lo}, ${hi}]): add BIT[${i}] = ${val}, left = ${left}, next = ${next}.`,
          zh: `计算前缀 [1, ${l - 1}]，i = ${i}（二进制 ${bin}，最低位 ${lb}，[${lo}, ${hi}]）：加上 BIT[${i}] = ${val}，左前缀和为 ${left}，下一步到 ${next}。`,
        },
        { vars: { i, left } },
      );
      if (firstLeft) {
        bits?.resetMarks();
        firstLeft = false;
      }
      on.pointer({ name: 'i', index: i }).highlight({ indices: [i] });
      A?.highlight({ indices: indicesIn(lo - 1, hi - 1) });
      bits
        ?.highlight({ cells: rowCells(i - 1) })
        .settle({ cells: rowCells(i - 1) });
      i = next;
    }
  }

  const total = checkedSub(right, left);
  const touched = [...new Set([...rightVisited, ...leftVisited])];
  trace.step(
    'subtract',
    {
      en: `Subtract prefixes: ${right} - ${left} = ${total}. Range sum of [${l}, ${r}] is ${total}.`,
      zh: `前缀相减：${right} - ${left} = ${total}。区间 [${l}, ${r}] 的和为 ${total}。`,
    },
    { vars: { right, left, total } },
  );
  on.pointer({ name: 'i', index: null }).highlight({ indices: touched });
  A?.highlight({ indices: indicesIn(l - 1, r - 1) });
  bits?.resetMarks();
  if (touched.length > 0)
    bits?.settle({ cells: touched.flatMap((idx) => rowCells(idx - 1)) });

  return { state: s, result: total };
}
