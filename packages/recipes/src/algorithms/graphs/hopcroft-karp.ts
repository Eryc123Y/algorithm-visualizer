/**
 * Hopcroft–Karp maximum bipartite matching (CLRS 25.1). The simple method
 * flips one augmenting path at a time; here each phase flips many. One
 * breadth-first search from all the free vertices on the left, along
 * unmatched edges to the right and matched edges back, puts the vertices
 * in layers and finds the length of the shortest augmenting paths. Depth-
 * first searches through the layers then find a maximal set of vertex-
 * disjoint paths of that length, and all of them are flipped. The length
 * grows every phase, so there are O(√V) phases. The graph must be
 * bipartite.
 */
import { z } from 'zod';

import { defineAlgorithm } from '../../algorithm.ts';
import type { Text } from '../../text.ts';
import { declareBipartite, edgesByPair, sides } from './bipartite-matching.ts';
import { adjacency, Graph, graphOf, type GraphInput } from './graph.ts';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export const hopcroftKarp = defineAlgorithm({
  id: 'hopcroft-karp',
  title: { en: 'Hopcroft–Karp matching', zh: 'Hopcroft–Karp 匹配' },
  topic: 'graphs',
  summary: {
    en: 'Finds a maximum matching in a bipartite graph in phases: a breadth-first search from every free vertex finds the length of the shortest augmenting paths, and depth-first searches through its layers flip a maximal set of disjoint ones at once.',
    zh: '分阶段求二分图的最大匹配：从所有未匹配顶点出发的广度优先搜索求出最短增广路径的长度，再沿着分层做深度优先搜索，一次翻转一组极大的互不相交的增广路径。',
  },
  input: z.strictObject({
    graph: Graph.describe(
      'A bipartite graph; its edges are taken as undirected, the first vertex of each part goes on the left, and a vertex with no edges on the shorter side.',
    ),
  }),
  main: 'graph',
  examples: [
    {
      graph: {
        nodes: ['a', 'b', 'c', 'd', 'p', 'q', 'r', 's'],
        edges: [
          ['a', 'p'],
          ['a', 'q'],
          ['b', 'p'],
          ['c', 'q'],
          ['c', 'r'],
          ['d', 'r'],
          ['d', 's'],
        ],
      },
    },
  ],
  code: {
    pseudocode: `
      HOPCROFT-KARP(G)  // G's vertices split into L and R
          M = an empty set of edges  // @start
          while true
              layer the vertices by BFS from the free vertices of L, out of L by edges not in M, back by edges in M  // @layer
              if the search reaches no free vertex of R
                  return M  // @done
              P = a maximal set of vertex-disjoint shortest augmenting paths, by DFS through the layers  // @path
              M = M with the edges of every path in P flipped in or out  // @augment
    `,
    python: `
      def hopcroft_karp(left, adj):
          mate = {}  # @start
          while True:
              layer = bfs_layers(left, adj, mate)  # @layer
              if layer is None:
                  return mate  # @done
              paths = disjoint_paths(left, adj, mate, layer)  # @path
              for p in paths:  # @augment
                  for a, b in zip(p[::2], p[1::2]):
                      mate[a], mate[b] = b, a
    `,
    cpp: `
      vector<int> bfsLayers(
          const vector<int>& left,
          const vector<vector<int>>& adj,
          const vector<int>& mate,
          int& shortest
      ) {
          vector<int> layer(adj.size(), -1);
          shortest = int(adj.size()) + 1;
          queue<int> q;
          for (int u : left) {
              if (mate[u] < 0) {
                  layer[u] = 0;
                  q.push(u);
              }
          }
          while (!q.empty()) {
              int x = q.front(); q.pop();
              if (layer[x] + 1 > shortest) {
                  break;
              }
              for (int y : adj[x]) {
                  if (mate[x] == y || layer[y] >= 0) {
                      continue;
                  }
                  layer[y] = layer[x] + 1;
                  int z = mate[y];
                  if (z < 0) {
                      shortest = layer[y];
                  } else if (layer[z] < 0) {
                      layer[z] = layer[x] + 2;
                      q.push(z);
                  }
              }
          }
          if (shortest > int(adj.size())) {
              return {};
          }
          return layer;
      }

      bool dfsPath(
          int x,
          int shortest,
          const vector<vector<int>>& adj,
          const vector<int>& mate,
          const vector<int>& layer,
          vector<bool>& used,
          vector<int>& path
      ) {
          used[x] = true;
          for (int y : adj[x]) {
              if (used[y] || mate[x] == y || layer[y] != layer[x] + 1) {
                  continue;
              }
              used[y] = true;
              int z = mate[y];
              if (z < 0) {
                  if (layer[y] == shortest) {
                      path.push_back(x);
                      path.push_back(y);
                      return true;
                  }
                  continue;
              }
              if (!used[z] && layer[z] == layer[x] + 2) {
                  path.push_back(x);
                  path.push_back(y);
                  if (dfsPath(z, shortest, adj, mate, layer, used, path)) {
                      return true;
                  }
                  path.pop_back();
                  path.pop_back();
              }
          }
          return false;
      }

      vector<vector<int>> disjointPaths(
          const vector<int>& left,
          const vector<vector<int>>& adj,
          const vector<int>& mate,
          const vector<int>& layer,
          int shortest
      ) {
          vector<bool> used(adj.size(), false);
          vector<vector<int>> paths;
          for (int u : left) {
              if (mate[u] < 0 && !used[u]) {
                  vector<int> p;
                  if (dfsPath(u, shortest, adj, mate, layer, used, p)) {
                      paths.push_back(p);
                  }
              }
          }
          return paths;
      }

      vector<int> hopcroftKarp(const vector<int>& left, const vector<vector<int>>& adj) {
          vector<int> mate(adj.size(), -1);  // @start
          while (true) {
              int shortest = 0;
              vector<int> layer = bfsLayers(left, adj, mate, shortest);  // @layer
              if (layer.empty()) {
                  return mate;  // @done
              }
              vector<vector<int>> paths = disjointPaths(left, adj, mate, layer, shortest);  // @path
              for (const vector<int>& p : paths) {  // @augment
                  for (int k = 0; k + 1 < int(p.size()); k += 2) {
                      mate[p[k]] = p[k + 1];
                      mate[p[k + 1]] = p[k];
                  }
              }
          }
      }
    `,
    java: `
      static int[] bfsLayers(int[] left, List<List<Integer>> adj, int[] mate, int[] outShortest) {
          int[] layer = new int[adj.size()];
          Arrays.fill(layer, -1);
          int shortest = adj.size() + 1;
          Deque<Integer> q = new ArrayDeque<>();
          for (int u : left) {
              if (mate[u] < 0) {
                  layer[u] = 0;
                  q.addLast(u);
              }
          }
          while (!q.isEmpty()) {
              int x = q.removeFirst();
              if (layer[x] + 1 > shortest) {
                  break;
              }
              for (int y : adj.get(x)) {
                  if (mate[x] == y || layer[y] >= 0) {
                      continue;
                  }
                  layer[y] = layer[x] + 1;
                  int z = mate[y];
                  if (z < 0) {
                      shortest = layer[y];
                  } else if (layer[z] < 0) {
                      layer[z] = layer[x] + 2;
                      q.addLast(z);
                  }
              }
          }
          if (shortest > adj.size()) {
              return null;
          }
          outShortest[0] = shortest;
          return layer;
      }

      static boolean dfsPath(
          int x,
          int shortest,
          List<List<Integer>> adj,
          int[] mate,
          int[] layer,
          boolean[] used,
          List<Integer> path
      ) {
          used[x] = true;
          for (int y : adj.get(x)) {
              if (used[y] || mate[x] == y || layer[y] != layer[x] + 1) {
                  continue;
              }
              used[y] = true;
              int z = mate[y];
              if (z < 0) {
                  if (layer[y] == shortest) {
                      path.add(x);
                      path.add(y);
                      return true;
                  }
                  continue;
              }
              if (!used[z] && layer[z] == layer[x] + 2) {
                  path.add(x);
                  path.add(y);
                  if (dfsPath(z, shortest, adj, mate, layer, used, path)) {
                      return true;
                  }
                  path.remove(path.size() - 1);
                  path.remove(path.size() - 1);
              }
          }
          return false;
      }

      static List<List<Integer>> disjointPaths(
          int[] left,
          List<List<Integer>> adj,
          int[] mate,
          int[] layer,
          int shortest
      ) {
          boolean[] used = new boolean[adj.size()];
          List<List<Integer>> paths = new ArrayList<>();
          for (int u : left) {
              if (mate[u] < 0 && !used[u]) {
                  List<Integer> p = new ArrayList<>();
                  if (dfsPath(u, shortest, adj, mate, layer, used, p)) {
                      paths.add(p);
                  }
              }
          }
          return paths;
      }

      static int[] hopcroftKarp(int[] left, List<List<Integer>> adj) {
          int[] mate = new int[adj.size()];  // @start
          Arrays.fill(mate, -1);
          while (true) {
              int[] shortest = {0};
              int[] layer = bfsLayers(left, adj, mate, shortest);  // @layer
              if (layer == null) {
                  return mate;  // @done
              }
              List<List<Integer>> paths = disjointPaths(left, adj, mate, layer, shortest[0]);  // @path
              for (List<Integer> p : paths) {  // @augment
                  for (int k = 0; k + 1 < p.size(); k += 2) {
                      mate[p.get(k)] = p.get(k + 1);
                      mate[p.get(k + 1)] = p.get(k);
                  }
              }
          }
      }
    `,
    javascript: `
      function bfsLayers(left, adj, mate) {
          const layer = Array(adj.length).fill(-1);
          let shortest = Infinity;
          const q = [];
          for (const u of left) {
              if (mate[u] < 0) {
                  layer[u] = 0;
                  q.push(u);
              }
          }
          while (q.length > 0) {
              const x = q.shift();
              if (layer[x] + 1 > shortest) {
                  break;
              }
              for (const y of adj[x]) {
                  if (mate[x] === y || layer[y] >= 0) {
                      continue;
                  }
                  layer[y] = layer[x] + 1;
                  const z = mate[y];
                  if (z < 0) {
                      shortest = layer[y];
                  } else if (layer[z] < 0) {
                      layer[z] = layer[x] + 2;
                      q.push(z);
                  }
              }
          }
          return shortest === Infinity ? null : { layer, shortest };
      }

      function disjointPaths(left, adj, mate, { layer, shortest }) {
          const used = Array(adj.length).fill(false);
          function search(x) {
              used[x] = true;
              for (const y of adj[x]) {
                  if (used[y] || mate[x] === y || layer[y] !== layer[x] + 1) {
                      continue;
                  }
                  used[y] = true;
                  const z = mate[y];
                  if (z < 0) {
                      if (layer[y] === shortest) {
                          return [x, y];
                      }
                      continue;
                  }
                  if (!used[z] && layer[z] === layer[x] + 2) {
                      const rest = search(z);
                      if (rest !== null) {
                          return [x, y, ...rest];
                      }
                  }
              }
              return null;
          }
          const paths = [];
          for (const u of left) {
              if (mate[u] < 0 && !used[u]) {
                  const p = search(u);
                  if (p !== null) {
                      paths.push(p);
                  }
              }
          }
          return paths;
      }

      function hopcroftKarp(left, adj) {
          const mate = Array(adj.length).fill(-1);  // @start
          while (true) {
              const info = bfsLayers(left, adj, mate);  // @layer
              if (info === null) {
                  return mate;  // @done
              }
              const paths = disjointPaths(left, adj, mate, info);  // @path
              for (const p of paths) {  // @augment
                  for (let k = 0; k + 1 < p.length; k += 2) {
                      mate[p[k]] = p[k + 1];
                      mate[p[k + 1]] = p[k];
                  }
              }
          }
      }
    `,
  },
  run(input, trace) {
    const g: GraphInput = { ...graphOf(input.graph), directed: false };
    const { left, right } = sides(g);
    const edgeOf = edgesByPair(g);
    const adj = adjacency(g);
    const graph = trace.add('g', declareBipartite(g, left, right));
    const mate = new Map<string, string>();
    trace.step(
      'start',
      g.edges.length === 0
        ? {
            en: 'No edge joins two vertices, so none can be matched.',
            zh: '没有边连接两个顶点，所以无法匹配。',
          }
        : {
            en: `Split the vertices into two sides, ${left.join(' ')} and ${right.join(' ')}: every edge joins the two. Start with no edge matched.`,
            zh: `把顶点分成两边，${left.join(' ')} 和 ${right.join(' ')}：每条边都连接两边。开始时没有边被匹配。`,
          },
    );
    for (const v of left) graph.group({ node: v, group: 0 });
    for (const v of right) graph.group({ node: v, group: 1 });

    let noted = new Set<string>();
    for (let phase = 1; ; phase++) {
      const free = left.filter((u) => !mate.has(u));
      const { layer, shortest } = layers(free, adj, mate);
      trace.step('layer', layerText(phase, free, shortest), {
        vars: { phase },
      });
      for (const v of g.nodes)
        if (layer.has(v))
          graph.annotate({ node: v, text: String(layer.get(v)) });
        else if (noted.has(v)) graph.annotate({ node: v, text: null });
      noted = new Set(layer.keys());

      if (shortest === Infinity) {
        const size = mate.size / 2;
        trace.step(
          'done',
          size === 0
            ? {
                en: 'No augmenting path is left, and the matching is empty.',
                zh: '已经没有增广路径，匹配为空。',
              }
            : {
                en: `The ${plural(size, 'marked edge')} ${size === 1 ? 'forms' : 'form'} a maximum matching, found in ${plural(phase - 1, 'phase')}.`,
                zh: `标出的 ${size} 条边构成一个最大匹配，用了 ${phase - 1} 个阶段找到。`,
              },
        );
        for (const v of noted) graph.annotate({ node: v, text: null });
        return { results: [size] };
      }

      const paths = disjointPaths(free, adj, mate, layer, shortest);
      paths.forEach((p, k) => {
        trace.step(
          'path',
          {
            en: `Depth-first search from ${p[0]} through the layers finds ${p.join(' – ')}, of ${plural(shortest, 'edge')}${k === 0 ? '' : `, sharing no vertex with the ${plural(k, 'path')} before it`}.`,
            zh: `从 ${p[0]} 出发沿着分层做深度优先搜索，找到 ${p.join(' – ')}，共 ${shortest} 条边${k === 0 ? '' : `，与前面的 ${k} 条路径没有公共顶点`}。`,
          },
          { vars: { phase } },
        );
        graph.pointer({ name: 'u', node: p[0]! }).highlight({
          nodes: p,
          edges: p.slice(1).map((v, i) => edgeOf.get(`${p[i]} ${v}`)!),
        });
      });
      const before = mate.size / 2;
      trace.step('augment', augmentText(free, paths, shortest, before), {
        vars: { phase },
      });
      graph
        .pointer({ name: 'u', node: null })
        .highlight({ nodes: paths.flat() });
      for (const p of paths)
        for (let k = 0; k + 1 < p.length; k++) {
          const [a, b] = [p[k]!, p[k + 1]!];
          const edge = edgeOf.get(`${a} ${b}`)!;
          if (k % 2 === 0) {
            mate.set(a, b);
            mate.set(b, a);
            graph.markEdge({ edge, mark: 'selected' });
          } else graph.markEdge({ edge, mark: null });
        }
    }
  },
});

type Adjacency = ReturnType<typeof adjacency>;

/**
 * Breadth-first layers from the free vertices on the left, out by edges
 * not matched and back by matched ones, up to the first layer that holds
 * a free vertex on the right; `shortest` is that layer, or Infinity.
 */
function layers(
  free: readonly string[],
  adj: Adjacency,
  mate: ReadonlyMap<string, string>,
): { layer: Map<string, number>; shortest: number } {
  const layer = new Map<string, number>(free.map((u) => [u, 0]));
  let shortest = Infinity;
  const queue = [...free];
  while (queue.length > 0) {
    const x = queue.shift()!;
    const d = layer.get(x)!;
    if (d + 1 > shortest) break;
    for (const { to: y } of adj.get(x)!) {
      if (mate.get(x) === y || layer.has(y)) continue;
      layer.set(y, d + 1);
      const z = mate.get(y);
      if (z === undefined) shortest = d + 1;
      else if (!layer.has(z)) {
        layer.set(z, d + 2);
        queue.push(z);
      }
    }
  }
  // Layers past the shortest paths play no part.
  for (const [v, d] of layer) if (d > shortest) layer.delete(v);
  return { layer, shortest };
}

/**
 * A maximal set of vertex-disjoint augmenting paths of length `shortest`,
 * each found by depth-first search from a free vertex on the left, going
 * one layer deeper at every edge. A vertex on a path, or one a search has
 * left without success, is not entered again in this phase.
 */
function disjointPaths(
  free: readonly string[],
  adj: Adjacency,
  mate: ReadonlyMap<string, string>,
  layer: ReadonlyMap<string, number>,
  shortest: number,
): string[][] {
  const used = new Set<string>();
  const search = (x: string): string[] | undefined => {
    used.add(x);
    const d = layer.get(x)!;
    for (const { to: y } of adj.get(x)!) {
      if (used.has(y) || mate.get(x) === y || layer.get(y) !== d + 1) continue;
      used.add(y);
      const z = mate.get(y);
      if (z === undefined) {
        if (d + 1 === shortest) return [x, y];
        continue;
      }
      if (used.has(z) || layer.get(z) !== d + 2) continue;
      const rest = search(z);
      if (rest !== undefined) return [x, y, ...rest];
    }
    return undefined;
  };
  return free.flatMap((u) => {
    if (used.has(u)) return [];
    const p = search(u);
    return p === undefined ? [] : [p];
  });
}

function layerText(
  phase: number,
  free: readonly string[],
  shortest: number,
): Text {
  if (free.length === 0)
    return {
      en: `Phase ${phase}: every vertex on the left is matched, so no augmenting path is left.`,
      zh: `第 ${phase} 阶段：左边的每个顶点都已匹配，所以没有增广路径了。`,
    };
  const from = {
    en: `Phase ${phase}: breadth-first search from the free vertices on the left, ${free.join(' ')}, along unmatched edges to the right and matched edges back, puts each vertex it reaches in a layer, its note.`,
    zh: `第 ${phase} 阶段：从左边的未匹配顶点 ${free.join(' ')} 出发做广度优先搜索，沿未匹配边到右边、沿匹配边回到左边，把到达的每个顶点放进一层，层号标在顶点旁。`,
  };
  return shortest === Infinity
    ? {
        en: `${from.en} It reaches no free vertex on the right: no augmenting path is left.`,
        zh: `${from.zh}搜索到达不了右边的未匹配顶点：没有增广路径了。`,
      }
    : {
        en: `${from.en} A free vertex on the right is first reached in layer ${shortest}, so the shortest augmenting paths have ${plural(shortest, 'edge')}.`,
        zh: `${from.zh}右边的未匹配顶点最早在第 ${shortest} 层到达，所以最短的增广路径有 ${shortest} 条边。`,
      };
}

function augmentText(
  free: readonly string[],
  paths: readonly (readonly string[])[],
  shortest: number,
  before: number,
): Text {
  const rest = free.filter((u) => !paths.some((p) => p[0] === u));
  const k = paths.length;
  const left = {
    en:
      rest.length === 0
        ? ''
        : `${rest.join(' ')} ${rest.length === 1 ? 'has' : 'have'} no such path that shares no vertex with these. `,
    zh:
      rest.length === 0
        ? ''
        : `${rest.join(' ')} 没有与这些路径不相交的这样的路径。`,
  };
  const flip =
    shortest === 1
      ? k === 1
        ? { en: 'Match the pair', zh: '匹配这一对' }
        : { en: `Match the ${k} pairs at once`, zh: `同时匹配这 ${k} 对` }
      : k === 1
        ? {
            en: 'Flip the path: its unmatched edges go in and its matched ones out',
            zh: '翻转这条路径：它的未匹配边加入匹配，匹配边移出',
          }
        : {
            en: `Flip all ${k} paths at once: their unmatched edges go in and their matched ones out`,
            zh: `同时翻转这 ${k} 条路径：它们的未匹配边加入匹配，匹配边移出`,
          };
  return {
    en: `${left.en}${flip.en}, so the matching grows from ${before} to ${before + k}.`,
    zh: `${left.zh}${flip.zh}，匹配的大小从 ${before} 增加到 ${before + k}。`,
  };
}
