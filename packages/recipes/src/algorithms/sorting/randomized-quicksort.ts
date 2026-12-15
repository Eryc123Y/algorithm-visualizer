/**
 * Randomized quicksort, as in CLRS: RANDOMIZED-PARTITION first swaps a
 * value drawn uniformly from a[p..r] into a[r], then partitions around it
 * as PARTITION does. No input makes it slow every time: its expected
 * running time is O(n lg n) on every input. The seed in the input fixes
 * the draws, so a run can be shown again.
 */
import { defineAlgorithm } from '../../algorithm.ts';
import { seedField, seededRandom } from '../../random.ts';
import { SAMPLE, SortInput } from './input.ts';
import { recordQuicksort } from './quicksort.ts';

export const randomizedQuicksort = defineAlgorithm({
  id: 'randomized-quicksort',
  title: { en: 'Randomized quicksort', zh: '随机化快速排序' },
  topic: 'sorting',
  summary: {
    en: 'Quicksort with a pivot drawn uniformly from each part, so that its expected time is O(n lg n) on every input.',
    zh: '从每一部分中均匀随机地选主元的快速排序，对任何输入的期望运行时间都是 O(n lg n)。',
  },
  input: SortInput.extend({ seed: seedField }),
  main: 'values',
  examples: [
    // Seed 7 draws the median, 5, as the first pivot.
    { ...SAMPLE, seed: 7 },
    // Sorted input, PARTITION's worst case, splits evenly with seed 6.
    { values: [1, 2, 3, 4, 5, 6, 7, 8], seed: 6 },
  ],
  code: {
    pseudocode: `
      RANDOMIZED-QUICKSORT(a, p, r)
          if p < r  // @single
              q = RANDOMIZED-PARTITION(a, p, r)
              RANDOMIZED-QUICKSORT(a, p, q - 1)
              RANDOMIZED-QUICKSORT(a, q + 1, r)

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
      import random

      def randomized_quicksort(a, p, r):
          if p < r:  # @single
              q = randomized_partition(a, p, r)
              randomized_quicksort(a, p, q - 1)
              randomized_quicksort(a, q + 1, r)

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
    cpp: `
      int partition(vector<double>& a, int p, int r) {
          double x = a[r];  // @pivot
          int i = p - 1;
          for (int j = p; j < r; j++) {
              if (a[j] <= x) {  // @compare
                  i++;
                  swap(a[i], a[j]);  // @swap
              }
          }
          swap(a[i + 1], a[r]);  // @place
          return i + 1;
      }

      int randomizedPartition(vector<double>& a, int p, int r) {
          static mt19937 rng(random_device{}());
          int k = uniform_int_distribution<int>(p, r)(rng);
          swap(a[r], a[k]);  // @random
          return partition(a, p, r);
      }

      void randomizedQuicksort(vector<double>& a, int p, int r) {
          if (p < r) {  // @single
              int q = randomizedPartition(a, p, r);
              randomizedQuicksort(a, p, q - 1);
              randomizedQuicksort(a, q + 1, r);
          }
      }
    `,
    java: `
      static int partition(double[] a, int p, int r) {
          double x = a[r];  // @pivot
          int i = p - 1;
          for (int j = p; j < r; j++) {
              if (a[j] <= x) {  // @compare
                  i++;
                  double temp = a[i];  // @swap
                  a[i] = a[j];
                  a[j] = temp;
              }
          }
          double temp = a[i + 1];  // @place
          a[i + 1] = a[r];
          a[r] = temp;
          return i + 1;
      }

      static int randomizedPartition(double[] a, int p, int r) {
          int k = p + new Random().nextInt(r - p + 1);
          double temp = a[r];  // @random
          a[r] = a[k];
          a[k] = temp;
          return partition(a, p, r);
      }

      static void randomizedQuicksort(double[] a, int p, int r) {
          if (p < r) {  // @single
              int q = randomizedPartition(a, p, r);
              randomizedQuicksort(a, p, q - 1);
              randomizedQuicksort(a, q + 1, r);
          }
      }
    `,
    javascript: `
      function partition(a, p, r) {
          const x = a[r];  // @pivot
          let i = p - 1;
          for (let j = p; j < r; j++) {
              if (a[j] <= x) {  // @compare
                  i++;
                  [a[i], a[j]] = [a[j], a[i]];  // @swap
              }
          }
          [a[i + 1], a[r]] = [a[r], a[i + 1]];  // @place
          return i + 1;
      }

      function randomizedPartition(a, p, r) {
          const k = p + Math.floor(Math.random() * (r - p + 1));
          [a[r], a[k]] = [a[k], a[r]];  // @random
          return partition(a, p, r);
      }

      function randomizedQuicksort(a, p, r) {
          if (p < r) {  // @single
              const q = randomizedPartition(a, p, r);
              randomizedQuicksort(a, p, q - 1);
              randomizedQuicksort(a, q + 1, r);
          }
      }
    `,
  },
  run: ({ values, seed }, trace) =>
    recordQuicksort(values, trace, seededRandom(seed)),
});
