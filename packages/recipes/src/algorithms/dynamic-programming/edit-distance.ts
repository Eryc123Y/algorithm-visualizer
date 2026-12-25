/**
 * Edit distance (ADR 0023): Levenshtein's, where copying a character costs
 * 0, and replacing, inserting or deleting one costs 1. D[i][j] is the
 * distance from the first i characters of a to the first j of b; each cell
 * is the cheapest of its three neighbours above and to the left.
 * EDIT-PATH then walks back from the corner and settles one cheapest way.
 */
import type { Cell } from '@algomotion/spec';

import { defineAlgorithm } from '../../algorithm.ts';
import { TwoStrings } from './strings.ts';

export const editDistance = defineAlgorithm({
  id: 'edit-distance',
  title: { en: 'Edit distance', zh: '编辑距离' },
  topic: 'dynamic-programming',
  summary: {
    en: 'Fills a table of the fewest replacements, insertions and deletions that turn every prefix of one string into every prefix of another.',
    zh: '填一张表：把一个字符串的每个前缀变成另一个字符串的每个前缀，最少需要多少次替换、插入和删除。',
  },
  input: TwoStrings,
  examples: [{ first: 'kitten', second: 'sitting' }],
  code: {
    pseudocode: `
      EDIT-DISTANCE(a, b, m, n)
          let D[0 : m, 0 : n] be a new table
          for i = 0 to m
              D[i][0] = i
          for j = 0 to n
              D[0][j] = j
          for i = 1 to m
              for j = 1 to n
                  if a[i - 1] == b[j - 1]
                      cost = 0
                  else cost = 1
                  D[i][j] = min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + cost)  // @fill
          return D[m][n]  // @done

      EDIT-PATH(D, m, n)
          i = m
          j = n
          while i > 0 or j > 0  // @trace
              if D[i][j] came from D[i - 1][j - 1]
                  i = i - 1
                  j = j - 1
              elseif D[i][j] came from D[i - 1][j]
                  i = i - 1
              else j = j - 1
    `,
    python: `
      def edit_distance(a, b):
          m, n = len(a), len(b)
          D = [[0] * (n + 1) for _ in range(m + 1)]
          for i in range(m + 1):
              D[i][0] = i
          for j in range(n + 1):
              D[0][j] = j
          for i in range(1, m + 1):
              for j in range(1, n + 1):
                  cost = 0 if a[i - 1] == b[j - 1] else 1
                  D[i][j] = min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + cost)  # @fill
          return D[m][n]  # @done

      def edit_path(D, a, b):
          i, j, path = len(a), len(b), []
          while i > 0 or j > 0:  # @trace
              cost = 0 if i > 0 and j > 0 and a[i - 1] == b[j - 1] else 1
              if i > 0 and j > 0 and D[i][j] == D[i - 1][j - 1] + cost:
                  i, j = i - 1, j - 1
              elif i > 0 and D[i][j] == D[i - 1][j] + 1:
                  i -= 1
              else:
                  j -= 1
              path.append((i, j))
          return path
    `,
    cpp: `
      int editDistance(const u32string& a, const u32string& b) {
          int m = int(a.size()), n = int(b.size());
          vector<vector<int>> D(m + 1, vector<int>(n + 1, 0));
          for (int i = 0; i <= m; i++) {
              D[i][0] = i;
          }
          for (int j = 0; j <= n; j++) {
              D[0][j] = j;
          }
          for (int i = 1; i <= m; i++) {
              for (int j = 1; j <= n; j++) {
                  int cost = (a[i - 1] == b[j - 1]) ? 0 : 1;
                  D[i][j] = min({D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + cost});  // @fill
              }
          }
          return D[m][n];  // @done
      }

      vector<pair<int, int>> editPath(
          const vector<vector<int>>& D,
          const u32string& a,
          const u32string& b
      ) {
          int i = int(a.size()), j = int(b.size());
          vector<pair<int, int>> path;
          while (i > 0 || j > 0) {  // @trace
              int cost = (i > 0 && j > 0 && a[i - 1] == b[j - 1]) ? 0 : 1;
              if (i > 0 && j > 0 && D[i][j] == D[i - 1][j - 1] + cost) {
                  i--;
                  j--;
              } else if (i > 0 && D[i][j] == D[i - 1][j] + 1) {
                  i--;
              } else {
                  j--;
              }
              path.push_back({i, j});
          }
          return path;
      }
    `,
    java: `
      static int editDistance(String first, String second) {
          int[] a = first.codePoints().toArray(), b = second.codePoints().toArray();
          int m = a.length, n = b.length;
          int[][] D = new int[m + 1][n + 1];
          for (int i = 0; i <= m; i++) {
              D[i][0] = i;
          }
          for (int j = 0; j <= n; j++) {
              D[0][j] = j;
          }
          for (int i = 1; i <= m; i++) {
              for (int j = 1; j <= n; j++) {
                  int cost = (a[i - 1] == b[j - 1]) ? 0 : 1;
                  int best = Math.min(D[i - 1][j] + 1, D[i][j - 1] + 1);
                  D[i][j] = Math.min(best, D[i - 1][j - 1] + cost);  // @fill
              }
          }
          return D[m][n];  // @done
      }

      static List<int[]> editPath(int[][] D, String first, String second) {
          int[] a = first.codePoints().toArray(), b = second.codePoints().toArray();
          int i = a.length, j = b.length;
          List<int[]> path = new ArrayList<>();
          while (i > 0 || j > 0) {  // @trace
              int cost = (i > 0 && j > 0 && a[i - 1] == b[j - 1]) ? 0 : 1;
              if (i > 0 && j > 0 && D[i][j] == D[i - 1][j - 1] + cost) {
                  i--;
                  j--;
              } else if (i > 0 && D[i][j] == D[i - 1][j] + 1) {
                  i--;
              } else {
                  j--;
              }
              path.add(new int[]{i, j});
          }
          return path;
      }
    `,
    javascript: `
      function editDistance(first, second) {
          const a = [...first], b = [...second];
          const m = a.length, n = b.length;
          const D = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
          for (let i = 0; i <= m; i++) {
              D[i][0] = i;
          }
          for (let j = 0; j <= n; j++) {
              D[0][j] = j;
          }
          for (let i = 1; i <= m; i++) {
              for (let j = 1; j <= n; j++) {
                  const cost = a[i - 1] === b[j - 1] ? 0 : 1;
                  D[i][j] = Math.min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + cost);  // @fill
              }
          }
          return D[m][n];  // @done
      }

      function editPath(D, first, second) {
          const a = [...first], b = [...second];
          let i = a.length, j = b.length;
          const path = [];
          while (i > 0 || j > 0) {  // @trace
              const cost = i > 0 && j > 0 && a[i - 1] === b[j - 1] ? 0 : 1;
              if (i > 0 && j > 0 && D[i][j] === D[i - 1][j - 1] + cost) {
                  i--;
                  j--;
              } else if (i > 0 && D[i][j] === D[i - 1][j] + 1) {
                  i--;
              } else {
                  j--;
              }
              path.push([i, j]);
          }
          return path;
      }
    `,
  },
  run({ first, second }, trace) {
    // Characters, not UTF-16 code units, so that "é" or "🙂" is one cell.
    const [a, b] = [[...first], [...second]];
    const [m, n] = [a.length, b.length];
    const D = Array.from({ length: m + 1 }, (_, i) =>
      Array.from({ length: n + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
    );
    const table = trace.add('D', {
      kind: 'table',
      initial: D.map((row, i) =>
        row.map((v, j) => (i === 0 || j === 0 ? v : null)),
      ),
      rowLabels: ['', ...a],
      columnLabels: ['', ...b],
    });
    for (let i = 1; i <= m; i++)
      for (let j = 1; j <= n; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        const [del, ins, diag] = [
          D[i - 1]![j]! + 1,
          D[i]![j - 1]! + 1,
          D[i - 1]![j - 1]! + cost,
        ];
        D[i]![j] = Math.min(del, ins, diag);
        trace.step(
          'fill',
          {
            en: `${a[i - 1]} and ${b[j - 1]}: the least of delete ${del}, insert ${ins} and ${cost === 0 ? 'copy' : 'replace'} ${diag} is ${D[i]![j]}.`,
            zh: `${a[i - 1]} 和 ${b[j - 1]}：删除 ${del}、插入 ${ins} 和${cost === 0 ? '复制' : '替换'} ${diag} 中最小的是 ${D[i]![j]}。`,
          },
          { vars: { i, j, cost } },
        );
        table.depend({
          cell: [i, j],
          on: [
            [i - 1, j],
            [i, j - 1],
            [i - 1, j - 1],
          ],
        });
        table.set({ cell: [i, j], value: D[i]![j]! });
      }
    const d = D[m]![n]!;
    trace.step('done', {
      en: `The table is complete: ${d} ${d === 1 ? 'edit turns' : 'edits turn'} "${first}" into "${second}".`,
      zh: `表已填完：${d} 次编辑把“${first}”变成“${second}”。`,
    });
    // Trace back one cheapest way, preferring the diagonal.
    const path: Cell[] = [[m, n]];
    let [i, j] = [m, n];
    while (i > 0 || j > 0) {
      const cost = i > 0 && j > 0 && a[i - 1] === b[j - 1] ? 0 : 1;
      if (i > 0 && j > 0 && D[i]![j] === D[i - 1]![j - 1]! + cost)
        [i, j] = [i - 1, j - 1];
      else if (i > 0 && D[i]![j] === D[i - 1]![j]! + 1) i--;
      else j--;
      path.push([i, j]);
    }
    trace.step('trace', {
      en: 'Walk back from the corner to the start, each time to a neighbour the cell came from: the settled cells show one cheapest way.',
      zh: '从右下角往回走到起点，每次走到这个格子由之得来的邻格：标出的格子给出了一种代价最小的做法。',
    });
    table.settle({ cells: path });
  },
});
