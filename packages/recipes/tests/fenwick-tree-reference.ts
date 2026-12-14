/**
 * Independent naive-array reference implementation for 1-based Fenwick trees
 * (Binary Indexed Trees), plus drawn-state verification helpers.
 */
import type { ArrayState } from '@algomotion/core';

import {
  assertSafeInt,
  checkedAdd,
  checkedSub,
} from '../src/structures/segment-tree/notation.ts';

export class RefFenwickTree {
  readonly values: number[];

  constructor(initial: readonly number[]) {
    this.values = initial.map((v, i) =>
      assertSafeInt(v, `Value at index ${i}`),
    );
  }

  /** 1-based prefix sum of elements `1..index`. */
  prefixSum(index: number): number {
    let total = 0;
    for (let i = 0; i < index; i++) total = checkedAdd(total, this.values[i]!);
    return total;
  }

  /** 1-based point add at `index`. */
  update(index: number, delta: number): void {
    this.values[index - 1] = checkedAdd(this.values[index - 1]!, delta);
  }

  /** 1-based closed range sum `[l, r]`. */
  rangeSum(l: number, r: number): number {
    return checkedSub(this.prefixSum(r), this.prefixSum(l - 1));
  }

  /** Independently computed expected `BIT` array (`'-'` at 0, sums at `1..n`). */
  expectedBit(): (string | number)[] {
    const n = this.values.length;
    const bit: (string | number)[] = ['-'];
    for (let i = 1; i <= n; i++) {
      const lb = i & -i;
      let sum = 0;
      for (let k = i - lb + 1; k <= i; k++)
        sum = checkedAdd(sum, this.values[k - 1]!);
      bit.push(sum);
    }
    return bit;
  }
}

/** Extracts drawn `BIT` cell values from an `ArrayState`. */
export const drawnBit = (
  state: ArrayState,
): readonly (string | number | boolean | null)[] =>
  state.data.map((e) => e.value);

/** Verifies every BIT cell against the independent range-sum definition. */
export function fenwickProblems(
  bitState: ArrayState,
  expectedValues: readonly number[],
): string[] {
  const problems: string[] = [];
  const ref = new RefFenwickTree(expectedValues);
  const expected = ref.expectedBit();
  const actual = drawnBit(bitState);
  if (actual.length !== expected.length) {
    problems.push(`BIT length ${actual.length}, expected ${expected.length}`);
    return problems;
  }
  for (let i = 0; i < expected.length; i++) {
    if (actual[i] !== expected[i])
      problems.push(
        `BIT[${i}] is ${String(actual[i])}, expected ${String(expected[i])}`,
      );
  }
  return problems;
}
