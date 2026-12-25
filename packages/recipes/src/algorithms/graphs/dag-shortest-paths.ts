/**
 * Single-source shortest paths in a directed acyclic graph (CLRS 22.4):
 * take the vertices in topological order and relax the edges out of each
 * once. A vertex's distance is final when its turn comes, since every
 * edge into it leaves a vertex before it. Weights may be negative; a
 * graph with a cycle is refused, naming the cycle.
 */
import { z } from 'zod';

import { defineAlgorithm } from '../../algorithm.ts';
import {
  adjacency,
  declareGraph,
  Graph,
  graphOf,
  plus,
  startOf,
  type GraphInput,
} from './graph.ts';
import { checkAcyclic } from './topological-sort.ts';

/** A topological order: reverse finishing order of a depth-first search. */
export function topologicalOrder(g: GraphInput): string[] {
  const adj = adjacency(g);
  const seen = new Set<string>();
  const finished: string[] = [];
  const visit = (u: string): void => {
    seen.add(u);
    for (const { to } of adj.get(u)!) if (!seen.has(to)) visit(to);
    finished.push(u);
  };
  for (const u of g.nodes) if (!seen.has(u)) visit(u);
  return finished.reverse();
}

/**
 * A distance for narrations and notes: ∞, or the number rounded to 12
 * significant digits, so sums of decimals print as written, with a true
 * minus sign, as `plus` writes them.
 */
export const num = (x: number): string => {
  if (x === Infinity) return '∞';
  const r = Number(x.toPrecision(12));
  return r < 0 ? `−${-r}` : String(r);
};

/** CLRS's Figure 22.6, with letters for its vertices. */
export const DAG_EXAMPLE: z.output<typeof Graph> = {
  directed: true,
  nodes: ['r', 's', 't', 'x', 'y', 'z'],
  edges: [
    ['r', 's', 5],
    ['r', 't', 3],
    ['s', 't', 2],
    ['s', 'x', 6],
    ['t', 'x', 7],
    ['t', 'y', 4],
    ['t', 'z', 2],
    ['x', 'y', -1],
    ['x', 'z', 1],
    ['y', 'z', -2],
  ],
};

export const dagShortestPaths = defineAlgorithm({
  id: 'dag-shortest-paths',
  title: { en: 'Shortest paths in a DAG', zh: '有向无环图中的最短路径' },
  topic: 'graphs',
  summary: {
    en: 'Finds shortest paths from a source in a directed acyclic graph, even with negative weights, by relaxing the edges out of each vertex once, in topological order.',
    zh: '在有向无环图中求从一个源点出发的最短路径，允许边权为负：按拓扑序，把每个顶点发出的边各松弛一次。',
  },
  input: z.strictObject({
    graph: Graph.describe(
      'A graph whose edges are taken as directed, with no cycle.',
    ),
    source: z
      .string()
      .optional()
      .describe(
        'The node to measure distances from; by default the first node.',
      ),
  }),
  main: 'graph',
  examples: [{ graph: DAG_EXAMPLE, source: 's' }],
  code: {
    pseudocode: `
      DAG-SHORTEST-PATHS(G, w, s)
          put the vertices in an order where every edge goes forward  // @sort
          for each vertex v in G.V
              d[v] = ∞
              π[v] = NIL
          d[s] = 0  // @start
          for each vertex u, taken in that order  // @vertex
              for each edge (u, v) in G.E
                  if d[u] + w(u, v) < d[v]  // @relax
                      d[v] = d[u] + w(u, v)  // @improve
                      π[v] = u
          return d, π  // @done
    `,
    python: `
      def dag_shortest_paths(g, s):
          order = topological_sort(g)  # @sort
          d = {v: float('inf') for v in g}
          parent = {v: None for v in g}
          d[s] = 0  # @start
          for u in order:  # @vertex
              for v, w in g.out_edges(u):
                  if d[u] + w < d[v]:  # @relax
                      d[v] = d[u] + w  # @improve
                      parent[v] = u
          return d, parent  # @done
    `,
    cpp: `
      // Each arc has a target vertex to and weight w.
      void dfsOrder(
          const vector<vector<Arc>>& adj,
          int u,
          vector<bool>& seen,
          deque<int>& order
      ) {
          seen[u] = true;
          for (const Arc& e : adj[u]) {
              if (!seen[e.to]) {
                  dfsOrder(adj, e.to, seen, order);
              }
          }
          order.push_front(u);
      }

      deque<int> topologicalSort(const vector<vector<Arc>>& adj) {
          int n = int(adj.size());
          vector<bool> seen(n, false);
          deque<int> order;
          for (int u = 0; u < n; u++) {
              if (!seen[u]) {
                  dfsOrder(adj, u, seen, order);
              }
          }
          return order;
      }

      pair<vector<double>, vector<int>> dagShortestPaths(const vector<vector<Arc>>& adj, int s) {
          int n = int(adj.size());
          deque<int> order = topologicalSort(adj);  // @sort
          vector<double> d(n, numeric_limits<double>::infinity());
          vector<int> parent(n, -1);
          d[s] = 0;  // @start
          for (int u : order) {  // @vertex
              for (const Arc& e : adj[u]) {
                  if (d[u] + e.w < d[e.to]) {  // @relax
                      d[e.to] = d[u] + e.w;  // @improve
                      parent[e.to] = u;
                  }
              }
          }
          return {d, parent};  // @done
      }
    `,
    java: `
      // Each arc has a target vertex to and weight w.
      static void dfsOrder(
          List<List<Arc>> adj,
          int u,
          boolean[] seen,
          Deque<Integer> order
      ) {
          seen[u] = true;
          for (Arc e : adj.get(u)) {
              if (!seen[e.to]) {
                  dfsOrder(adj, e.to, seen, order);
              }
          }
          order.addFirst(u);
      }

      static Deque<Integer> topologicalSort(List<List<Arc>> adj) {
          int n = adj.size();
          boolean[] seen = new boolean[n];
          Deque<Integer> order = new ArrayDeque<>();
          for (int u = 0; u < n; u++) {
              if (!seen[u]) {
                  dfsOrder(adj, u, seen, order);
              }
          }
          return order;
      }

      static Paths dagShortestPaths(List<List<Arc>> adj, int s) {
          int n = adj.size();
          Deque<Integer> order = topologicalSort(adj);  // @sort
          double[] d = new double[n];
          int[] parent = new int[n];
          Arrays.fill(d, Double.POSITIVE_INFINITY);
          Arrays.fill(parent, -1);
          d[s] = 0;  // @start
          for (int u : order) {  // @vertex
              for (Arc e : adj.get(u)) {
                  if (d[u] + e.w < d[e.to]) {  // @relax
                      d[e.to] = d[u] + e.w;  // @improve
                      parent[e.to] = u;
                  }
              }
          }
          return new Paths(d, parent);  // @done
      }
    `,
    javascript: `
      // Each arc has a target vertex to and weight w.
      function topologicalSort(adj) {
          const n = adj.length;
          const seen = Array(n).fill(false);
          const order = [];
          function visit(u) {
              seen[u] = true;
              for (const { to: v } of adj[u]) {
                  if (!seen[v]) {
                      visit(v);
                  }
              }
              order.unshift(u);
          }
          for (let u = 0; u < n; u++) {
              if (!seen[u]) {
                  visit(u);
              }
          }
          return order;
      }

      function dagShortestPaths(adj, s) {
          const n = adj.length;
          const order = topologicalSort(adj);  // @sort
          const d = Array(n).fill(Infinity), parent = Array(n).fill(-1);
          d[s] = 0;  // @start
          for (const u of order) {  // @vertex
              for (const { to: v, w } of adj[u]) {
                  if (d[u] + w < d[v]) {  // @relax
                      d[v] = d[u] + w;  // @improve
                      parent[v] = u;
                  }
              }
          }
          return { d, parent };  // @done
      }
    `,
  },
  run(input, trace) {
    const g: GraphInput = { ...graphOf(input.graph), directed: true };
    checkAcyclic(g);
    const s = startOf(g, input.source);
    const order = topologicalOrder(g);
    const graph = trace.add('g', declareGraph(g, true, { from: order[0]! }));
    const list = trace.add('order', {
      kind: 'array',
      place: 'side',
      label: trace.say({ en: 'topological order', zh: '拓扑序' }),
      initial: order.map((v) => ({ id: `o-${v}`, value: v })),
    });
    const adj = adjacency(g);
    const d = new Map(g.nodes.map((v) => [v, v === s ? 0 : Infinity]));
    const via = new Map<string, string>();
    trace.step('sort', {
      en: `Sort the vertices topologically, by a depth-first search: ${order.join(', ')}. Every edge goes forward in this order.`,
      zh: `用深度优先搜索对顶点做拓扑排序：${order.join(', ')}。在这个顺序中，每条边都指向前方。`,
    });
    trace.step('start', {
      en: `Every distance is ∞, except ${s}'s, which is 0.`,
      zh: `除 ${s} 的距离为 0 外，每个顶点的距离都是 ∞。`,
    });
    for (const v of g.nodes) graph.annotate({ node: v, text: num(d.get(v)!) });
    order.forEach((u, k) => {
      const du = d.get(u)!;
      if (du === Infinity) {
        trace.step('vertex', {
          en: `${u} is next, but no path from ${s} reaches it: its edges improve nothing.`,
          zh: `下一个是 ${u}，但从 ${s} 没有路径到达它：它的边改进不了任何距离。`,
        });
        list.highlight({ indices: [k] });
        graph.pointer({ name: 'u', node: u });
        return;
      }
      trace.step('vertex', {
        en: `${u} is next: every edge into it has been relaxed, so its distance ${num(du)} is final. Relax the edges out of it.`,
        zh: `下一个是 ${u}：进入它的边都已松弛，所以它的距离 ${num(du)} 已经确定。松弛它发出的边。`,
      });
      list.highlight({ indices: [k] });
      graph.pointer({ name: 'u', node: u }).settle({ node: u });
      for (const { to: v, weight: w, edge } of adj.get(u)!) {
        const before = d.get(v)!;
        if (du + w >= before) {
          trace.step('relax', {
            en: `${num(du)} ${plus(w)} = ${num(du + w)} is not less than ${num(before)}: ${v} keeps its distance.`,
            zh: `${num(du)} ${plus(w)} = ${num(du + w)} 不小于 ${num(before)}：${v} 保持原来的距离。`,
          });
          graph.highlight({ nodes: [v], edges: [edge] });
          continue;
        }
        d.set(v, du + w);
        trace.step('improve', {
          en: `${num(du)} ${plus(w)} = ${num(du + w)} is less than ${num(before)}: ${v} improves to ${num(du + w)}, through ${u}.`,
          zh: `${num(du)} ${plus(w)} = ${num(du + w)} 小于 ${num(before)}：${v} 经由 ${u} 改进为 ${num(du + w)}。`,
        });
        graph
          .highlight({ nodes: [v], edges: [edge] })
          .annotate({ node: v, text: num(du + w) });
        const old = via.get(v);
        if (old !== undefined) graph.markEdge({ edge: old, mark: null });
        via.set(v, edge);
        graph.markEdge({ edge, mark: 'selected' });
      }
    });
    trace.step('done', {
      en: 'Every vertex has had its turn: the distances are final, and the marked edges form a shortest-path tree.',
      zh: '每个顶点都已处理：所有距离都已确定，标出的边构成一棵最短路径树。',
    });
    graph.pointer({ name: 'u', node: null });
  },
});
