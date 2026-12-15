/**
 * Randomized selection, as in CLRS: to find the i-th smallest value of
 * a[p..r], partition around a random pivot, which lands at position q, the
 * k-th smallest with k = q − p + 1; if i = k the pivot is the answer,
 * otherwise only the side that holds it is searched, for the i-th or the
 * (i − k)-th smallest. Its expected time is linear on every input.
 *
 * The partition steps are those of randomized quicksort; the call stack
 * beside the array names the rank each call looks for and where. The seed
 * in the input fixes the draws, so a run can be shown again.
 */
import { z } from 'zod';

import { defineAlgorithm } from '../../algorithm.ts';
import { callStack } from '../../call-stack.ts';
import { seedField, seededRandom } from '../../random.ts';
import { listField } from '../../notation/schema.ts';
import { MAX_VALUES } from '../sorting/input.ts';
import { partitioner } from '../sorting/partition.ts';

/** 1st, 2nd, 3rd, 4th, …, 11th, 12th, 13th, 21st. */
export const ordinal = (n: number): string => {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const suffix = teen ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${suffix}`;
};

/** The lower median's rank, the default i. */
export const lowerMedian = (n: number): number => Math.floor((n + 1) / 2);

/** The input of the selection modules: values, at most `max`, and a rank. */
export const selectInput = (max: number) =>
  z
    .strictObject({
      values: listField(
        z
          .array(z.number())
          .min(1)
          .max(max)
          .describe('The numbers to select from, e.g. [5, 3, 8, 1, 9, 2, 7].'),
        'number',
      ),
      i: z
        .int()
        .min(1)
        .optional()
        .describe(
          'The rank to find, from 1 for the smallest to n for the largest; the lower median by default.',
        ),
    })
    .superRefine(({ values, i }, ctx) => {
      if (i !== undefined && i > values.length)
        ctx.addIssue({
          code: 'custom',
          path: ['i'],
          message: `i must be at most n = ${values.length}, the number of values, not ${i}`,
        });
    });

const PARTITION_CODE = {
  pseudocode: `
      RANDOMIZED-PARTITION(a, p, r)
          k = RANDOM(p, r)
          exchange a[r] with a[k]  // @random
          return PARTITION(a, p, r)

      PARTITION(a, p, r)
          x = a[r]  // @pivot
          i = p - 1
          for j = p to r - 1
              if a[j] ≤ x  // @compare
                  i = i + 1
                  exchange a[i] with a[j]  // @swap
          exchange a[i + 1] with a[r]  // @place
          return i + 1
  `,
  python: `
      def randomized_partition(a, p, r):
          k = random.randint(p, r)
          a[r], a[k] = a[k], a[r]  # @random
          return partition(a, p, r)

      def partition(a, p, r):
          x = a[r]  # @pivot
          i = p - 1
          for j in range(p, r):
              if a[j] <= x:  # @compare
                  i += 1
                  a[i], a[j] = a[j], a[i]  # @swap
          a[i + 1], a[r] = a[r], a[i + 1]  # @place
          return i + 1
  `,
};

export const randomizedSelect = defineAlgorithm({
  id: 'randomized-select',
  title: { en: 'Randomized select', zh: '随机化选择' },
  topic: 'searching',
  summary: {
    en: 'Finds the i-th smallest value by partitioning around a random pivot and searching only the side that holds it, in expected linear time.',
    zh: '找出第 i 小的值：围绕随机主元划分，只在包含它的那一边继续找，期望时间是线性的。',
  },
  input: selectInput(MAX_VALUES).extend({ seed: seedField }),
  main: 'values',
  examples: [
    { values: [5, 3, 8, 1, 9, 2, 7], i: 3, seed: 2 },
    { values: [12, 4, 30, 7, 19, 25, 1, 16, 9], i: 5, seed: 2 },
  ],
  code: {
    pseudocode: `
      RANDOMIZED-SELECT(a, p, r, i)
          if p == r
              return a[p]  // @single
          q = RANDOMIZED-PARTITION(a, p, r)
          k = q - p + 1
          if i == k  // @rank
              return a[q]  // @found
          elseif i < k
              return RANDOMIZED-SELECT(a, p, q - 1, i)
          else return RANDOMIZED-SELECT(a, q + 1, r, i - k)
${PARTITION_CODE.pseudocode}`,
    python: `
      import random

      def randomized_select(a, p, r, i):
          if p == r:
              return a[p]  # @single
          q = randomized_partition(a, p, r)
          k = q - p + 1
          if i == k:  # @rank
              return a[q]  # @found
          if i < k:
              return randomized_select(a, p, q - 1, i)
          return randomized_select(a, q + 1, r, i - k)
${PARTITION_CODE.python}`,
    cpp: `
      int partition(vector<double>& a, int p, int r) {
          double x = a[r]; // @pivot
          int i = p - 1;
          for (int j = p; j < r; j++) {
              if (a[j] <= x) { // @compare
                  i++;
                  swap(a[i], a[j]); // @swap
              }
          }
          swap(a[i + 1], a[r]); // @place
          return i + 1;
      }

      double randomizedSelect(vector<double>& a, int p, int r, int i) {
          if (i < 1 || i > r - p + 1) {
              throw out_of_range("invalid rank");
          }
          if (p == r) {
              return a[p]; // @single
          }
          static mt19937 rng(random_device{}());
          int t = uniform_int_distribution<int>(p, r)(rng);
          swap(a[r], a[t]); // @random
          int q = partition(a, p, r);
          int k = q - p + 1;
          if (i == k) { // @rank
              return a[q]; // @found
          }
          if (i < k) {
              return randomizedSelect(a, p, q - 1, i);
          }
          return randomizedSelect(a, q + 1, r, i - k);
      }
    `,
    java: `
      static int partition(double[] a, int p, int r) {
          double x = a[r]; // @pivot
          int i = p - 1;
          for (int j = p; j < r; j++) {
              if (a[j] <= x) { // @compare
                  i++;
                  double tmp = a[i]; a[i] = a[j]; a[j] = tmp; // @swap
              }
          }
          double tmp = a[i + 1]; a[i + 1] = a[r]; a[r] = tmp; // @place
          return i + 1;
      }

      static double randomizedSelect(double[] a, int p, int r, int i) {
          if (i < 1 || i > r - p + 1) {
              throw new IllegalArgumentException("invalid rank");
          }
          if (p == r) {
              return a[p]; // @single
          }
          int t = p + new Random().nextInt(r - p + 1);
          double tmp = a[r]; a[r] = a[t]; a[t] = tmp; // @random
          int q = partition(a, p, r);
          int k = q - p + 1;
          if (i == k) { // @rank
              return a[q]; // @found
          }
          if (i < k) {
              return randomizedSelect(a, p, q - 1, i);
          }
          return randomizedSelect(a, q + 1, r, i - k);
      }
    `,
    javascript: `
      function partition(a, p, r) {
          const x = a[r]; // @pivot
          let i = p - 1;
          for (let j = p; j < r; j++) {
              if (a[j] <= x) { // @compare
                  i++;
                  [a[i], a[j]] = [a[j], a[i]]; // @swap
              }
          }
          [a[i + 1], a[r]] = [a[r], a[i + 1]]; // @place
          return i + 1;
      }

      function randomizedSelect(a, p, r, i) {
          if (i < 1 || i > r - p + 1) {
              throw new RangeError("invalid rank");
          }
          if (p === r) {
              return a[p]; // @single
          }
          const t = p + Math.floor(Math.random() * (r - p + 1));
          [a[r], a[t]] = [a[t], a[r]]; // @random
          const q = partition(a, p, r);
          const k = q - p + 1;
          if (i === k) { // @rank
              return a[q]; // @found
          }
          if (i < k) {
              return randomizedSelect(a, p, q - 1, i);
          }
          return randomizedSelect(a, q + 1, r, i - k);
      }
    `,
  },
  run({ values, i: rank, seed }, outer) {
    const a = [...values];
    const n = a.length;
    const arr = outer.add('a', { kind: 'array', initial: [...values] });
    const calls = callStack(outer);
    const { trace } = calls;
    const partition = partitioner(a, arr, calls, seededRandom(seed));
    const target = rank ?? lowerMedian(n);

    let [p, r, i] = [0, n - 1, target];
    for (;;) {
      const call = trace.say({
        en: `${ordinal(i)} smallest of a[${p}..${r}]`,
        zh: `a[${p}..${r}] 中第 ${i} 小`,
      });
      if (p === r) {
        trace.step(
          'single',
          {
            en: `a[${p}] = ${a[p]} is the only value left: it is the answer, the ${ordinal(target)} smallest.`,
            zh: `a[${p}] = ${a[p]} 是剩下的唯一一个值：它就是答案，第 ${target} 小的值。`,
          },
          { vars: { p, r, i } },
        );
        calls.push(`call-${p}-${r}`, call);
        arr.settle({ index: p }).pointer({ name: 'answer', index: p });
        break;
      }
      const q = partition(p, r, call);
      const k = q - p + 1;
      if (i === k) {
        trace.step(
          'found',
          {
            en: `The pivot ${a[q]} is the ${ordinal(k)} smallest of a[${p}..${r}], the one wanted: it is the answer, the ${ordinal(target)} smallest.`,
            zh: `主元 ${a[q]} 是 a[${p}..${r}] 中第 ${k} 小的，正是要找的：它就是答案，第 ${target} 小的值。`,
          },
          { vars: { p, r, i, k, q } },
        );
        arr.pointer({ name: 'answer', index: q });
        break;
      }
      const left = i < k;
      trace.step(
        'rank',
        left
          ? {
              en: `The pivot ${a[q]} is the ${ordinal(k)} smallest of a[${p}..${r}], but the ${ordinal(i)} is wanted: it lies to the left, in a[${p}..${q - 1}].`,
              zh: `主元 ${a[q]} 是 a[${p}..${r}] 中第 ${k} 小的，但要找的是第 ${i} 小：它在左边的 a[${p}..${q - 1}] 中。`,
            }
          : {
              en: `The pivot ${a[q]} is the ${ordinal(k)} smallest of a[${p}..${r}], but the ${ordinal(i)} is wanted: it is the ${ordinal(i - k)} smallest of a[${q + 1}..${r}], to the right.`,
              zh: `主元 ${a[q]} 是 a[${p}..${r}] 中第 ${k} 小的，但要找的是第 ${i} 小：它是右边 a[${q + 1}..${r}] 中第 ${i - k} 小的。`,
            },
        { vars: { p, r, i, k, q } },
      );
      const [lo, hi] = left ? [p, q - 1] : [q + 1, r];
      arr.highlight({
        indices: Array.from({ length: hi - lo + 1 }, (_, t) => lo + t),
      });
      if (left) r = q - 1;
      else [p, i] = [q + 1, i - k];
    }
    calls.close();
  },
});
