/**
 * Longest common subsequence, as LCS-LENGTH in CLRS (ADR 0023): c[i][j] is
 * the length of an LCS of the first i characters of a and the first j of
 * b. Each cell comes from the diagonal when the characters match, and
 * from the better of above and left otherwise; arrows show which, in
 * place of CLRS's table of arrows. LCS-READ then walks back from the
 * corner, as PRINT-LCS does, and settles the matched cells of one longest
 * common subsequence.
 */
import type { Cell } from '@algomotion/spec';

import { defineAlgorithm } from '../../algorithm.ts';
import { TwoStrings } from './strings.ts';

export const lcs = defineAlgorithm({
  id: 'lcs',
  title: { en: 'Longest common subsequence', zh: '最长公共子序列' },
  topic: 'dynamic-programming',
  summary: {
    en: 'Fills a table of the longest common subsequence of every pair of prefixes of two strings, then traces one back from the corner.',
    zh: '填一张表：两个字符串每一对前缀的最长公共子序列的长度，再从右下角回溯出一个子序列。',
  },
  input: TwoStrings,
  examples: [{ first: 'ABCBDAB', second: 'BDCABA' }],
  code: {
    pseudocode: `
      LCS-LENGTH(a, b, m, n)
          let c[0 : m, 0 : n] be a new table
          for i = 0 to m
              c[i][0] = 0
          for j = 0 to n
              c[0][j] = 0
          for i = 1 to m
              for j = 1 to n
                  if a[i - 1] == b[j - 1]
                      c[i][j] = c[i - 1][j - 1] + 1  // @match
                  else c[i][j] = max(c[i - 1][j], c[i][j - 1])  // @best
          return c  // @done

      LCS-READ(c, a, b, m, n)
          s = an empty string
          i = m
          j = n
          while i > 0 and j > 0  // @trace
              if a[i - 1] == b[j - 1]
                  s = a[i - 1] followed by s
                  i = i - 1
                  j = j - 1
              elseif c[i - 1][j] ≥ c[i][j - 1]
                  i = i - 1
              else j = j - 1
          return s
    `,
    python: `
      def lcs_length(a, b):
          m, n = len(a), len(b)
          c = [[0] * (n + 1) for _ in range(m + 1)]
          for i in range(1, m + 1):
              for j in range(1, n + 1):
                  if a[i - 1] == b[j - 1]:
                      c[i][j] = c[i - 1][j - 1] + 1  # @match
                  else:
                      c[i][j] = max(c[i - 1][j], c[i][j - 1])  # @best
          return c  # @done

      def lcs_read(c, a, b):
          s, i, j = '', len(a), len(b)
          while i > 0 and j > 0:  # @trace
              if a[i - 1] == b[j - 1]:
                  s = a[i - 1] + s
                  i, j = i - 1, j - 1
              elif c[i - 1][j] >= c[i][j - 1]:
                  i -= 1
              else:
                  j -= 1
          return s
    `,
    cpp: `
      vector<vector<int>> lcsLength(const u32string& a, const u32string& b) {
          int m = int(a.size()), n = int(b.size());
          vector<vector<int>> c(m + 1, vector<int>(n + 1, 0));
          for (int i = 1; i <= m; i++) {
              for (int j = 1; j <= n; j++) {
                  if (a[i - 1] == b[j - 1]) {
                      c[i][j] = c[i - 1][j - 1] + 1;  // @match
                  } else {
                      c[i][j] = max(c[i - 1][j], c[i][j - 1]);  // @best
                  }
              }
          }
          return c;  // @done
      }

      u32string lcsRead(const vector<vector<int>>& c, const u32string& a, const u32string& b) {
          u32string s;
          int i = int(a.size()), j = int(b.size());
          while (i > 0 && j > 0) {  // @trace
              if (a[i - 1] == b[j - 1]) {
                  s.insert(s.begin(), a[i - 1]);
                  i--;
                  j--;
              } else if (c[i - 1][j] >= c[i][j - 1]) {
                  i--;
              } else {
                  j--;
              }
          }
          return s;
      }
    `,
    java: `
      static int[][] lcsLength(String first, String second) {
          int[] a = first.codePoints().toArray(), b = second.codePoints().toArray();
          int m = a.length, n = b.length;
          int[][] c = new int[m + 1][n + 1];
          for (int i = 1; i <= m; i++) {
              for (int j = 1; j <= n; j++) {
                  if (a[i - 1] == b[j - 1]) {
                      c[i][j] = c[i - 1][j - 1] + 1;  // @match
                  } else {
                      c[i][j] = Math.max(c[i - 1][j], c[i][j - 1]);  // @best
                  }
              }
          }
          return c;  // @done
      }

      static String lcsRead(int[][] c, String first, String second) {
          int[] a = first.codePoints().toArray(), b = second.codePoints().toArray();
          StringBuilder out = new StringBuilder();
          int i = a.length, j = b.length;
          while (i > 0 && j > 0) {  // @trace
              if (a[i - 1] == b[j - 1]) {
                  out.insert(0, new String(new int[]{a[i - 1]}, 0, 1));
                  i--;
                  j--;
              } else if (c[i - 1][j] >= c[i][j - 1]) {
                  i--;
              } else {
                  j--;
              }
          }
          return out.toString();
      }
    `,
    javascript: `
      function lcsLength(first, second) {
          const a = [...first], b = [...second];
          const m = a.length, n = b.length;
          const c = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
          for (let i = 1; i <= m; i++) {
              for (let j = 1; j <= n; j++) {
                  if (a[i - 1] === b[j - 1]) {
                      c[i][j] = c[i - 1][j - 1] + 1;  // @match
                  } else {
                      c[i][j] = Math.max(c[i - 1][j], c[i][j - 1]);  // @best
                  }
              }
          }
          return c;  // @done
      }

      function lcsRead(c, first, second) {
          const a = [...first], b = [...second];
          let s = '', i = a.length, j = b.length;
          while (i > 0 && j > 0) {  // @trace
              if (a[i - 1] === b[j - 1]) {
                  s = a[i - 1] + s;
                  i--;
                  j--;
              } else if (c[i - 1][j] >= c[i][j - 1]) {
                  i--;
              } else {
                  j--;
              }
          }
          return s;
      }
    `,
  },
  run({ first, second }, trace) {
    // Characters, not UTF-16 code units, so that "é" or "🙂" is one cell.
    const [a, b] = [[...first], [...second]];
    const [m, n] = [a.length, b.length];
    const c = Array.from({ length: m + 1 }, () => Array<number>(n + 1).fill(0));
    const table = trace.add('c', {
      kind: 'table',
      initial: c.map((row, i) =>
        row.map((v, j) => (i === 0 || j === 0 ? v : null)),
      ),
      rowLabels: ['', ...a],
      columnLabels: ['', ...b],
    });
    for (let i = 1; i <= m; i++)
      for (let j = 1; j <= n; j++) {
        if (a[i - 1] === b[j - 1]) {
          c[i]![j] = c[i - 1]![j - 1]! + 1;
          trace.step(
            'match',
            {
              en: `${a[i - 1]} = ${b[j - 1]}: one more than the diagonal, ${c[i]![j]}.`,
              zh: `${a[i - 1]} = ${b[j - 1]}：比左上角多一，为 ${c[i]![j]}。`,
            },
            { vars: { i, j } },
          );
          table.depend({ cell: [i, j], on: [[i - 1, j - 1]] });
        } else {
          c[i]![j] = Math.max(c[i - 1]![j]!, c[i]![j - 1]!);
          trace.step(
            'best',
            {
              en: `${a[i - 1]} ≠ ${b[j - 1]}: the better of above and left, ${c[i]![j]}.`,
              zh: `${a[i - 1]} ≠ ${b[j - 1]}：取上面和左边中较大的，为 ${c[i]![j]}。`,
            },
            { vars: { i, j } },
          );
          table.depend({
            cell: [i, j],
            on: [
              [i - 1, j],
              [i, j - 1],
            ],
          });
        }
        table.set({ cell: [i, j], value: c[i]![j]! });
      }
    trace.step('done', {
      en: `The table is complete: a longest common subsequence has length ${c[m]![n]}.`,
      zh: `表已填完：最长公共子序列的长度是 ${c[m]![n]}。`,
    });
    // Trace back from the corner, preferring up on a tie, as CLRS does.
    const path: Cell[] = [];
    let common = '';
    let [i, j] = [m, n];
    while (i > 0 && j > 0) {
      if (a[i - 1] === b[j - 1]) {
        path.push([i, j]);
        common = a[i - 1] + common;
        i--;
        j--;
      } else if (c[i - 1]![j]! >= c[i]![j - 1]!) i--;
      else j--;
    }
    trace.step(
      'trace',
      path.length === 0
        ? {
            en: 'Walk back from the corner: no characters match, so the subsequence is empty.',
            zh: '从右下角往回走：没有相同的字符，所以子序列为空。',
          }
        : {
            en: `Walk back from the corner, keeping each match: "${common}" is a longest common subsequence.`,
            zh: `从右下角往回走，记下每个匹配：“${common}”是一个最长公共子序列。`,
          },
    );
    if (path.length > 0) table.settle({ cells: path });
  },
});
