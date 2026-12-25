/**
 * Euclid's algorithm and its extended form (CLRS 31.2). EUCLID(a, b)
 * rests on gcd(a, b) = gcd(b, a mod b) and stops when b is 0.
 * EXTENDED-EUCLID also returns integers x and y with d = ax + by: from the
 * call below, which gives d = bx' + (a mod b)y', it takes x = y' and
 * y = x' − ⌊a/b⌋y'.
 *
 * Each call is a row of a table, as in CLRS's figure of the extended
 * algorithm: a, b and ⌊a/b⌋ are written on the way down, d, x and y on the
 * way back up.
 */
import { z } from 'zod';

import { defineAlgorithm } from '../../algorithm.ts';
import { thousands } from './thousands.ts';

/**
 * Largest operand: at most 44 rows of calls, base included, for F43 and
 * F44, the largest neighbouring Fibonacci numbers allowed.
 */
export const MAX_EUCLID = 1_000_000_000;

const Operand = z
  .int()
  .min(0)
  .max(MAX_EUCLID)
  .describe(`A whole number from 0 to ${thousands(MAX_EUCLID)}.`);

const Input = z
  .strictObject({ a: Operand, b: Operand })
  .refine(({ a, b }) => a > 0 || b > 0, {
    message: 'gcd(0, 0) is not defined: give a or b greater than 0',
    path: ['b'],
  });

const minus = (x: number) => (x < 0 ? `−${-x}` : String(x));

/** A number in brackets when it is negative, for a sum. */
const paren = (x: number) => (x < 0 ? `(${minus(x)})` : String(x));

/** The calls EUCLID makes from (a, b), the last one with b = 0. */
export function calls(a: number, b: number): [number, number][] {
  const out: [number, number][] = [[a, b]];
  while (out.at(-1)![1] !== 0) {
    const [x, y] = out.at(-1)!;
    out.push([y, x % y]);
  }
  return out;
}

export const euclid = defineAlgorithm({
  id: 'euclid',
  title: { en: 'Euclid’s algorithm', zh: '欧几里得算法' },
  topic: 'math',
  summary: {
    en: 'Finds the greatest common divisor of two whole numbers by replacing (a, b) with (b, a mod b) until b is 0.',
    zh: '求两个整数的最大公约数：反复把 (a, b) 换成 (b, a mod b)，直到 b 为 0。',
  },
  input: Input,
  examples: [{ a: 30, b: 21 }],
  code: {
    pseudocode: `
      EUCLID(a, b)
          if b = 0
              return a  // @base
          return EUCLID(b, a mod b)  // @call
    `,
    python: `
      def euclid(a, b):
          if b == 0:
              return a  # @base
          return euclid(b, a % b)  # @call
    `,
    cpp: `
      long long euclid(long long a, long long b) {
          if (b == 0) {
              return a;  // @base
          }
          return euclid(b, a % b);  // @call
      }
    `,
    java: `
      static long euclid(long a, long b) {
          if (b == 0) {
              return a;  // @base
          }
          return euclid(b, a % b);  // @call
      }
    `,
    javascript: `
      function euclid(a, b) {
          if (b === 0) {
              return a;  // @base
          }
          return euclid(b, a % b);  // @call
      }
    `,
  },
  run(input, trace) {
    const rows = calls(input.a, input.b);
    const table = trace.add('calls', {
      kind: 'table',
      label: trace.say({ en: 'Calls', zh: '调用' }),
      initial: rows.map(() => ['', '', '']),
      columnLabels: ['a', 'b', 'a mod b'],
    });
    rows.forEach(([a, b], k) => {
      if (b === 0) {
        trace.step(
          'base',
          {
            en: `EUCLID(${a}, 0): b is 0, so the answer is a: gcd(${input.a}, ${input.b}) = ${a}.`,
            zh: `EUCLID(${a}, 0)：b 为 0，所以答案是 a：gcd(${input.a}, ${input.b}) = ${a}。`,
          },
          { vars: { a, b } },
        );
        table.set({ cell: [k, 0], value: a }).set({ cell: [k, 1], value: 0 });
        table.settle({ cells: [[k, 0]] });
        return;
      }
      trace.step(
        'call',
        {
          en: `EUCLID(${a}, ${b}): b is not 0, so call EUCLID(${b}, ${a} mod ${b}) = EUCLID(${b}, ${a % b}), which has the same gcd.`,
          zh: `EUCLID(${a}, ${b})：b 不为 0，所以调用 EUCLID(${b}, ${a} mod ${b}) = EUCLID(${b}, ${a % b})，它的最大公约数相同。`,
        },
        { vars: { a, b } },
      );
      table
        .set({ cell: [k, 0], value: a })
        .set({ cell: [k, 1], value: b })
        .set({ cell: [k, 2], value: a % b });
    });
    return { results: [rows.at(-1)![0]] };
  },
});

export const extendedEuclid = defineAlgorithm({
  id: 'extended-euclid',
  title: { en: 'Extended Euclid', zh: '扩展欧几里得算法' },
  topic: 'math',
  summary: {
    en: 'Finds d = gcd(a, b) and integers x and y with d = ax + by, working back up from the last call of Euclid’s algorithm.',
    zh: '求 d = gcd(a, b) 以及满足 d = ax + by 的整数 x 和 y：从欧几里得算法的最后一次调用往回推。',
  },
  input: Input,
  examples: [{ a: 99, b: 78 }],
  code: {
    pseudocode: `
      EXTENDED-EUCLID(a, b)
          if b = 0
              return (a, 1, 0)  // @base
          (d', x', y') = EXTENDED-EUCLID(b, a mod b)  // @call
          (d, x, y) = (d', y', x' - ⌊a/b⌋ y')  // @return
          return (d, x, y)
    `,
    python: `
      def extended_euclid(a, b):
          if b == 0:
              return a, 1, 0  # @base
          d, x1, y1 = extended_euclid(b, a % b)  # @call
          return d, y1, x1 - (a // b) * y1  # @return
    `,
    cpp: `
      tuple<long long, long long, long long> extendedEuclid(long long a, long long b) {
          if (b == 0) {
              return {a, 1, 0};  // @base
          }
          auto [d, x1, y1] = extendedEuclid(b, a % b);  // @call
          return {d, y1, x1 - (a / b) * y1};  // @return
      }
    `,
    java: `
      static long[] extendedEuclid(long a, long b) {
          if (b == 0) {
              return new long[]{a, 1, 0};  // @base
          }
          long[] next = extendedEuclid(b, a % b);  // @call
          return new long[]{next[0], next[2], next[1] - (a / b) * next[2]};  // @return
      }
    `,
    javascript: `
      function extendedEuclid(a, b) {
          if (b === 0) {
              return [a, 1, 0];  // @base
          }
          const [d, x1, y1] = extendedEuclid(b, a % b);  // @call
          return [d, y1, x1 - Math.floor(a / b) * y1];  // @return
      }
    `,
  },
  run(input, trace) {
    const rows = calls(input.a, input.b);
    const table = trace.add('calls', {
      kind: 'table',
      label: trace.say({ en: 'Calls', zh: '调用' }),
      initial: rows.map(() => ['', '', '', '', '', '']),
      columnLabels: ['a', 'b', '⌊a/b⌋', 'd', 'x', 'y'],
    });
    rows.forEach(([a, b], k) => {
      if (b === 0) return;
      trace.step(
        'call',
        {
          en: `EXTENDED-EUCLID(${a}, ${b}): b is not 0, so call EXTENDED-EUCLID(${b}, ${a} mod ${b}) = EXTENDED-EUCLID(${b}, ${a % b}), keeping ⌊${a}/${b}⌋ = ${Math.floor(a / b)} for the way back.`,
          zh: `EXTENDED-EUCLID(${a}, ${b})：b 不为 0，所以调用 EXTENDED-EUCLID(${b}, ${a} mod ${b}) = EXTENDED-EUCLID(${b}, ${a % b})，并记下 ⌊${a}/${b}⌋ = ${Math.floor(a / b)} 供返回时使用。`,
        },
        { vars: { a, b } },
      );
      table
        .set({ cell: [k, 0], value: a })
        .set({ cell: [k, 1], value: b })
        .set({ cell: [k, 2], value: Math.floor(a / b) });
    });
    const last = rows.length - 1;
    const d = rows[last]![0];
    trace.step(
      'base',
      {
        en: `EXTENDED-EUCLID(${d}, 0): b is 0, so return (d, x, y) = (${d}, 1, 0), since ${d} = ${d} · 1 + 0 · 0.`,
        zh: `EXTENDED-EUCLID(${d}, 0)：b 为 0，所以返回 (d, x, y) = (${d}, 1, 0)，因为 ${d} = ${d} · 1 + 0 · 0。`,
      },
      { vars: { a: d, b: 0 } },
    );
    table
      .set({ cell: [last, 0], value: d })
      .set({ cell: [last, 1], value: 0 })
      .set({ cell: [last, 3], value: d })
      .set({ cell: [last, 4], value: 1 })
      .set({ cell: [last, 5], value: 0 });
    let [x, y] = [1, 0];
    for (let k = last - 1; k >= 0; k--) {
      const [a, b] = rows[k]!;
      const q = Math.floor(a / b);
      const [xp, yp] = [x, y];
      [x, y] = [yp, xp - q * yp];
      trace.step(
        'return',
        {
          en: `Back in EXTENDED-EUCLID(${a}, ${b}): the call below gave x' = ${minus(xp)} and y' = ${minus(yp)}, so x = y' = ${minus(x)} and y = x' − ${q} · y' = ${minus(y)}: ${d} = ${a} · ${paren(x)} + ${b} · ${paren(y)}.`,
          zh: `回到 EXTENDED-EUCLID(${a}, ${b})：下一层调用给出 x' = ${minus(xp)}，y' = ${minus(yp)}，所以 x = y' = ${minus(x)}，y = x' − ${q} · y' = ${minus(y)}：${d} = ${a} · ${paren(x)} + ${b} · ${paren(y)}。`,
        },
        { vars: { a, b } },
      );
      table
        .set({ cell: [k, 3], value: d })
        .set({ cell: [k, 4], value: x })
        .set({ cell: [k, 5], value: y })
        .depend({
          cell: [k, 5],
          // From x' and y' below; ⌊a/b⌋ is in the narration, as an arrow
          // from it would run through d and x.
          on: [
            [k + 1, 4],
            [k + 1, 5],
          ],
        });
    }
    // The answer, in the first row: on the last return step, or on the
    // base step when b was 0 from the start.
    table.settle({
      cells: [
        [0, 3],
        [0, 4],
        [0, 5],
      ],
    });
    return { results: [d, x, y] };
  },
});
