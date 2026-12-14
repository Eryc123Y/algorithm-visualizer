/**
 * The `skipList` kind in the property tests (ADR 0047): random declarations
 * and actions, a plain model of the data and marks written from the ADR,
 * and the invariants every state keeps.
 */
import {
  LIMITS,
  MAX_SKIP_LIST_LEVEL,
  SKIP_LIST_HEAD,
  type Scalar,
  type StructureDecl,
} from '@algomotion/spec';

import type { SkipListCell, SkipListState } from '../../src/index.ts';
import type { Dice } from './random.ts';

type Fields = Record<string, unknown>;

export interface SkipListModel {
  readonly kind: 'skipList';
  readonly maxLevel: number;
  readonly nodes: readonly {
    readonly id: string;
    readonly value: Scalar;
    readonly height: number;
  }[];
  readonly highlightNodes?: readonly string[];
  readonly cells?: readonly SkipListCell[];
  readonly links?: readonly SkipListCell[];
  readonly settled: readonly string[];
  readonly pointers: Readonly<Record<string, string>>;
}

function withStepMarks(
  m: SkipListModel,
  highlightNodes?: readonly string[],
  cells?: readonly SkipListCell[],
  links?: readonly SkipListCell[],
): SkipListModel {
  return {
    kind: 'skipList',
    maxLevel: m.maxLevel,
    nodes: m.nodes,
    ...(highlightNodes !== undefined && highlightNodes.length > 0
      ? { highlightNodes }
      : {}),
    ...(cells !== undefined && cells.length > 0 ? { cells } : {}),
    ...(links !== undefined && links.length > 0 ? { links } : {}),
    settled: m.settled,
    pointers: m.pointers,
  };
}

export function initSkipListModel(
  decl: Extract<StructureDecl, { kind: 'skipList' }>,
): SkipListModel {
  return {
    kind: 'skipList',
    maxLevel: decl.maxLevel,
    nodes: decl.nodes.map((n) => ({
      id: n.id,
      value: n.value,
      height: n.height,
    })),
    settled: [],
    pointers: {},
  };
}

export function beginSkipListModelStep(m: SkipListModel): SkipListModel {
  return withStepMarks(m, undefined, undefined, undefined);
}

export function skipListDecl(r: Dice, label: object): StructureDecl {
  const maxLevel = 1 + r.int(Math.min(6, MAX_SKIP_LIST_LEVEL));
  const count = r.int(7 * r.scale);
  const used: string[] = [SKIP_LIST_HEAD];
  const nodes = Array.from({ length: count }, () => {
    const id = r.id(used, 'n', 0);
    used.push(id);
    return {
      id,
      value: r.value(),
      height: 1 + r.int(maxLevel),
    };
  });
  return {
    kind: 'skipList',
    ...label,
    maxLevel,
    nodes,
  };
}

export function skipListAction(s: SkipListState, r: Dice): Fields {
  const n = s.data.nodes.length;
  const maxLevel = s.data.maxLevel;
  const nodeIds = s.data.nodes.map((x) => x.id);
  const towers = [SKIP_LIST_HEAD, ...nodeIds];
  const someTower = () => (r.chance(0.04) ? 'missing' : r.pick(towers));
  const someNode = () =>
    nodeIds.length === 0 || r.chance(0.06)
      ? r.chance(0.5)
        ? SKIP_LIST_HEAD
        : 'missing'
      : r.pick(nodeIds);
  const cell = () => {
    const node = someTower();
    const h =
      node === SKIP_LIST_HEAD
        ? maxLevel
        : (s.data.nodes.find((x) => x.id === node)?.height ?? maxLevel);
    const level =
      r.chance(0.06) && h < MAX_SKIP_LIST_LEVEL
        ? Math.min(MAX_SKIP_LIST_LEVEL - 1, h)
        : r.int(h);
    return { node, level };
  };
  const pointerName = () => r.pick(['x', 'p', 'curr', 'prev']);

  switch (r.int(7)) {
    case 0:
    case 1:
      return {
        type: 'insert',
        index: r.index(n + 1),
        element: {
          id: r.chance(0.03)
            ? SKIP_LIST_HEAD
            : r.id([SKIP_LIST_HEAD, ...nodeIds], 'n'),
          value: r.value(),
        },
        height:
          r.chance(0.05) && maxLevel < MAX_SKIP_LIST_LEVEL
            ? maxLevel + 1
            : 1 + r.int(maxLevel),
      };
    case 2:
      return { type: 'remove', node: someNode() };
    case 3:
    case 4:
      return {
        type: 'highlight',
        ...(r.chance(0.6)
          ? {
              nodes: Array.from({ length: r.int(3) }, someTower),
            }
          : {}),
        ...(r.chance(0.6)
          ? {
              cells: Array.from({ length: r.int(3) }, cell),
            }
          : {}),
        ...(r.chance(0.6)
          ? {
              links: Array.from({ length: r.int(3) }, cell),
            }
          : {}),
      };
    case 5:
      return { type: 'settle', node: someNode() };
    default:
      return {
        type: 'pointer',
        name: pointerName(),
        node: r.chance(0.25) ? null : someTower(),
      };
  }
}

export function applySkipListModel(
  m: SkipListModel,
  a: Fields,
): SkipListModel | undefined {
  const heightOf = (id: string): number | undefined =>
    id === SKIP_LIST_HEAD
      ? m.maxLevel
      : m.nodes.find((n) => n.id === id)?.height;

  switch (a['type']) {
    case 'insert': {
      const index = a['index'] as number;
      const height = a['height'] as number;
      const e = a['element'] as { id: string; value: Scalar };
      if (index < 0 || index > m.nodes.length) return undefined;
      if (height < 1 || height > m.maxLevel) return undefined;
      const cells = m.nodes.reduce((sum, n) => sum + n.height, 0);
      if (cells + height > LIMITS.elementsPerStructure) return undefined;
      if (e.id === SKIP_LIST_HEAD || m.nodes.some((n) => n.id === e.id))
        return undefined;
      const next = [
        ...m.nodes.slice(0, index),
        { id: e.id, value: e.value, height },
        ...m.nodes.slice(index),
      ];
      return { ...m, nodes: next };
    }
    case 'remove': {
      const id = a['node'] as string;
      if (id === SKIP_LIST_HEAD) return undefined;
      if (!m.nodes.some((n) => n.id === id)) return undefined;
      const pointers: Record<string, string> = {};
      for (const [k, v] of Object.entries(m.pointers))
        if (v !== id) pointers[k] = v;
      return withStepMarks(
        {
          ...m,
          nodes: m.nodes.filter((n) => n.id !== id),
          settled: m.settled.filter((s) => s !== id),
          pointers,
        },
        m.highlightNodes?.filter((x) => x !== id),
        m.cells?.filter((c) => c.node !== id),
        m.links?.filter((l) => l.node !== id),
      );
    }
    case 'highlight': {
      const nodes = a['nodes'] as string[] | undefined;
      const cells = a['cells'] as SkipListCell[] | undefined;
      const links = a['links'] as SkipListCell[] | undefined;
      if (nodes !== undefined && nodes.some((id) => heightOf(id) === undefined))
        return undefined;
      const badCell = (c: SkipListCell) => {
        const h = heightOf(c.node);
        return h === undefined || c.level < 0 || c.level >= h;
      };
      if (cells !== undefined && cells.some(badCell)) return undefined;
      if (links !== undefined && links.some(badCell)) return undefined;
      return withStepMarks(
        m,
        nodes === undefined ? undefined : [...nodes],
        cells === undefined
          ? undefined
          : cells.map((c) => ({ node: c.node, level: c.level })),
        links === undefined
          ? undefined
          : links.map((l) => ({ node: l.node, level: l.level })),
      );
    }
    case 'settle': {
      const id = a['node'] as string;
      if (id === SKIP_LIST_HEAD || !m.nodes.some((n) => n.id === id))
        return undefined;
      if (m.settled.includes(id)) return m;
      return { ...m, settled: [...m.settled, id] };
    }
    case 'pointer': {
      const name = a['name'] as string;
      const node = a['node'] as string | null;
      if (node === null) {
        const pointers = Object.fromEntries(
          Object.entries(m.pointers).filter(([k]) => k !== name),
        );
        return { ...m, pointers };
      }
      if (heightOf(node) === undefined) return undefined;
      return { ...m, pointers: { ...m.pointers, [name]: node } };
    }
  }
  throw new Error(`unmodelled skipList action ${String(a['type'])}`);
}

export function skipListProblems(s: SkipListState): string[] {
  const { data, marks } = s;
  const problems: string[] = [];
  if (
    !Number.isInteger(data.maxLevel) ||
    data.maxLevel < 1 ||
    data.maxLevel > MAX_SKIP_LIST_LEVEL
  ) {
    problems.push(`invalid maxLevel ${data.maxLevel}`);
  }
  const seen = new Set<string>();
  const heightOf = new Map<string, number>([[SKIP_LIST_HEAD, data.maxLevel]]);
  let total = 0;
  for (const node of data.nodes) {
    if (node.id === SKIP_LIST_HEAD)
      problems.push('node uses reserved id "head"');
    if (seen.has(node.id)) problems.push(`duplicate node id "${node.id}"`);
    seen.add(node.id);
    heightOf.set(node.id, node.height);
    if (
      !Number.isInteger(node.height) ||
      node.height < 1 ||
      node.height > data.maxLevel
    ) {
      problems.push(
        `node "${node.id}" height ${node.height} outside [1, ${data.maxLevel}]`,
      );
    }
    total += node.height;
  }
  if (total > LIMITS.elementsPerStructure) {
    problems.push(
      `skip list holds ${total} elements (> ${LIMITS.elementsPerStructure})`,
    );
  }

  if (marks.nodes !== undefined) {
    if (marks.nodes.length === 0) problems.push('marks.nodes is empty array');
    for (const id of marks.nodes) {
      if (!heightOf.has(id))
        problems.push(`marks.nodes refers to missing "${id}"`);
    }
  }
  for (const [label, list] of [
    ['cells', marks.cells],
    ['links', marks.links],
  ] as const) {
    if (list !== undefined) {
      if (list.length === 0) problems.push(`marks.${label} is empty array`);
      for (const entry of list) {
        const h = heightOf.get(entry.node);
        if (h === undefined)
          problems.push(`marks.${label} refers to missing "${entry.node}"`);
        else if (entry.level < 0 || entry.level >= h)
          problems.push(
            `marks.${label} level ${entry.level} out of range for "${entry.node}" (height ${h})`,
          );
      }
    }
  }
  for (const id of marks.settled) {
    if (id === SKIP_LIST_HEAD || !seen.has(id))
      problems.push(`marks.settled refers to invalid "${id}"`);
  }
  for (const [name, target] of Object.entries(marks.pointers)) {
    if (!heightOf.has(target))
      problems.push(`pointer "${name}" refers to missing "${target}"`);
  }
  return problems;
}
