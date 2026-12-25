/**
 * LUP decomposition (CLRS 28.1): a permutation P, a unit lower-triangular
 * L and an upper-triangular U with PA = LU, computed in place in A with
 * partial pivoting. Column by column, the entry of largest absolute value
 * at or below the diagonal becomes the pivot, its row is exchanged into
 * place (and π records it), the entries below the pivot are divided by it
 * to give a column of L, and the lower-right block is updated to its
 * Schur complement. With a right-hand side b, forward and back
 * substitution then solve Ax = b.
 *
 * Entries are exact fractions, so a zero pivot is never a rounding
 * artefact; the result is det A, an integer.
 */
import { z } from 'zod';

import { defineAlgorithm } from '../../algorithm.ts';
import { parseIn } from '../../notation/error.ts';
import type { Handle } from '../../recorder.ts';
import type { Trace } from '../../trace.ts';
import { parseList } from '../../notation/list.ts';
import { MAX_ENTRY, matrixField, type Matrix } from '../foundations/matrix.ts';
import {
  compareAbs,
  div,
  fromInt,
  isZero,
  mul,
  show,
  sub,
  type Rational,
} from './rational.ts';

const EXAMPLE: Matrix = [
  [2, 0, 2, 1],
  [3, 3, 4, -2],
  [5, 5, 4, 2],
  [-1, -2, 3, -1],
];

const Entry = z.int().min(-MAX_ENTRY).max(MAX_ENTRY);

const VECTOR_FORM = 'numbers separated by spaces or commas, e.g. "1 2 3 4"';

const Vector = z.union([
  z
    .string()
    .transform((s, ctx) =>
      parseIn(
        s,
        ctx,
        (t) => parseList(t, 'number', Entry),
        `Write b as ${VECTOR_FORM}.`,
      ),
    )
    .pipe(z.array(Entry)),
  z.array(Entry),
]);

const ordinal = (k: number) => String(k + 1);

/** `y1 … y3`, or `y1` alone. */
const span = (v: string, from: number, to: number) =>
  from === to ? `${v}${from}` : `${v}${from} … ${v}${to}`;

export const lup = defineAlgorithm({
  id: 'lup-decomposition',
  title: { en: 'LUP decomposition', zh: 'LUP 分解' },
  topic: 'math',
  summary: {
    en: 'Factors a square matrix as PA = LU by Gaussian elimination with partial pivoting, in place, and solves Ax = b by forward and back substitution when b is given.',
    zh: '用带部分主元选择的高斯消元法，原地把方阵分解为 PA = LU；给出 b 时，再用前向替换和回代求解 Ax = b。',
  },
  input: z
    .strictObject({
      a: matrixField('A', EXAMPLE),
      b: Vector.optional().describe(
        `A right-hand side, one entry per row of A, to solve Ax = b: ${VECTOR_FORM}, or an array.`,
      ),
    })
    .superRefine(({ a, b }, ctx) => {
      if (b !== undefined && b.length !== a.length)
        ctx.addIssue({
          code: 'custom',
          path: ['b'],
          message: `b must have ${a.length} entries, one per row of A, not ${b.length}`,
        });
    }),
  main: 'a',
  examples: [
    { a: EXAMPLE.map((row) => [...row]) },
    { a: EXAMPLE.map((row) => [...row]), b: [1, 2, 3, 4] },
  ],
  code: {
    pseudocode: `
      LUP-DECOMPOSITION(A, n)
          let π[1 : n] be a new array
          for i = 1 to n
              π[i] = i  // @start
          for k = 1 to n
              p = 0
              for i = k to n  // @pivot
                  if |a_ik| > p
                      p = |a_ik|
                      k' = i
              if p = 0
                  error "singular matrix"  // @singular
              exchange π[k] with π[k']  // @swap
              exchange row k of A with row k'
              for i = k + 1 to n
                  a_ik = a_ik / a_kk  // @multipliers
              for i = k + 1 to n
                  for j = k + 1 to n
                      a_ij = a_ij - a_ik a_kj  // @update
          return A and π  // @done

      LUP-SOLVE(A, π, b, n)  // A holds L below its diagonal and U on and above
          for i = 1 to n
              y_i = b_π[i] - (the sum of a_ij y_j over j < i)  // @forward
          for i = n downto 1
              x_i = (y_i - (the sum of a_ij x_j over j > i)) / a_ii  // @back
          return x
    `,
    python: `
      def lup_decomposition(a):
          n = len(a)
          pi = list(range(n))  # @start
          for k in range(n):
              kk = max(range(k, n), key=lambda i: abs(a[i][k]))  # @pivot
              if a[kk][k] == 0:
                  raise ValueError("singular matrix")  # @singular
              pi[k], pi[kk] = pi[kk], pi[k]  # @swap
              a[k], a[kk] = a[kk], a[k]
              for i in range(k + 1, n):
                  a[i][k] /= a[k][k]  # @multipliers
              for i in range(k + 1, n):
                  for j in range(k + 1, n):
                      a[i][j] -= a[i][k] * a[k][j]  # @update
          return a, pi  # @done

      def lup_solve(a, pi, b):
          n = len(a)
          y = [0] * n
          for i in range(n):
              y[i] = b[pi[i]] - sum(a[i][j] * y[j] for j in range(i))  # @forward
          x = [0] * n
          for i in reversed(range(n)):
              x[i] = (y[i] - sum(a[i][j] * x[j] for j in range(i + 1, n))) / a[i][i]  # @back
          return x
    `,
    cpp: `
      pair<vector<vector<double>>, vector<int>> lupDecomposition(vector<vector<double>> a) {
          int n = int(a.size());
          vector<int> pi(n);
          for (int i = 0; i < n; i++) {
              pi[i] = i;  // @start
          }
          for (int k = 0; k < n; k++) {
              int kk = k;
              for (int i = k; i < n; i++) {  // @pivot
                  if (abs(a[i][k]) > abs(a[kk][k])) {
                      kk = i;
                  }
              }
              if (abs(a[kk][k]) < 1e-12) {
                  throw invalid_argument("singular matrix");  // @singular
              }
              swap(pi[k], pi[kk]);  // @swap
              swap(a[k], a[kk]);
              for (int i = k + 1; i < n; i++) {
                  a[i][k] /= a[k][k];  // @multipliers
              }
              for (int i = k + 1; i < n; i++) {
                  for (int j = k + 1; j < n; j++) {
                      a[i][j] -= a[i][k] * a[k][j];  // @update
                  }
              }
          }
          return {a, pi};  // @done
      }

      vector<double> lupSolve(
          const vector<vector<double>>& a,
          const vector<int>& pi,
          const vector<double>& b
      ) {
          int n = int(a.size());
          vector<double> y(n, 0), x(n, 0);
          for (int i = 0; i < n; i++) {
              double sum = 0;
              for (int j = 0; j < i; j++) {
                  sum += a[i][j] * y[j];
              }
              y[i] = b[pi[i]] - sum;  // @forward
          }
          for (int i = n - 1; i >= 0; i--) {
              double sum = 0;
              for (int j = i + 1; j < n; j++) {
                  sum += a[i][j] * x[j];
              }
              x[i] = (y[i] - sum) / a[i][i];  // @back
          }
          return x;
      }
    `,
    java: `
      static int[] lupDecomposition(double[][] a) {
          int n = a.length;
          int[] pi = new int[n];
          for (int i = 0; i < n; i++) {
              pi[i] = i;  // @start
          }
          for (int k = 0; k < n; k++) {
              int kk = k;
              for (int i = k; i < n; i++) {  // @pivot
                  if (Math.abs(a[i][k]) > Math.abs(a[kk][k])) {
                      kk = i;
                  }
              }
              if (Math.abs(a[kk][k]) < 1e-12) {
                  throw new IllegalArgumentException("singular matrix");  // @singular
              }
              int tmpP = pi[k];  // @swap
              pi[k] = pi[kk];
              pi[kk] = tmpP;
              double[] tmpR = a[k];
              a[k] = a[kk];
              a[kk] = tmpR;
              for (int i = k + 1; i < n; i++) {
                  a[i][k] /= a[k][k];  // @multipliers
              }
              for (int i = k + 1; i < n; i++) {
                  for (int j = k + 1; j < n; j++) {
                      a[i][j] -= a[i][k] * a[k][j];  // @update
                  }
              }
          }
          return pi;  // @done
      }

      static double[] lupSolve(double[][] a, int[] pi, double[] b) {
          int n = a.length;
          double[] y = new double[n], x = new double[n];
          for (int i = 0; i < n; i++) {
              double sum = 0;
              for (int j = 0; j < i; j++) {
                  sum += a[i][j] * y[j];
              }
              y[i] = b[pi[i]] - sum;  // @forward
          }
          for (int i = n - 1; i >= 0; i--) {
              double sum = 0;
              for (int j = i + 1; j < n; j++) {
                  sum += a[i][j] * x[j];
              }
              x[i] = (y[i] - sum) / a[i][i];  // @back
          }
          return x;
      }
    `,
    javascript: `
      function lupDecomposition(a) {
          const n = a.length;
          const pi = Array.from({ length: n }, (_, i) => i);  // @start
          for (let k = 0; k < n; k++) {
              let kk = k;
              for (let i = k; i < n; i++) {  // @pivot
                  if (Math.abs(a[i][k]) > Math.abs(a[kk][k])) {
                      kk = i;
                  }
              }
              if (Math.abs(a[kk][k]) < 1e-12) {
                  throw new RangeError('singular matrix');  // @singular
              }
              [pi[k], pi[kk]] = [pi[kk], pi[k]];  // @swap
              [a[k], a[kk]] = [a[kk], a[k]];
              for (let i = k + 1; i < n; i++) {
                  a[i][k] /= a[k][k];  // @multipliers
              }
              for (let i = k + 1; i < n; i++) {
                  for (let j = k + 1; j < n; j++) {
                      a[i][j] -= a[i][k] * a[k][j];  // @update
                  }
              }
          }
          return { a, pi };  // @done
      }

      function lupSolve(a, pi, b) {
          const n = a.length;
          const y = Array(n).fill(0), x = Array(n).fill(0);
          for (let i = 0; i < n; i++) {
              let sum = 0;
              for (let j = 0; j < i; j++) {
                  sum += a[i][j] * y[j];
              }
              y[i] = b[pi[i]] - sum;  // @forward
          }
          for (let i = n - 1; i >= 0; i--) {
              let sum = 0;
              for (let j = i + 1; j < n; j++) {
                  sum += a[i][j] * x[j];
              }
              x[i] = (y[i] - sum) / a[i][i];  // @back
          }
          return x;
      }
    `,
  },
  run(input, trace) {
    const n = input.a.length;
    const a: Rational[][] = input.a.map((row) => row.map(fromInt));
    const pi = Array.from({ length: n }, (_, i) => i);
    const labels = Array.from({ length: n }, (_, i) => ordinal(i));
    const table = trace.add('A', {
      kind: 'table',
      label: 'A',
      initial: a.map((row) => row.map(show)),
      rowLabels: labels,
      columnLabels: labels,
    });
    // A table rather than an array, so its columns count from 1, as π's
    // entries do.
    const perm = trace.add('pi', {
      kind: 'table',
      place: 'side',
      label: 'π',
      initial: [pi.map((i) => i + 1)],
      rowLabels: [''],
      columnLabels: labels,
    });
    const b = input.b;
    const side =
      b === undefined
        ? undefined
        : trace.add('S', {
            kind: 'table',
            place: 'side',
            label: trace.say({ en: 'b, y and x', zh: 'b、y 和 x' }),
            initial: b.map((v) => [String(v), '', '']),
            rowLabels: labels,
            columnLabels: ['b', 'y', 'x'],
          });
    trace.step('start', {
      en: 'π starts as the identity: row i of A is row i of the input. Decompose A in place, a column at a time.',
      zh: 'π 开始时是恒等置换：A 的第 i 行就是输入的第 i 行。原地分解 A，每次处理一列。',
    });

    let swaps = 0;
    for (let k = 0; k < n; k++) {
      let kk = k;
      for (let i = k + 1; i < n; i++)
        if (compareAbs(a[i]![k]!, a[kk]![k]!) > 0) kk = i;
      const below = Array.from(
        { length: n - k },
        (_, d) => [k + d, k] as [number, number],
      );
      if (isZero(a[kk]![k]!)) {
        trace.step('singular', {
          en: `Every entry of column ${ordinal(k)} at or below the diagonal is 0, so A is singular: it has no LUP decomposition, and det A = 0.${b === undefined ? '' : ' Ax = b has no unique solution, so there is nothing to substitute.'}`,
          zh: `第 ${ordinal(k)} 列在对角线及以下的元素都是 0，所以 A 是奇异的：它没有 LUP 分解，det A = 0。${b === undefined ? '' : 'Ax = b 没有唯一解，所以不做替换求解。'}`,
        });
        table.highlight({ cells: below });
        return { results: [0] };
      }
      trace.step('pivot', {
        en: `Column ${ordinal(k)}: the entry of largest absolute value at or below the diagonal is ${show(a[kk]![k]!)}, in row ${ordinal(kk)}. It becomes the pivot${kk === k ? ', and its row is already in place' : ''}.`,
        zh: `第 ${ordinal(k)} 列：对角线及以下绝对值最大的元素是 ${show(a[kk]![k]!)}，在第 ${ordinal(kk)} 行。它成为主元${kk === k ? '，它所在的行已经就位' : ''}。`,
      });
      table.highlight({ cells: below });
      if (kk !== k) {
        trace.step('swap', {
          en: `Exchange rows ${ordinal(k)} and ${ordinal(kk)} of A, and entries ${ordinal(k)} and ${ordinal(kk)} of π, which records where each row came from.`,
          zh: `交换 A 的第 ${ordinal(k)} 行和第 ${ordinal(kk)} 行，以及 π 的第 ${ordinal(k)} 项和第 ${ordinal(kk)} 项，π 记录每一行原来在哪里。`,
        });
        [a[k], a[kk]] = [a[kk]!, a[k]!];
        [pi[k], pi[kk]] = [pi[kk]!, pi[k]!];
        swaps++;
        for (const i of [k, kk])
          a[i]!.forEach((v, j) => table.set({ cell: [i, j], value: show(v) }));
        table.highlight({
          cells: [k, kk].flatMap((i) =>
            a[i]!.map((_, j) => [i, j] as [number, number]),
          ),
        });
        perm
          .set({ cell: [0, k], value: pi[k]! + 1 })
          .set({ cell: [0, kk], value: pi[kk]! + 1 })
          .highlight({
            cells: [
              [0, k],
              [0, kk],
            ],
          });
      }
      const pivot = a[k]![k]!;
      const rest = n - k - 1;
      const uRow = Array.from(
        { length: n - k },
        (_, d) => [k, k + d] as [number, number],
      );
      if (rest === 0) {
        table.settle({ cells: uRow });
        continue;
      }
      trace.step('multipliers', {
        en: `Divide the ${rest === 1 ? 'entry' : `${rest} entries`} below the pivot by it, ${show(pivot)}: ${rest === 1 ? 'it is' : 'they are'} column ${ordinal(k)} of L. Row ${ordinal(k)} of U is the pivot's row, from the pivot on.`,
        zh: `把主元下面的 ${rest} 个元素都除以主元 ${show(pivot)}：${rest === 1 ? '它' : '它们'}就是 L 的第 ${ordinal(k)} 列。U 的第 ${ordinal(k)} 行是主元所在的行从主元开始的部分。`,
      });
      for (let i = k + 1; i < n; i++) {
        a[i]![k] = div(a[i]![k]!, pivot);
        table.set({ cell: [i, k], value: show(a[i]![k]!) });
      }
      table.settle({ cells: [...uRow, ...below.slice(1)] });
      trace.step('update', {
        en: `Subtract each multiplier times row ${ordinal(k)} of U from the row it is in: the lower-right ${rest} × ${rest} block becomes the Schur complement, still to decompose.`,
        zh: `从每一行减去它的乘数乘以 U 的第 ${ordinal(k)} 行：右下角的 ${rest} × ${rest} 块成为 Schur 补，还要继续分解。`,
      });
      for (let i = k + 1; i < n; i++)
        for (let j = k + 1; j < n; j++) {
          a[i]![j] = sub(a[i]![j]!, mul(a[i]![k]!, a[k]![j]!));
          table.set({ cell: [i, j], value: show(a[i]![j]!) });
        }
      table.highlight({
        cells: Array.from(
          { length: rest * rest },
          (_, c) =>
            [k + 1 + Math.floor(c / rest), k + 1 + (c % rest)] as [
              number,
              number,
            ],
        ),
      });
    }

    const product = a.reduce((p, row, k) => mul(p, row[k]!), fromInt(1));
    const det = swaps % 2 === 0 ? product : sub(fromInt(0), product);
    trace.step('done', {
      en: `A now holds L below the diagonal, whose 1s on the diagonal are not stored, and U on and above it: PA = LU, where row i of PA is row π[i] of the input. det A is the product of U's diagonal${swaps % 2 === 0 ? '' : `, negated since there ${swaps === 1 ? 'was 1 exchange' : `were ${swaps} exchanges`}`}: ${show(det)}.`,
      zh: `现在 A 的对角线以下是 L（它对角线上的 1 不存储），对角线及以上是 U：PA = LU，其中 PA 的第 i 行是输入的第 π[i] 行。det A 是 U 的对角线元素之积${swaps % 2 === 0 ? '' : `，因为交换了 ${swaps} 次，还要取负`}：${show(det)}。`,
    });
    if (b !== undefined && side !== undefined)
      solve(a, pi, b, trace, table, side);
    return { results: [Number(det.n)] };
  },
});

type Table = Handle<'table'>;

/** Forward substitution for y, then back substitution for x. */
function solve(
  a: readonly (readonly Rational[])[],
  pi: readonly number[],
  b: readonly number[],
  trace: Trace,
  table: Table,
  side: Table,
) {
  const n = a.length;
  const y: Rational[] = [];
  for (let i = 0; i < n; i++) {
    let v = fromInt(b[pi[i]!]!);
    for (let j = 0; j < i; j++) v = sub(v, mul(a[i]![j]!, y[j]!));
    y.push(v);
    trace.step('forward', {
      en: `Forward substitution: y${ordinal(i)} is b${ordinal(pi[i]!)}, the entry π[${ordinal(i)}] picks${i === 0 ? '' : `, less row ${ordinal(i)} of L times ${span('y', 1, i)}`}: ${show(v)}.`,
      zh: `前向替换：y${ordinal(i)} 是 π[${ordinal(i)}] 选出的 b${ordinal(pi[i]!)}${i === 0 ? '' : `，减去 L 的第 ${ordinal(i)} 行与 ${span('y', 1, i)} 的乘积`}：${show(v)}。`,
    });
    side
      .set({ cell: [i, 1], value: show(v) })
      .highlight({ cells: [[pi[i]!, 0]] });
    if (i > 0)
      table.highlight({
        cells: Array.from({ length: i }, (_, j) => [i, j] as [number, number]),
      });
  }
  const x: Rational[] = Array.from({ length: n }, () => fromInt(0));
  for (let i = n - 1; i >= 0; i--) {
    let v = y[i]!;
    for (let j = i + 1; j < n; j++) v = sub(v, mul(a[i]![j]!, x[j]!));
    x[i] = div(v, a[i]![i]!);
    trace.step('back', {
      en: `Back substitution: x${ordinal(i)} is y${ordinal(i)}${i === n - 1 ? '' : `, less the rest of row ${ordinal(i)} of U times ${span('x', i + 2, n)}`}, divided by u${ordinal(i)}${ordinal(i)} = ${show(a[i]![i]!)}: ${show(x[i]!)}.${i === 0 ? ' x solves Ax = b.' : ''}`,
      zh: `回代：x${ordinal(i)} 是 y${ordinal(i)}${i === n - 1 ? '' : `，减去 U 的第 ${ordinal(i)} 行其余部分与 ${span('x', i + 2, n)} 的乘积`}，再除以 u${ordinal(i)}${ordinal(i)} = ${show(a[i]![i]!)}：${show(x[i]!)}。${i === 0 ? 'x 就是 Ax = b 的解。' : ''}`,
    });
    side.set({ cell: [i, 2], value: show(x[i]!) });
    table.highlight({
      cells: Array.from(
        { length: n - i },
        (_, d) => [i, i + d] as [number, number],
      ),
    });
  }
}
