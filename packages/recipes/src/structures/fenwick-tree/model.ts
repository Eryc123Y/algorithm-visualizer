/**
 * Pure immutable model for a 1-based Fenwick tree (Binary Indexed Tree) over
 * an array of `n` safe integers (`1 <= n <= MAX_SIZE`).
 *
 * `bit` has length `n + 1`: index `0` is the unused sentinel (`0` in the
 * model, rendered as `'-'` in the array figure), and each cell `bit[i]` for
 * `1 <= i <= n` stores the sum of 1-based range `[i - lowbit(i) + 1, i]`,
 * corresponding to 0-based `values[i - lowbit(i) .. i - 1]`.
 */
import { MAX_SIZE } from '../../structure.ts';
import { assertSafeInt, checkedAdd } from '../segment-tree/notation.ts';

export interface FenwickState {
  readonly values: readonly number[];
  /** Length `n + 1`; index 0 is the unused sentinel. */
  readonly bit: readonly number[];
}

/** Isolates the lowest set bit of a positive 32-bit integer (`i & -i`). */
export const lowbit = (i: number): number => i & -i;

/** Formats `i` in binary padded to `width` bits. */
export const formatBinary = (i: number, width: number): string =>
  i.toString(2).padStart(width, '0');

/** 1-based closed range `[lo, hi]` covered by `BIT[i]`. */
export const coveredRange = (i: number): readonly [number, number] => [
  i - lowbit(i) + 1,
  i,
];

/** Concise range label for a side-table cell. */
export const rangeCell = (lo: number, hi: number): string =>
  lo === hi ? `[${lo}]` : `[${lo},${hi}]`;

/** Builds an immutable Fenwick tree from `values` in O(n) time. */
export function buildFenwick(values: readonly number[]): FenwickState {
  if (values.length === 0)
    throw new RangeError('A Fenwick tree needs at least 1 value');
  if (values.length > MAX_SIZE)
    throw new RangeError(
      `A Fenwick tree holds at most ${MAX_SIZE} values, not ${values.length}`,
    );
  for (let i = 0; i < values.length; i++) {
    assertSafeInt(values[i]!, `Value at index ${i}`);
  }
  const n = values.length;
  const copy = [...values];
  const bit = new Array<number>(n + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    bit[i] = checkedAdd(bit[i]!, copy[i - 1]!);
    const parent = i + lowbit(i);
    if (parent <= n) bit[parent] = checkedAdd(bit[parent]!, bit[i]!);
  }
  return { values: copy, bit };
}

/** Returns a new state after adding `delta` at 1-based position `index`. */
export function withPointAdd(
  s: FenwickState,
  index: number,
  delta: number,
): FenwickState {
  assertSafeInt(delta, 'Delta');
  const n = s.values.length;
  const values = s.values.map((v, k) =>
    k === index - 1 ? checkedAdd(v, delta) : v,
  );
  const bit = [...s.bit];
  for (let i = index; i <= n; i += lowbit(i))
    bit[i] = checkedAdd(bit[i]!, delta);
  return { values, bit };
}

/** Builds the rows `[binary, lowbit, coveredRange]` for indices `1..n`. */
export function bitTableRows(n: number): (string | number)[][] {
  const width = Math.max(1, n.toString(2).length);
  return Array.from({ length: n }, (_, k) => {
    const i = k + 1;
    const lb = lowbit(i);
    const [lo, hi] = coveredRange(i);
    return [formatBinary(i, width), lb, rangeCell(lo, hi)];
  });
}

/** Returns the underlying array values, which rebuild the exact same BIT. */
export const describeFenwick = (s: FenwickState): number[] => [...s.values];
