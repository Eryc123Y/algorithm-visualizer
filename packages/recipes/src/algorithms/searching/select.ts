/**
 * Selection in worst-case linear time, as in CLRS (the median of
 * medians): split a[p..r] into groups of five, sort each group and take
 * its median, take the median x of those medians, partition around x, and
 * search only the side that holds the answer. The pivot always has at
 * least about 3n/10 values on each side, so no input makes it slow.
 *
 * The array is the main structure; the medians of the groups sit in an
 * array beside it, and the call stack names what each call looks for. A
 * part of five values or fewer is sorted directly, and so are the medians,
 * which are never more than five here: that is SELECT's base case.
 */
import { defineAlgorithm } from '../../algorithm.ts';
import { callStack } from '../../call-stack.ts';
import type { Handle } from '../../recorder.ts';
import { partitioner } from '../sorting/partition.ts';
import { lowerMedian, ordinal, selectInput } from './randomized-select.ts';

/** At most 25 values, so that the medians of a call fit one group. */
export const MAX_SELECT_VALUES = 25;

const GROUP = 5;

export const select = defineAlgorithm({
  id: 'select',
  title: { en: 'Select (median of medians)', zh: '选择（中位数的中位数）' },
  topic: 'searching',
  summary: {
    en: 'Finds the i-th smallest value in worst-case linear time: partitions around the median of the medians of groups of five, and searches only the side that holds it.',
    zh: '在最坏情况线性时间内找出第 i 小的值：以每五个一组的中位数的中位数为主元划分，只在包含它的那一边继续找。',
  },
  input: selectInput(MAX_SELECT_VALUES),
  main: 'values',
  examples: [
    {
      values: [12, 4, 30, 7, 19, 25, 1, 16, 9, 22, 3, 28, 14, 11, 6, 20],
      i: 10,
    },
  ],
  code: {
    pseudocode: `
      SELECT(a, p, r, i)
          if r - p + 1 ≤ 5
              sort a[p..r] with insertion sort  // @small
              return a[p + i - 1]
          for each group of 5 values of a[p..r], the last perhaps shorter
              sort the group, and add its median to the list m  // @group
          x = SELECT(m, 0, m.length - 1, ⌊(m.length + 1) / 2⌋)  // @medians
          exchange a[r] with the first group's median equal to x  // @move
          q = PARTITION(a, p, r)
          k = q - p + 1
          if i == k  // @rank
              return a[q]  // @found
          elseif i < k
              return SELECT(a, p, q - 1, i)
          else return SELECT(a, q + 1, r, i - k)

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
      def select(a, p, r, i):
          if r - p + 1 <= 5:
              a[p:r + 1] = sorted(a[p:r + 1])  # @small
              return a[p + i - 1]
          m = []
          for s in range(p, r + 1, 5):
              e = min(s + 4, r)
              a[s:e + 1] = sorted(a[s:e + 1])
              m.append((a[(s + e) // 2], (s + e) // 2))  # @group
          medians = [v for v, _ in m]
          x = select(medians, 0, len(m) - 1, (len(m) + 1) // 2)  # @medians
          t = next(t for v, t in m if v == x)
          a[t], a[r] = a[r], a[t]  # @move
          q = partition(a, p, r)
          k = q - p + 1
          if i == k:  # @rank
              return a[q]  # @found
          if i < k:
              return select(a, p, q - 1, i)
          return select(a, q + 1, r, i - k)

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

      double select(vector<double>& a, int p, int r, int i) {
          if (i < 1 || i > r - p + 1) {
              throw out_of_range("invalid rank");
          }
          if (r - p + 1 <= 5) {
              sort(a.begin() + p, a.begin() + r + 1); // @small
              return a[p + i - 1];
          }
          int n = (r - p + 5) / 5;
          vector<double> medians(n);
          vector<int> positions(n);
          for (int h = 0; h < n; h++) {
              int s = p + 5 * h;
              int e = min(s + 4, r);
              sort(a.begin() + s, a.begin() + e + 1);
              positions[h] = (s + e) / 2;
              medians[h] = a[positions[h]]; // @group
          }
          double x = select(medians, 0, n - 1, (n + 1) / 2); // @medians
          int h = 0;
          while (a[positions[h]] != x) {
              h++;
          }
          int t = positions[h];
          swap(a[t], a[r]); // @move
          int q = partition(a, p, r);
          int k = q - p + 1;
          if (i == k) { // @rank
              return a[q]; // @found
          }
          if (i < k) {
              return select(a, p, q - 1, i);
          }
          return select(a, q + 1, r, i - k);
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

      static double select(double[] a, int p, int r, int i) {
          if (i < 1 || i > r - p + 1) {
              throw new IllegalArgumentException("invalid rank");
          }
          if (r - p + 1 <= 5) {
              Arrays.sort(a, p, r + 1); // @small
              return a[p + i - 1];
          }
          int n = (r - p + 5) / 5;
          double[] medians = new double[n];
          int[] positions = new int[n];
          for (int h = 0; h < n; h++) {
              int s = p + 5 * h;
              int e = Math.min(s + 4, r);
              Arrays.sort(a, s, e + 1);
              positions[h] = (s + e) / 2;
              medians[h] = a[positions[h]]; // @group
          }
          double x = select(medians, 0, n - 1, (n + 1) / 2); // @medians
          int h = 0;
          while (a[positions[h]] != x) {
              h++;
          }
          int t = positions[h];
          double tmp = a[t]; a[t] = a[r]; a[r] = tmp; // @move
          int q = partition(a, p, r);
          int k = q - p + 1;
          if (i == k) { // @rank
              return a[q]; // @found
          }
          if (i < k) {
              return select(a, p, q - 1, i);
          }
          return select(a, q + 1, r, i - k);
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

      function select(a, p, r, i) {
          if (i < 1 || i > r - p + 1) {
              throw new RangeError("invalid rank");
          }
          if (r - p + 1 <= 5) {
              a.splice(p, r - p + 1, ...a.slice(p, r + 1).sort((u, v) => u - v)); // @small
              return a[p + i - 1];
          }
          const n = Math.ceil((r - p + 1) / 5);
          const medians = [];
          const positions = [];
          for (let h = 0; h < n; h++) {
              const s = p + 5 * h;
              const e = Math.min(s + 4, r);
              a.splice(s, e - s + 1, ...a.slice(s, e + 1).sort((u, v) => u - v));
              positions[h] = Math.floor((s + e) / 2);
              medians[h] = a[positions[h]]; // @group
          }
          const x = select(medians, 0, n - 1, Math.ceil(n / 2)); // @medians
          let h = 0;
          while (a[positions[h]] !== x) {
              h++;
          }
          const t = positions[h];
          [a[t], a[r]] = [a[r], a[t]]; // @move
          const q = partition(a, p, r);
          const k = q - p + 1;
          if (i === k) { // @rank
              return a[q]; // @found
          }
          if (i < k) {
              return select(a, p, q - 1, i);
          }
          return select(a, q + 1, r, i - k);
      }
    `,
  },
  run({ values, i: rank }, outer) {
    const a = [...values];
    const n = a.length;
    const arr = outer.add('a', { kind: 'array', initial: [...values] });
    const groups = Math.ceil(n / GROUP);
    const medians =
      n > GROUP
        ? outer.add('m', {
            kind: 'array',
            label: outer.say({
              en: 'm: the medians of the groups',
              zh: 'm：各组的中位数',
            }),
            place: 'side',
            initial: Array.from({ length: groups }, () => ''),
          })
        : undefined;
    const calls = callStack(outer);
    const { trace } = calls;
    const partition = partitioner(a, arr, calls, undefined, false);
    const target = rank ?? lowerMedian(n);
    const sortRange = (lo: number, hi: number) => sortIn(a, arr, lo, hi);

    let [p, r, i] = [0, n - 1, target];
    for (;;) {
      const call = trace.say({
        en: `${ordinal(i)} smallest of a[${p}..${r}]`,
        zh: `a[${p}..${r}] 中第 ${i} 小`,
      });
      const size = r - p + 1;
      if (size <= GROUP) {
        const answer = [...a.slice(p, r + 1)].sort((x, y) => x - y)[i - 1]!;
        trace.step(
          'small',
          {
            en: `a[${p}..${r}] has ${size === 1 ? 'one value' : `${size} values`}: sort ${size === 1 ? 'it' : 'them'} and take the ${ordinal(i)}, ${answer}. It is the answer, the ${ordinal(target)} smallest.`,
            zh: `a[${p}..${r}] 只有 ${size} 个值：排序后取第 ${i} 个，${answer}。它就是答案，第 ${target} 小的值。`,
          },
          { vars: { p, r, i } },
        );
        calls.push(`call-${p}-${r}`, call);
        sortRange(p, r);
        arr
          .settle({ index: p + i - 1 })
          .pointer({ name: 'answer', index: p + i - 1 });
        break;
      }

      const m: { value: number; at: number }[] = [];
      for (let s = p, g = 0; s <= r; s += GROUP, g++) {
        const e = Math.min(s + GROUP - 1, r);
        const mid = Math.floor((s + e) / 2);
        const group = a.slice(s, e + 1).sort((x, y) => x - y);
        trace.step(
          'group',
          {
            en: `Sort the group a[${s}..${e}]: [${group.join(', ')}]. Its median is ${group[mid - s]}.`,
            zh: `排序这一组 a[${s}..${e}]：[${group.join(', ')}]。它的中位数是 ${group[mid - s]}。`,
          },
          { vars: { p, r } },
        );
        sortRange(s, e);
        m.push({ value: a[mid]!, at: mid });
        if (g === 0) {
          calls.push(`call-${p}-${r}`, call);
          for (let c = 0; c < groups; c++)
            medians!.set({ index: c, value: '' });
        }
        arr.highlight({ indices: range(s, e) });
        arr.pointer({ name: 'median', index: mid });
        medians!.set({ index: g, value: a[mid]! }).highlight({ indices: [g] });
      }

      const sorted = [...m].sort((x, y) => x.value - y.value);
      const x = sorted[lowerMedian(m.length) - 1]!.value;
      // The first group whose median is x, as Python's next() finds it.
      const pick = m.find((g) => g.value === x)!;
      trace.step(
        'medians',
        {
          en: `The medians, sorted, are [${sorted.map((x) => x.value).join(', ')}]: their median, ${pick.value}, is the pivot x.`,
          zh: `排好序的中位数是 [${sorted.map((x) => x.value).join(', ')}]：它们的中位数 ${pick.value} 就是主元 x。`,
        },
        { vars: { p, r } },
      );
      arr.pointer({ name: 'median', index: null });
      sorted.forEach((x, c) => medians!.set({ index: c, value: x.value }));
      medians!.highlight({ indices: [lowerMedian(m.length) - 1] });

      trace.step(
        'move',
        pick.at === r
          ? {
              en: `x = ${pick.value} is already last, in a[${r}].`,
              zh: `x = ${pick.value} 已经在最后，在 a[${r}]。`,
            }
          : {
              en: `Swap x = ${pick.value} from a[${pick.at}] into a[${r}], so that PARTITION takes it as the pivot.`,
              zh: `把 x = ${pick.value} 从 a[${pick.at}] 交换到 a[${r}]，让 PARTITION 以它为主元。`,
            },
        { vars: { p, r } },
      );
      if (pick.at !== r) {
        arr.swap({ i: pick.at, j: r });
        [a[pick.at], a[r]] = [a[r]!, a[pick.at]!];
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
      arr.highlight({ indices: range(lo, hi) });
      if (left) r = q - 1;
      else [p, i] = [q + 1, i - k];
    }
    calls.close();
  },
});

const range = (lo: number, hi: number) =>
  Array.from({ length: hi - lo + 1 }, (_, t) => lo + t);

/** Sorts a[lo..hi] by insertion sort, recording each swap. */
function sortIn(
  a: number[],
  arr: Handle<'array'>,
  lo: number,
  hi: number,
): void {
  for (let j = lo + 1; j <= hi; j++)
    for (let t = j; t > lo && a[t - 1]! > a[t]!; t--) {
      arr.swap({ i: t - 1, j: t });
      [a[t - 1], a[t]] = [a[t]!, a[t - 1]!];
    }
}
