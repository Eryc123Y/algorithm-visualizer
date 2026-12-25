/**
 * Execution equivalence tests for batch 11e listings (ADR 0048):
 * hashing structures and graph algorithms compiled and run under C++17,
 * Java 11 and isolated JavaScript contexts.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Script } from 'node:vm';
import { expect, it } from 'vitest';
import { algorithms } from '../src/index.ts';
import { runOk } from './helpers.ts';

type Target = 'cpp' | 'java' | 'javascript';

function examples(target: Target) {
  const cpp = target === 'cpp';
  const js = target === 'javascript';
  const choose = (c: string, j: string, s: string) => (cpp ? c : js ? s : j);
  const missing = cpp ? 'nullopt' : 'null';
  const inf = choose(
    'numeric_limits<double>::infinity()',
    'Double.POSITIVE_INFINITY',
    'Infinity',
  );
  const code = (id: string) =>
    algorithms.find((a) => a.id === id)!.code[target]!.code;
  const joinedHash = (id: string, size: number) =>
    runOk(id, {
      from: { size, keys: [] },
      ops: [
        { op: 'search', key: 1 },
        { op: 'insert', key: 1 },
      ],
    }).document.sources!.find((s) => s.language === target)!.code;

  const cases: { id: string; source: string; test: string }[] = [];
  function add(id: string, test: string, types = '', listing = code(id)) {
    cases.push({ id, source: types + '\n' + listing, test });
  }

  const rejects = (call: string) =>
    choose(
      `{ bool failed=false; try { ${call}; } catch (const exception&) { failed=true; } check(failed); }`,
      `{ boolean failed=false; try { ${call}; } catch (RuntimeException e) { failed=true; } check(failed); }`,
      `{ let failed=false; try { ${call}; } catch (e) { failed=e instanceof RangeError; } check(failed); }`,
    );

  const big = choose(
    '9007199254740991LL',
    '9007199254740991L',
    '9007199254740991',
  );

  add(
    'hash-chaining',
    `
    ${choose(
      'vector<deque<long long>> t(5);',
      'List<Deque<Long>> t=new ArrayList<>(); for(int i=0;i<5;i++) t.add(new ArrayDeque<>());',
      'const t=Array.from({length:5},()=>[]);',
    )}
    check(search(t, 0) == ${missing});
    insert(t, -3); insert(t, 7); insert(t, 0); insert(t, -${big});
    check(search(t, -3) == -3 && search(t, 7) == 7 && search(t, 0) == 0);
    check(search(t, -${big}) == -${big} && search(t, 2) == ${missing});
    check(${choose('t[2].front() == 7 && t[2].size() == 2', 't.get(2).peekFirst() == 7L && t.get(2).size() == 2', 't[2][0] === 7 && t[2].length === 2')});
  `,
    '',
    joinedHash('hash-chaining', 5),
  );

  const probingCases: readonly [
    string,
    number,
    readonly [number, number, number, ...number[]],
    readonly (number | null)[],
  ][] = [
    ['linear-probing', 5, [-3, 7, 12], [null, null, -3, 7, 12]],
    [
      'quadratic-probing',
      8,
      [-5, 3, 11, 19],
      [null, 19, null, -5, 3, null, 11, null],
    ],
    ['double-hashing', 7, [-3, 11, 25], [null, null, null, 11, -3, null, 25]],
  ];
  for (const [id, size, keys, expectedSlots] of probingCases) {
    add(
      id,
      `
      ${choose(
        `vector<optional<long long>> t(${size});`,
        `Long[] t=new Long[${size}];`,
        `const t=Array(${size}).fill(null);`,
      )}
      ${keys.map((k) => `insert(t, ${k});`).join(' ')}
      ${expectedSlots
        .map((v, i) =>
          v === null
            ? `check(${cpp ? '!t[' + i + '].has_value()' : 't[' + i + ']==null'});`
            : `check(${cpp ? 't[' + i + '] == ' + v : 't[' + i + '] != null && t[' + i + '] == ' + v});`,
        )
        .join('\n')}
      check(search(t, ${keys[2]}) == ${expectedSlots.indexOf(keys[2])});
      check(search(t, 999) == ${missing});
      ${choose(
        `vector<optional<long long>> bigT(${size === 8 ? 16 : 7});`,
        `Long[] bigT=new Long[${size === 8 ? 16 : 7}];`,
        `const bigT=Array(${size === 8 ? 16 : 7}).fill(null);`,
      )}
      int q1 = insert(bigT, ${big});
      int q2 = insert(bigT, ${big});
      check(q1 != q2 && search(bigT, ${big}) == q1);
      ${choose(
        'vector<optional<long long>> full(2);',
        'Long[] full=new Long[2];',
        'const full=[null,null];',
      )}
      insert(full, 1); insert(full, 3);
      check(search(full, 5) == ${missing});
      ${rejects('insert(full, 5)')}
    `.replaceAll('int q', choose('int q', 'int q', 'const q')),
      '',
      joinedHash(id, size),
    );
  }

  const adjInt = (rows: number[][]) =>
    choose(
      `vector<vector<int>>{${rows.map((r) => '{' + r.join(',') + '}').join(',')}}`,
      `List.of(${rows.map((r) => 'List.of(' + r.join(',') + ')').join(',')})`,
      JSON.stringify(rows),
    );

  add(
    'bfs',
    `
    ${choose('auto res', 'int[][] res', 'const res')} = bfs(${adjInt([[1, 2], [3], [3], [], [5], []])}, 0);
    ${choose(
      'check(res.first == vector<int>({0,1,1,2,-1,-1})); check(res.second == vector<int>({-1,0,0,1,-1,-1}));',
      'check(Arrays.equals(res[0], new int[]{0,1,1,2,-1,-1})); check(Arrays.equals(res[1], new int[]{-1,0,0,1,-1,-1}));',
      'check(res.d.join() === "0,1,1,2,-1,-1" && res.parent.join() === "-1,0,0,1,-1,-1");',
    )}
  `,
  );

  add(
    'dfs',
    `
    ${choose('auto [d,f,p]', 'int[][] res', 'const {d,f,parent:p}')} = dfs(${adjInt([[1, 2], [2], [], [4], []])});
    ${javaAssign('int[] d=res[0], f=res[1], p=res[2];', target)}
    check(d[0]==1 && d[1]==2 && d[2]==3 && f[2]==4 && f[1]==5 && f[0]==6);
    check(d[3]==7 && d[4]==8 && f[4]==9 && f[3]==10);
    check(p[0]==-1 && p[1]==0 && p[2]==1 && p[3]==-1 && p[4]==3);
  `,
  );

  add(
    'topological-sort',
    `
    ${choose('auto order', 'List<Integer> order', 'const order')} = topologicalSort(${adjInt([[1, 2], [3], [3], [], [2]])});
    ${choose(
      'check(order == vector<int>({4,0,2,1,3}));',
      'check(order.equals(List.of(4,0,2,1,3)));',
      'check(order.join() === "4,0,2,1,3");',
    )}
  `,
  );

  add(
    'strongly-connected-components',
    `
    ${choose('auto comp', 'int[] comp', 'const comp')} = stronglyConnectedComponents(${adjInt(
      [[1], [2, 4, 5], [3, 6], [2, 7], [0, 5], [6], [5, 7], [7]],
    )});
    check(comp[0]==comp[1] && comp[1]==comp[4]);
    check(comp[2]==comp[3] && comp[2]!=comp[0]);
    check(comp[5]==comp[6] && comp[5]!=comp[2]);
    check(comp[7]!=comp[0] && comp[7]!=comp[2] && comp[7]!=comp[5]);
  `,
  );

  const arcTypes = choose(
    'struct Arc { int to; double w; };',
    'static class Arc { int to; double w; Arc(int t,double w){to=t;this.w=w;} } static class Paths { double[] d; int[] parent; Paths(double[] d,int[] p){this.d=d;parent=p;} }',
    '',
  );
  const weightedAdj = (rows: [number, number][][]) =>
    choose(
      `vector<vector<Arc>>{${rows.map((r) => '{' + r.map(([to, w]) => `{${to},${w}}`).join(',') + '}').join(',')}}`,
      `List.of(${rows.map((r) => 'List.of(' + r.map(([to, w]) => `new Arc(${to},${w})`).join(',') + ')').join(',')})`,
      JSON.stringify(rows.map((r) => r.map(([to, w]) => ({ to, w })))),
    );

  add(
    'dijkstra',
    `
    ${choose('auto [d,p]', 'Paths res', 'const {d,parent:p}')} = dijkstra(${weightedAdj(
      [
        [
          [1, 4],
          [2, 1],
        ],
        [[3, 1]],
        [
          [1, 2],
          [3, 5],
        ],
        [],
        [[3, 1]],
      ],
    )}, 0);
    ${javaAssign('double[] d=res.d; int[] p=res.parent;', target)}
    check(d[0]==0 && d[2]==1 && d[1]==3 && d[3]==4 && d[4]==${inf});
    check(p[0]==-1 && p[2]==0 && p[1]==2 && p[3]==1 && p[4]==-1);
  `,
    arcTypes,
  );

  const edgeTypes = choose(
    'struct Edge { int u, v; double w; };',
    'static class Edge { int u, v; double w; Edge(int u,int v,double w){this.u=u;this.v=v;this.w=w;} }',
    '',
  );
  const edgeList = (es: [number, number, number][]) =>
    choose(
      `vector<Edge>{${es.map(([u, v, w]) => `{${u},${v},${w}}`).join(',')}}`,
      `List.of(${es.map(([u, v, w]) => `new Edge(${u},${v},${w})`).join(',')})`,
      JSON.stringify(es.map(([u, v, w]) => ({ u, v, w }))),
    );

  add(
    'bellman-ford',
    `
    ${choose('vector<double> d; vector<int> p;', 'double[] d=new double[5]; int[] p=new int[5];', 'const d=[], p=[];')}
    check(bellmanFord(5, ${edgeList([
      [0, 1, 4],
      [0, 2, 5],
      [2, 1, -3],
      [1, 3, 2],
      [4, 3, -100],
    ])}, 0, d, p));
    check(d[0]==0 && d[1]==2 && d[2]==5 && d[3]==4 && d[4]==${inf});
    check(p[1]==2 && p[3]==1 && p[4]==-1);
    check(!bellmanFord(3, ${edgeList([
      [0, 1, 1],
      [1, 2, -3],
      [2, 0, 1],
    ])}, 0, d, p));
  `,
    edgeTypes,
  );

  add(
    'dag-shortest-paths',
    `
    ${choose('auto [d,p]', 'Paths res', 'const {d,parent:p}')} = dagShortestPaths(${weightedAdj(
      [
        [
          [1, 5],
          [2, 3],
        ],
        [
          [2, 2],
          [3, 6],
        ],
        [
          [3, 7],
          [4, 4],
          [5, 2],
        ],
        [
          [4, -1],
          [5, 1],
        ],
        [[5, -2]],
        [],
      ],
    )}, 1);
    ${javaAssign('double[] d=res.d; int[] p=res.parent;', target)}
    check(d[0]==${inf} && d[1]==0 && d[2]==2 && d[3]==6 && d[4]==5 && d[5]==3);
    check(p[0]==-1 && p[2]==1 && p[4]==3 && p[5]==4);
  `,
    arcTypes,
  );

  add(
    'prim',
    `
    ${choose('auto p', 'int[] p', 'const p')} = prim(${weightedAdj([
      [
        [1, 4],
        [2, 1],
      ],
      [
        [0, 4],
        [2, 2],
      ],
      [
        [0, 1],
        [1, 2],
      ],
      [[4, 3]],
      [[3, 3]],
    ])}, 0);
    check(p[0]==-1 && p[2]==0 && p[1]==2 && p[3]==-1 && p[4]==3);
  `,
    arcTypes,
  );

  add(
    'kruskal',
    `
    ${choose('auto tree', 'List<Edge> tree', 'const tree')} = kruskal(5, ${edgeList(
      [
        [0, 1, 4],
        [0, 2, 1],
        [2, 1, 2],
        [1, 2, 5],
        [3, 4, 3],
      ],
    )});
    check(${js ? 'tree.length' : 'tree.size()'} == 3);
    double total = ${choose('tree[0].w + tree[1].w + tree[2].w', 'tree.get(0).w + tree.get(1).w + tree.get(2).w', 'tree[0].w + tree[1].w + tree[2].w')};
    check(total == 6);
  `.replace(
      'double total',
      choose('double total', 'double total', 'const total'),
    ),
    edgeTypes,
  );

  add(
    'floyd-warshall',
    `
    ${choose('vector<vector<double>> w', 'double[][] w', 'const w')} = ${choose(
      `{{0,${inf},-2,${inf}},{4,0,3,${inf}},{${inf},${inf},0,2},{${inf},-1,${inf},0}}`,
      `new double[][]{{0,${inf},-2,${inf}},{4,0,3,${inf}},{${inf},${inf},0,2},{${inf},-1,${inf},0}}`,
      `[[0,Infinity,-2,Infinity],[4,0,3,Infinity],[Infinity,Infinity,0,2],[Infinity,-1,Infinity,0]]`,
    )};
    ${choose('auto d', 'double[][] d', 'const d')} = floydWarshall(w);
    check(d[0][1]==-1 && d[0][2]==-2 && d[0][3]==0);
    check(d[1][0]==4 && d[1][2]==2 && d[3][0]==3);
  `,
  );

  add(
    'transitive-closure',
    `
    ${choose('auto t', 'int[][] t', 'const t')} = transitiveClosure(${choose(
      '{{0,0,0,0},{0,0,1,1},{0,1,0,0},{1,0,1,0}}',
      'new int[][]{{0,0,0,0},{0,0,1,1},{0,1,0,0},{1,0,1,0}}',
      '[[0,0,0,0],[0,0,1,1],[0,1,0,0],[1,0,1,0]]',
    )});
    check(t[0][0]==1 && t[0][1]==0 && t[1][0]==1 && t[2][0]==1 && t[3][1]==1);
  `,
  );

  add(
    'johnson',
    `
    ${choose('auto res', 'double[][] d', 'const d')} = johnson(5, ${edgeList([
      [0, 1, 3],
      [0, 2, 8],
      [0, 4, -4],
      [1, 3, 1],
      [1, 4, 7],
      [2, 1, 4],
      [3, 0, 2],
      [3, 2, -5],
      [4, 3, 6],
    ])});
    ${cpp ? 'check(res.has_value()); auto& d = *res;' : 'check(d != null);'}
    check(d[0][0]==0 && d[0][1]==1 && d[0][2]==-3 && d[0][3]==2 && d[0][4]==-4);
    check(d[2][0]==7 && d[2][4]==3);
    check(johnson(2, ${edgeList([
      [0, 1, 1],
      [1, 0, -2],
    ])}) == ${missing});
  `,
    arcTypes + '\n' + edgeTypes,
  );

  const flowTypes = choose(
    'struct FlowEdge { int u, v, cap; }; struct Move { int edge; bool forward; int from, room; };',
    'static class FlowEdge { int u,v,cap; FlowEdge(int u,int v,int c){this.u=u;this.v=v;cap=c;} } static class Move { int edge; boolean forward; int from,room; Move(int e,boolean f,int fr,int r){edge=e;forward=f;from=fr;room=r;} }',
    '',
  );
  const flowEdges = (es: [number, number, number][]) =>
    choose(
      `vector<FlowEdge>{${es.map(([u, v, c]) => `{${u},${v},${c}}`).join(',')}}`,
      `List.of(${es.map(([u, v, c]) => `new FlowEdge(${u},${v},${c})`).join(',')})`,
      JSON.stringify(es.map(([u, v, cap]) => ({ u, v, cap }))),
    );

  add(
    'edmonds-karp',
    `
    ${choose('auto f', 'int[] f', 'const f')} = edmondsKarp(6, ${flowEdges([
      [0, 1, 16],
      [0, 2, 13],
      [1, 3, 12],
      [2, 1, 4],
      [2, 4, 14],
      [3, 2, 9],
      [3, 5, 20],
      [4, 3, 7],
      [4, 5, 4],
    ])}, 0, 5);
    check(f[0] + f[1] == 23 && f[6] + f[8] == 23);
    ${choose('auto cancel', 'int[] cancel', 'const cancel')} = edmondsKarp(6, ${flowEdges(
      [
        [0, 1, 1],
        [1, 2, 1],
        [2, 3, 1],
        [0, 4, 1],
        [4, 2, 1],
        [1, 5, 1],
        [5, 3, 1],
      ],
    )}, 0, 3);
    check(cancel[0] + cancel[3] == 2 && cancel[1] == 0);
  `,
    flowTypes,
  );

  for (const [id, fn] of [
    ['bipartite-matching', 'bipartiteMatching'],
    ['hopcroft-karp', 'hopcroftKarp'],
  ] as const) {
    add(
      id,
      `
      ${choose('auto mate', 'int[] mate', 'const mate')} = ${fn}(
        ${choose('vector<int>{0,1,2,3}', 'new int[]{0,1,2,3}', '[0,1,2,3]')},
        ${adjInt([[4, 5], [4], [5, 6], [6, 7], [0, 1], [0, 2], [2, 3], [3]])}
      );
      check(mate[0]==5 && mate[1]==4 && mate[2]==6 && mate[3]==7);
      check(mate[4]==1 && mate[5]==0 && mate[6]==2 && mate[7]==3);
    `,
    );
  }

  add(
    'gale-shapley',
    `
    ${choose('auto partner', 'int[] partner', 'const partner')} = galeShapley(
      ${choose('{{0,1,2},{0,2,1},{1,0,2}}', 'new int[][]{{0,1,2},{0,2,1},{1,0,2}}', '[[0,1,2],[0,2,1],[1,0,2]]')},
      ${choose('{{2,1,0},{0,2,1},{1,0,2}}', 'new int[][]{{2,1,0},{0,2,1},{1,0,2}}', '[[2,1,0],[0,2,1],[1,0,2]]')}
    );
    check(partner[0]==2 && partner[1]==0 && partner[2]==1);
  `,
  );

  add(
    'hungarian',
    `
    ${choose('vector<vector<double>> w', 'double[][] w', 'const w')} = ${choose(
      '{{3,8,4,6},{7,2,9,5},{6,4,5,8},{2,7,3,4}}',
      'new double[][]{{3,8,4,6},{7,2,9,5},{6,4,5,8},{2,7,3,4}}',
      '[[3,8,4,6],[7,2,9,5],[6,4,5,8],[2,7,3,4]]',
    )};
    ${choose('auto m', 'int[] m', 'const m')} = hungarian(w);
    check(w[0][m[0]] + w[1][m[1]] + w[2][m[2]] + w[3][m[3]] == 28);
  `,
  );

  add(
    'approx-vertex-cover',
    `
    ${choose('auto c', 'Set<Integer> c', 'const c')} = approxVertexCover(${choose(
      '{{0,1},{1,2},{2,2},{2,3}}',
      'List.of(new int[]{0,1}, new int[]{1,2}, new int[]{2,2}, new int[]{2,3})',
      '[[0,1],[1,2],[2,2],[2,3]]',
    )});
    check(${choose('c == set<int>({0,1,2})', 'c.equals(Set.of(0,1,2))', 'c.size === 3 && c.has(0) && c.has(1) && c.has(2)')});
  `,
  );

  add(
    'approx-tsp-tour',
    `
    ${choose('auto tour', 'List<Integer> tour', 'const tour')} = approxTspTour(${choose(
      '{{0,0},{0,3},{4,0},{4,3}}',
      'new double[][]{{0,0},{0,3},{4,0},{4,3}}',
      '[[0,0],[0,3],[4,0],[4,3]]',
    )});
    ${choose(
      'check(tour == vector<int>({0,1,2,3,0}));',
      'check(tour.equals(List.of(0,1,2,3,0)));',
      'check(tour.join() === "0,1,2,3,0");',
    )}
  `,
  );

  return cases;
}

function javaAssign(line: string, target: Target) {
  return target === 'java' ? line : '';
}

it('executes JavaScript batch11e listings in isolated contexts', () => {
  for (const { id, source, test } of examples('javascript')) {
    new Script(source + '\n' + test, { filename: id }).runInNewContext(
      {
        check: (ok: boolean) => expect(ok, id).toBe(true),
      },
      { timeout: 2000 },
    );
  }
});

function program(target: 'cpp' | 'java') {
  const cpp = target === 'cpp';
  const cases = examples(target);
  return [
    cpp
      ? `#include <algorithm>
#include <cassert>
#include <cmath>
#include <deque>
#include <limits>
#include <optional>
#include <queue>
#include <set>
#include <stdexcept>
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
  'compiles and runs the %s batch11e listings',
  { timeout: 65_000 },
  (target) => {
    const cwd = mkdtempSync(join(tmpdir(), 'batch11e-'));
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
