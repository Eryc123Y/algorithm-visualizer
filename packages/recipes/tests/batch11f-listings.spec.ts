/**
 * Execution equivalence tests for batch 11f listings (ADR 0048):
 * dynamic programming, computational geometry, number theory / numerical
 * math, and string algorithms compiled and run under C++17, Java 11 and
 * isolated JavaScript contexts.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Script } from 'node:vm';
import { expect, it } from 'vitest';
import { algorithms } from '../src/index.ts';

type Target = 'cpp' | 'java' | 'javascript';

const BATCH_11F_IDS = [
  'lcs',
  'edit-distance',
  'knapsack',
  'rod-cutting',
  'matrix-chain',
  'optimal-bst',
  'any-segments-intersect',
  'graham-scan',
  'jarvis-march',
  'closest-pair',
  'lup-decomposition',
  'fft',
  'euclid',
  'extended-euclid',
  'modular-exponentiation',
  'naive-string-matcher',
  'rabin-karp',
  'finite-automaton-matcher',
  'kmp',
  'suffix-array',
] as const;

const BIG_MOD_EXPECTED = Number(500000003n ** 3n % 999999937n);

function examples(target: Target) {
  const cpp = target === 'cpp';
  const js = target === 'javascript';
  const choose = (c: string, j: string, s: string) => (cpp ? c : js ? s : j);
  const code = (id: string) =>
    algorithms.find((a) => a.id === id)!.code[target].code;

  const cases: { id: string; source: string; test: string }[] = [];
  function add(id: string, test: string, types = '') {
    cases.push({ id, source: types + '\n' + code(id), test });
  }

  const rejects = (call: string) =>
    choose(
      `{ bool failed=false; try { ${call}; } catch (const exception&) { failed=true; } check(failed); }`,
      `{ boolean failed=false; try { ${call}; } catch (RuntimeException ex) { failed=true; } check(failed); }`,
      `{ let failed=false; try { ${call}; } catch { failed=true; } check(failed); }`,
    );

  // 1. Dynamic programming (6 modules)
  add(
    'lcs',
    choose(
      `auto c = lcsLength(U"ABCBDAB", U"BDCABA");
       check(c[7][6] == 4);
       check(lcsRead(c, U"ABCBDAB", U"BDCABA") == U"BCBA");
       auto u = lcsLength(U"🙂a", U"b🙂a");
       check(u[2][3] == 2 && lcsRead(u, U"🙂a", U"b🙂a") == U"🙂a");
       auto empty = lcsLength(U"ab", U"cd");
       check(empty[2][2] == 0 && lcsRead(empty, U"ab", U"cd").empty());`,
      `int[][] c = lcsLength("ABCBDAB", "BDCABA");
       check(c[7][6] == 4);
       check(lcsRead(c, "ABCBDAB", "BDCABA").equals("BCBA"));
       int[][] u = lcsLength("🙂a", "b🙂a");
       check(u[2][3] == 2 && lcsRead(u, "🙂a", "b🙂a").equals("🙂a"));
       int[][] empty = lcsLength("ab", "cd");
       check(empty[2][2] == 0 && lcsRead(empty, "ab", "cd").isEmpty());`,
      `const c = lcsLength('ABCBDAB', 'BDCABA');
       check(c[7][6] === 4);
       check(lcsRead(c, 'ABCBDAB', 'BDCABA') === 'BCBA');
       const u = lcsLength('🙂a', 'b🙂a');
       check(u[2][3] === 2 && lcsRead(u, '🙂a', 'b🙂a') === '🙂a');
       const empty = lcsLength('ab', 'cd');
       check(empty[2][2] === 0 && lcsRead(empty, 'ab', 'cd') === '');`,
    ),
  );

  add(
    'edit-distance',
    choose(
      `check(editDistance(U"kitten", U"sitting") == 3);
       check(editDistance(U"🙂a", U"🙂b") == 1);
       check(editDistance(U"", U"abc") == 3);
       vector<vector<int>> D = {{0, 1}, {1, 1}};
       auto path = editPath(D, U"a", U"b");
       check(path.size() == 1 && path[0] == make_pair(0, 0));`,
      `check(editDistance("kitten", "sitting") == 3);
       check(editDistance("🙂a", "🙂b") == 1);
       check(editDistance("", "abc") == 3);
       int[][] D = new int[][]{{0, 1}, {1, 1}};
       List<int[]> path = editPath(D, "a", "b");
       check(path.size() == 1 && path.get(0)[0] == 0 && path.get(0)[1] == 0);`,
      `check(editDistance('kitten', 'sitting') === 3);
       check(editDistance('🙂a', '🙂b') === 1);
       check(editDistance('', 'abc') === 3);
       const path = editPath([[0, 1], [1, 1]], 'a', 'b');
       check(path.length === 1 && path[0][0] === 0 && path[0][1] === 0);`,
    ),
  );

  add(
    'knapsack',
    choose(
      `check(abs(knapsack({1, 3, 4, 5}, {1, 4, 5, 7}, 7) - 9.0) < 1e-9);
       vector<vector<double>> K = {{0, 0, 0, 0}, {0, 0, 3, 3}, {0, 0, 3, 4}};
       auto taken = knapsackItems(K, {2, 3}, 3);
       check(taken == vector<int>{1});`,
      `check(Math.abs(knapsack(new int[]{1, 3, 4, 5}, new double[]{1, 4, 5, 7}, 7) - 9.0) < 1e-9);
       double[][] K = new double[][]{{0, 0, 0, 0}, {0, 0, 3, 3}, {0, 0, 3, 4}};
       List<Integer> taken = knapsackItems(K, new int[]{2, 3}, 3);
       check(taken.equals(List.of(1)));`,
      `check(knapsack([1, 3, 4, 5], [1, 4, 5, 7], 7) === 9);
       const K = [[0, 0, 0, 0], [0, 0, 3, 3], [0, 0, 3, 4]];
       const taken = knapsackItems(K, [2, 3], 3);
       check(taken.length === 1 && taken[0] === 1);`,
    ),
  );

  add(
    'rod-cutting',
    choose(
      `vector<int> p = {0, 1, 5, 8, 9, 10, 17, 17, 20, 24, 30};
       auto [r, s] = extendedBottomUpCutRod(p, 10);
       check(r[10] == 30 && r[7] == 18 && s[7] == 1);
       check((cutRodSolution(p, 7) == vector<int>{1, 6}));`,
      `int[] p = new int[]{0, 1, 5, 8, 9, 10, 17, 17, 20, 24, 30};
       int[][] rs = extendedBottomUpCutRod(p, 10);
       check(rs[0][10] == 30 && rs[0][7] == 18 && rs[1][7] == 1);
       check(cutRodSolution(p, 7).equals(List.of(1, 6)));`,
      `const p = [0, 1, 5, 8, 9, 10, 17, 17, 20, 24, 30];
       const { r, s } = extendedBottomUpCutRod(p, 10);
       check(r[10] === 30 && r[7] === 18 && s[7] === 1);
       check(cutRodSolution(p, 7).join(',') === '1,6');`,
    ),
  );

  add(
    'matrix-chain',
    choose(
      `auto [m, s] = matrixChainOrder({30, 35, 15, 5, 10, 20, 25});
       check(m[1][6] == 15125);
       check(optimalParens(s, 1, 6) == "((A1(A2A3))((A4A5)A6))");
       auto [bigM, bigS] = matrixChainOrder({1000, 1000, 1000, 1000, 1000});
       (void)bigS;
       check(bigM[1][4] == 3000000000LL);`,
      `ChainTables ct = matrixChainOrder(new long[]{30, 35, 15, 5, 10, 20, 25});
       check(ct.m[1][6] == 15125L);
       check(optimalParens(ct.s, 1, 6).equals("((A1(A2A3))((A4A5)A6))"));
       ChainTables big = matrixChainOrder(new long[]{1000, 1000, 1000, 1000, 1000});
       check(big.m[1][4] == 3000000000L);`,
      `const { m, s } = matrixChainOrder([30, 35, 15, 5, 10, 20, 25]);
       check(m[1][6] === 15125);
       check(optimalParens(s, 1, 6) === '((A1(A2A3))((A4A5)A6))');
       const big = matrixChainOrder([1000, 1000, 1000, 1000, 1000]);
       check(big.m[1][4] === 3000000000);`,
    ),
    choose(
      '',
      `static class ChainTables {
         long[][] m; int[][] s;
         ChainTables(long[][] m, int[][] s) { this.m = m; this.s = s; }
       }`,
      '',
    ),
  );

  add(
    'optimal-bst',
    choose(
      `auto [e, root] = optimalBst({0, 0.15, 0.10, 0.05, 0.10, 0.20}, {0.05, 0.10, 0.05, 0.05, 0.05, 0.10});
       check(abs(e[1][5] - 2.75) < 1e-9 && root[1][5] == 2);
       vector<tuple<int, int, int>> tree;
       construct(root, 1, 5, 0, 0, tree);
       check(tree.size() == 5 && get<0>(tree[0]) == 2);`,
      `BstTables bt = optimalBst(
         new double[]{0, 0.15, 0.10, 0.05, 0.10, 0.20},
         new double[]{0.05, 0.10, 0.05, 0.05, 0.05, 0.10}
       );
       check(Math.abs(bt.e[1][5] - 2.75) < 1e-9 && bt.root[1][5] == 2);
       List<int[]> tree = new ArrayList<>();
       construct(bt.root, 1, 5, 0, 0, tree);
       check(tree.size() == 5 && tree.get(0)[0] == 2);`,
      `const { e, root } = optimalBst(
         [0, 0.15, 0.10, 0.05, 0.10, 0.20],
         [0.05, 0.10, 0.05, 0.05, 0.05, 0.10]
       );
       check(Math.abs(e[1][5] - 2.75) < 1e-9 && root[1][5] === 2);
       const tree = [];
       construct(root, 1, 5, 0, 'root', tree);
       check(tree.length === 5 && tree[0][0] === 2);`,
    ),
    choose(
      '',
      `static class BstTables {
         double[][] e; int[][] root;
         BstTables(double[][] e, int[][] root) { this.e = e; this.root = root; }
       }`,
      '',
    ),
  );

  // 2. Computational geometry (4 modules)
  add(
    'any-segments-intersect',
    choose(
      `check(anySegmentsIntersect({{0, {0, 1}, {6, 3}}, {1, {1, 4}, {5, 0}}}));
       check(anySegmentsIntersect({{0, {0, 0}, {2, 2}}, {1, {2, 2}, {4, 0}}}));
       check(!anySegmentsIntersect({{0, {0, 0}, {4, 1}}, {1, {1, 3}, {6, 4}}, {2, {5, 0}, {9, 2}}}));
       check(anySegmentsIntersect({{0, {0, 0}, {10, 6}}, {1, {1, 3}, {4, 3}}, {2, {2, 6}, {10, 0}}}));`,
      `check(anySegmentsIntersect(List.of(
         new Seg(0, new Pt(0, 1), new Pt(6, 3)),
         new Seg(1, new Pt(1, 4), new Pt(5, 0))
       )));
       check(anySegmentsIntersect(List.of(
         new Seg(0, new Pt(0, 0), new Pt(2, 2)),
         new Seg(1, new Pt(2, 2), new Pt(4, 0))
       )));
       check(!anySegmentsIntersect(List.of(
         new Seg(0, new Pt(0, 0), new Pt(4, 1)),
         new Seg(1, new Pt(1, 3), new Pt(6, 4)),
         new Seg(2, new Pt(5, 0), new Pt(9, 2))
       )));
       check(anySegmentsIntersect(List.of(
         new Seg(0, new Pt(0, 0), new Pt(10, 6)),
         new Seg(1, new Pt(1, 3), new Pt(4, 3)),
         new Seg(2, new Pt(2, 6), new Pt(10, 0))
       )));`,
      `const seg = (ax, ay, bx, by) => ({ from: { x: ax, y: ay }, to: { x: bx, y: by } });
       check(anySegmentsIntersect([seg(0, 1, 6, 3), seg(1, 4, 5, 0)]));
       check(anySegmentsIntersect([seg(0, 0, 2, 2), seg(2, 2, 4, 0)]));
       check(!anySegmentsIntersect([seg(0, 0, 4, 1), seg(1, 3, 6, 4), seg(5, 0, 9, 2)]));
       check(anySegmentsIntersect([seg(0, 0, 10, 6), seg(1, 3, 4, 3), seg(2, 6, 10, 0)]));`,
    ),
    choose(
      `struct Pt { long long x, y; };
       struct Seg { int id; Pt from, to; };`,
      `static class Pt { long x, y; Pt(long x, long y) { this.x = x; this.y = y; } }
       static class Seg { int id; Pt from, to; Seg(int id, Pt from, Pt to) { this.id = id; this.from = from; this.to = to; } }
       static class Event { long x, y; boolean left; Seg s; Event(long x, long y, boolean left, Seg s) { this.x = x; this.y = y; this.left = left; this.s = s; } }`,
      '',
    ),
  );

  const hullTypes = choose(
    'struct Pt { long long x, y; };',
    'static class Pt { long x, y; Pt(long x, long y) { this.x = x; this.y = y; } }',
    '',
  );

  for (const [id, fn] of [
    ['graham-scan', 'grahamScan'],
    ['jarvis-march', 'jarvisMarch'],
  ] as const) {
    add(
      id,
      choose(
        `auto h = ${fn}({{0, 0}, {2, 0}, {4, 0}, {2, 2}, {4, 4}, {0, 4}});
         check(h.size() == 4);
         check(h[0].x == 0 && h[0].y == 0 && h[1].x == 4 && h[1].y == 0);
         check(h[2].x == 4 && h[2].y == 4 && h[3].x == 0 && h[3].y == 4);`,
        `List<Pt> pts = new ArrayList<>(List.of(
           new Pt(0, 0), new Pt(2, 0), new Pt(4, 0),
           new Pt(2, 2), new Pt(4, 4), new Pt(0, 4)
         ));
         List<Pt> h = ${fn}(pts);
         check(h.size() == 4);
         check(h.get(0).x == 0 && h.get(0).y == 0 && h.get(1).x == 4 && h.get(1).y == 0);
         check(h.get(2).x == 4 && h.get(2).y == 4 && h.get(3).x == 0 && h.get(3).y == 4);`,
        `const pts = [
           { x: 0, y: 0 }, { x: 2, y: 0 }, { x: 4, y: 0 },
           { x: 2, y: 2 }, { x: 4, y: 4 }, { x: 0, y: 4 },
         ];
         const h = ${fn}(pts);
         check(h.length === 4);
         check(h.map((p) => p.x + ':' + p.y).join(',') === '0:0,4:0,4:4,0:4');`,
      ),
      hullTypes,
    );
  }

  add(
    'closest-pair',
    choose(
      `vector<Pt> pts = {{0, 0}, {0, 5}, {3, 1}, {3, 4}, {3, 8}, {4, 4}, {8, 2}, {9, 7}};
       vector<Pt> X = pts, Y = pts;
       sort(X.begin(), X.end(), [](Pt a, Pt b) { return a.x != b.x ? a.x < b.x : a.y < b.y; });
       sort(Y.begin(), Y.end(), [](Pt a, Pt b) { return a.y != b.y ? a.y < b.y : a.x < b.x; });
       check(abs(closestPair(X, Y) - 1.0) < 1e-9);`,
      `List<Pt> pts = List.of(
         new Pt(0, 0), new Pt(0, 5), new Pt(3, 1), new Pt(3, 4),
         new Pt(3, 8), new Pt(4, 4), new Pt(8, 2), new Pt(9, 7)
       );
       List<Pt> X = new ArrayList<>(pts), Y = new ArrayList<>(pts);
       X.sort((a, b) -> a.x != b.x ? Double.compare(a.x, b.x) : Double.compare(a.y, b.y));
       Y.sort((a, b) -> a.y != b.y ? Double.compare(a.y, b.y) : Double.compare(a.x, b.x));
       check(Math.abs(closestPair(X, Y) - 1.0) < 1e-9);`,
      `const pts = [
         { x: 0, y: 0 }, { x: 0, y: 5 }, { x: 3, y: 1 }, { x: 3, y: 4 },
         { x: 3, y: 8 }, { x: 4, y: 4 }, { x: 8, y: 2 }, { x: 9, y: 7 },
       ];
       const X = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
       const Y = [...pts].sort((a, b) => a.y - b.y || a.x - b.x);
       check(Math.abs(closestPair(X, Y) - 1.0) < 1e-9);`,
    ),
    choose(
      'struct Pt { double x, y; };',
      'static class Pt { double x, y; Pt(double x, double y) { this.x = x; this.y = y; } }',
      '',
    ),
  );

  // 3. Number theory and numerical math (5 modules)
  add(
    'lup-decomposition',
    choose(
      `auto [lu, pi] = lupDecomposition({{1, 2, 0}, {3, 4, 4}, {5, 6, 3}});
       auto x = lupSolve(lu, pi, {3, 7, 8});
       check(abs(x[0] + 1.4) < 1e-9 && abs(x[1] - 2.2) < 1e-9 && abs(x[2] - 0.6) < 1e-9);
       ${rejects('lupDecomposition({{1, 2}, {2, 4}})')}`,
      `double[][] a = new double[][]{{1, 2, 0}, {3, 4, 4}, {5, 6, 3}};
       int[] pi = lupDecomposition(a);
       double[] x = lupSolve(a, pi, new double[]{3, 7, 8});
       check(Math.abs(x[0] + 1.4) < 1e-9 && Math.abs(x[1] - 2.2) < 1e-9 && Math.abs(x[2] - 0.6) < 1e-9);
       ${rejects('lupDecomposition(new double[][]{{1, 2}, {2, 4}})')}`,
      `const { a, pi } = lupDecomposition([[1, 2, 0], [3, 4, 4], [5, 6, 3]]);
       const x = lupSolve(a, pi, [3, 7, 8]);
       check(Math.abs(x[0] + 1.4) < 1e-9 && Math.abs(x[1] - 2.2) < 1e-9 && Math.abs(x[2] - 0.6) < 1e-9);
       ${rejects('lupDecomposition([[1, 2], [2, 4]])')}`,
    ),
  );

  add(
    'fft',
    choose(
      `auto one = iterativeFft({7});
       check(one.size() == 1 && abs(one[0].real() - 7.0) < 1e-9 && abs(one[0].imag()) < 1e-9);
       auto four = iterativeFft({1, 2, 3, 4});
       check(abs(four[0].real() - 10.0) < 1e-9 && abs(four[0].imag()) < 1e-9);
       check(abs(four[1].real() + 2.0) < 1e-9 && abs(four[1].imag() + 2.0) < 1e-9);
       check(abs(four[2].real() + 2.0) < 1e-9 && abs(four[2].imag()) < 1e-9);
       check(abs(four[3].real() + 2.0) < 1e-9 && abs(four[3].imag() - 2.0) < 1e-9);`,
      `Complex[] one = iterativeFft(new double[]{7});
       check(one.length == 1 && Math.abs(one[0].re - 7.0) < 1e-9 && Math.abs(one[0].im) < 1e-9);
       Complex[] four = iterativeFft(new double[]{1, 2, 3, 4});
       check(Math.abs(four[0].re - 10.0) < 1e-9 && Math.abs(four[0].im) < 1e-9);
       check(Math.abs(four[1].re + 2.0) < 1e-9 && Math.abs(four[1].im + 2.0) < 1e-9);
       check(Math.abs(four[2].re + 2.0) < 1e-9 && Math.abs(four[2].im) < 1e-9);
       check(Math.abs(four[3].re + 2.0) < 1e-9 && Math.abs(four[3].im - 2.0) < 1e-9);`,
      `const one = iterativeFft([7]);
       check(one.length === 1 && Math.abs(one[0].re - 7) < 1e-9 && Math.abs(one[0].im) < 1e-9);
       const four = iterativeFft([1, 2, 3, 4]);
       check(Math.abs(four[0].re - 10) < 1e-9 && Math.abs(four[0].im) < 1e-9);
       check(Math.abs(four[1].re + 2) < 1e-9 && Math.abs(four[1].im + 2) < 1e-9);
       check(Math.abs(four[2].re + 2) < 1e-9 && Math.abs(four[2].im) < 1e-9);
       check(Math.abs(four[3].re + 2) < 1e-9 && Math.abs(four[3].im - 2) < 1e-9);`,
    ),
    choose(
      '',
      `static class Complex {
         double re, im;
         Complex(double re, double im) { this.re = re; this.im = im; }
         Complex add(Complex o) { return new Complex(re + o.re, im + o.im); }
         Complex sub(Complex o) { return new Complex(re - o.re, im - o.im); }
         Complex mul(Complex o) { return new Complex(re * o.re - im * o.im, re * o.im + im * o.re); }
       }`,
      '',
    ),
  );

  add(
    'euclid',
    `check(euclid(30, 21) == 3 && euclid(17, 0) == 17 && euclid(0, 17) == 17 && euclid(1071, 462) == 21);`,
  );

  add(
    'extended-euclid',
    choose(
      `auto [d, x, y] = extendedEuclid(99, 78);
       check(d == 3 && x == -11 && y == 14 && 99 * x + 78 * y == d);
       auto [d0, x0, y0] = extendedEuclid(15, 0);
       check(d0 == 15 && x0 == 1 && y0 == 0);`,
      `long[] r = extendedEuclid(99, 78);
       check(r[0] == 3 && r[1] == -11 && r[2] == 14 && 99 * r[1] + 78 * r[2] == r[0]);
       long[] r0 = extendedEuclid(15, 0);
       check(r0[0] == 15 && r0[1] == 1 && r0[2] == 0);`,
      `const [d, x, y] = extendedEuclid(99, 78);
       check(d === 3 && x === -11 && y === 14 && 99 * x + 78 * y === d);
       const [d0, x0, y0] = extendedEuclid(15, 0);
       check(d0 === 15 && x0 === 1 && y0 === 0);`,
    ),
  );

  add(
    'modular-exponentiation',
    `check(modularExponentiation(7, 560, 561) == 1);
     check(modularExponentiation(5, 0, 1) == 0 && modularExponentiation(5, 0, 7) == 1);
     check(modularExponentiation(500000003, 3, 999999937) == ${BIG_MOD_EXPECTED});`,
  );

  // 4. String algorithms (5 modules)
  add(
    'naive-string-matcher',
    choose(
      `check((naiveMatcher("acaabc", "aab") == vector<int>{2}));
       check((naiveMatcher("aaaaa", "aa") == vector<int>{0, 1, 2, 3}));
       check(naiveMatcher("abcd", "xyz").empty());`,
      `check(naiveMatcher("acaabc", "aab").equals(List.of(2)));
       check(naiveMatcher("aaaaa", "aa").equals(List.of(0, 1, 2, 3)));
       check(naiveMatcher("abcd", "xyz").isEmpty());`,
      `check(naiveMatcher('acaabc', 'aab').join(',') === '2');
       check(naiveMatcher('aaaaa', 'aa').join(',') === '0,1,2,3');
       check(naiveMatcher('abcd', 'xyz').length === 0);`,
    ),
  );

  add(
    'rabin-karp',
    choose(
      `check((rabinKarp("2359023141526739921", "31415", 10, 13) == vector<int>{6}));
       check((rabinKarp("abracadabra", "abra", 26, 11) == vector<int>{0, 7}));`,
      `check(rabinKarp("2359023141526739921", "31415", 10, 13).equals(List.of(6)));
       check(rabinKarp("abracadabra", "abra", 26, 11).equals(List.of(0, 7)));`,
      `check(rabinKarp('2359023141526739921', '31415', 10, 13).join(',') === '6');
       check(rabinKarp('abracadabra', 'abra', 26, 11).join(',') === '0,7');`,
    ),
  );

  add(
    'finite-automaton-matcher',
    choose(
      `auto d1 = transitionFunction("ababaca", "abc");
       check((automatonMatcher("abababacaba", d1, 7) == vector<int>{2}));
       auto d2 = transitionFunction("aab", "ab");
       check((automatonMatcher("aabaab", d2, 3) == vector<int>{0, 3}));`,
      `var d1 = transitionFunction("ababaca", "abc");
       check(automatonMatcher("abababacaba", d1, 7).equals(List.of(2)));
       var d2 = transitionFunction("aab", "ab");
       check(automatonMatcher("aabaab", d2, 3).equals(List.of(0, 3)));`,
      `const d1 = transitionFunction('ababaca', 'abc');
       check(automatonMatcher('abababacaba', d1, 7).join(',') === '2');
       const d2 = transitionFunction('aab', 'ab');
       check(automatonMatcher('aabaab', d2, 3).join(',') === '0,3');`,
    ),
  );

  add(
    'kmp',
    choose(
      `check((prefixFunction("ababaca") == vector<int>{0, 0, 1, 2, 3, 0, 1}));
       check((kmpMatcher("abababacaba", "ababaca") == vector<int>{2}));
       check((kmpMatcher("aaaa", "aa") == vector<int>{0, 1, 2}));`,
      `check(Arrays.equals(prefixFunction("ababaca"), new int[]{0, 0, 1, 2, 3, 0, 1}));
       check(kmpMatcher("abababacaba", "ababaca").equals(List.of(2)));
       check(kmpMatcher("aaaa", "aa").equals(List.of(0, 1, 2)));`,
      `check(prefixFunction('ababaca').join(',') === '0,0,1,2,3,0,1');
       check(kmpMatcher('abababacaba', 'ababaca').join(',') === '2');
       check(kmpMatcher('aaaa', 'aa').join(',') === '0,1,2');`,
    ),
  );

  add(
    'suffix-array',
    choose(
      `auto [sa, lcp] = suffixArray("banana");
       check((sa == vector<int>{5, 3, 1, 0, 4, 2}));
       check((lcp == vector<int>{0, 1, 3, 0, 0, 2}));
       auto [sa2, lcp2] = suffixArray("aaaa");
       check((sa2 == vector<int>{3, 2, 1, 0}) && (lcp2 == vector<int>{0, 1, 2, 3}));
       auto [sa3, lcp3] = suffixArray("a");
       check((sa3 == vector<int>{0}) && (lcp3 == vector<int>{0}));`,
      `int[][] r1 = suffixArray("banana");
       check(Arrays.equals(r1[0], new int[]{5, 3, 1, 0, 4, 2}));
       check(Arrays.equals(r1[1], new int[]{0, 1, 3, 0, 0, 2}));
       int[][] r2 = suffixArray("aaaa");
       check(Arrays.equals(r2[0], new int[]{3, 2, 1, 0}) && Arrays.equals(r2[1], new int[]{0, 1, 2, 3}));
       int[][] r3 = suffixArray("a");
       check(Arrays.equals(r3[0], new int[]{0}) && Arrays.equals(r3[1], new int[]{0}));`,
      `const r1 = suffixArray('banana');
       check(r1.sa.join(',') === '5,3,1,0,4,2' && r1.lcp.join(',') === '0,1,3,0,0,2');
       const r2 = suffixArray('aaaa');
       check(r2.sa.join(',') === '3,2,1,0' && r2.lcp.join(',') === '0,1,2,3');
       const r3 = suffixArray('a');
       check(r3.sa.join(',') === '0' && r3.lcp.join(',') === '0');`,
    ),
  );

  return cases;
}

it('covers every batch 11f module id', () => {
  expect(examples('javascript').map((c) => c.id)).toEqual(BATCH_11F_IDS);
});

it.each(examples('javascript'))(
  'runs the JavaScript listing of $id',
  ({ source, test }) => {
    const check = (ok: boolean) => expect(ok).toBe(true);
    new Script(`'use strict';\n${source}\n{\n${test}\n}`).runInNewContext({
      check,
    });
  },
);

function program(target: 'cpp' | 'java') {
  const cpp = target === 'cpp';
  const cases = examples(target);
  return [
    cpp
      ? `#include <algorithm>
#include <cassert>
#include <cmath>
#include <complex>
#include <limits>
#include <map>
#include <set>
#include <stdexcept>
#include <string>
#include <tuple>
#include <utility>
#include <vector>
using namespace std;
void check(bool ok){ assert(ok); }`
      : 'import java.util.*; class Batch { static void check(boolean ok){ if(!ok) throw new AssertionError(); }',
    ...cases.map(({ source, test }, i) =>
      [
        (cpp ? 'namespace' : 'static class') + ' S' + i + ' {',
        source,
        'static void run(){',
        test,
        '} }',
      ].join('\n'),
    ),
    cpp ? 'int main(){' : 'public static void main(String[] args){',
    ...cases.map((_, i) => 'S' + i + (cpp ? '::' : '.') + 'run();'),
    cpp ? '}' : '} }',
  ].join('\n');
}

it.each(['cpp', 'java'] as const)(
  'compiles and runs the %s batch11f listings',
  { timeout: 65_000 },
  (target) => {
    const cwd = mkdtempSync(join(tmpdir(), 'batch11f-'));
    const compile = { cwd, timeout: 30_000 };
    try {
      if (target === 'cpp') {
        writeFileSync(join(cwd, 'batch.cpp'), program(target));
        execFileSync(
          'c++',
          ['-std=c++17', 'batch.cpp', '-o', 'batch'],
          compile,
        );
        execFileSync(join(cwd, 'batch'), [], { cwd, timeout: 30_000 });
      } else {
        writeFileSync(join(cwd, 'Batch.java'), program(target));
        execFileSync('javac', ['--release', '11', 'Batch.java'], compile);
        execFileSync('java', ['Batch'], { cwd, timeout: 30_000 });
      }
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  },
);
