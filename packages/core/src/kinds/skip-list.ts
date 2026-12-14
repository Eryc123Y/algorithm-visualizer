/**
 * The `skipList` kind (ADR 0047, protocol 1.2): a sentinel head and a row
 * of towers whose forward links follow from row order and tower heights.
 *
 * Marks: `nodes`, `cells` and `links` last one step and are omitted when
 * empty; `settled` and `pointers` persist until the target node is removed.
 */
import {
  err,
  ok,
  SKIP_LIST_HEAD,
  type Result,
  type Scalar,
  type SkipListAction,
  type SkipListDecl,
} from '@algomotion/spec';

import type { ReduceError } from '../errors.ts';
import type { StructureKind } from '../kind.ts';
import {
  checkCapacity,
  checkRange,
  insertAt,
  notFound,
  without,
} from './common.ts';

export interface SkipListTower {
  readonly id: string;
  readonly value: Scalar;
  readonly height: number;
}

export interface SkipListData {
  readonly maxLevel: number;
  /** In row order, left to right; the head is not among them. */
  readonly nodes: readonly SkipListTower[];
}

export interface SkipListCell {
  /** A node id, or "head". */
  readonly node: string;
  readonly level: number;
}

export interface SkipListMarks {
  /** Towers highlighted this step. Never present and empty. */
  readonly nodes?: readonly string[];
  /** Cells highlighted this step. Never present and empty. */
  readonly cells?: readonly SkipListCell[];
  /** Links highlighted this step, by the cell they leave. Never present and empty. */
  readonly links?: readonly SkipListCell[];
  /** Nodes marked as found. */
  readonly settled: readonly string[];
  /** Named pointers to node ids or "head". */
  readonly pointers: Readonly<Record<string, string>>;
}

export interface SkipListState {
  readonly data: SkipListData;
  readonly marks: SkipListMarks;
}

/** A derived forward link out of `(from, level)` to `to` (or null for nil). */
export interface SkipListLink {
  readonly from: string;
  readonly level: number;
  readonly to: string | null;
}

/**
 * Derives every forward link in `data` in one pass over the row per level
 * (`O(maxLevel * nodes)`).
 */
export function forwardLinks(data: SkipListData): SkipListLink[] {
  const links: SkipListLink[] = [];
  for (let level = 0; level < data.maxLevel; level++) {
    let from: string = SKIP_LIST_HEAD;
    for (const node of data.nodes) {
      if (node.height > level) {
        links.push({ from, level, to: node.id });
        from = node.id;
      }
    }
    links.push({ from, level, to: null });
  }
  return links;
}

function initSkipList(decl: SkipListDecl): SkipListState {
  return {
    data: {
      maxLevel: decl.maxLevel,
      nodes: decl.nodes.map((n) => ({
        id: n.id,
        value: n.value,
        height: n.height,
      })),
    },
    marks: { settled: [], pointers: {} },
  };
}

function beginSkipListStep(state: SkipListState): SkipListState {
  const { nodes, cells, links, settled, pointers } = state.marks;
  if (nodes === undefined && cells === undefined && links === undefined)
    return state;
  return { data: state.data, marks: { settled, pointers } };
}

function towerHeight(data: SkipListData, id: string): number | undefined {
  if (id === SKIP_LIST_HEAD) return data.maxLevel;
  return data.nodes.find((n) => n.id === id)?.height;
}

function checkCells(
  data: SkipListData,
  field: 'cells' | 'links',
  entries: readonly SkipListCell[],
): ReduceError | undefined {
  for (let k = 0; k < entries.length; k++) {
    const entry = entries[k]!;
    const height = towerHeight(data, entry.node);
    if (height === undefined)
      return notFound([field, k, 'node'], entry.node, 'node');
    if (entry.level >= height) {
      return {
        code: 'OUT_OF_RANGE',
        path: [field, k, 'level'],
        message: `level=${entry.level} is out of range for tower "${entry.node}" of height ${height}`,
        hint: `Valid values are 0 to ${height - 1}.`,
      };
    }
  }
  return undefined;
}

function buildMarks(
  settled: readonly string[],
  pointers: Readonly<Record<string, string>>,
  nodes?: readonly string[],
  cells?: readonly SkipListCell[],
  links?: readonly SkipListCell[],
): SkipListMarks {
  return {
    ...(nodes !== undefined && nodes.length > 0 ? { nodes } : {}),
    ...(cells !== undefined && cells.length > 0 ? { cells } : {}),
    ...(links !== undefined && links.length > 0 ? { links } : {}),
    settled,
    pointers,
  };
}

export function reduceSkipList(
  state: SkipListState,
  action: SkipListAction,
): Result<SkipListState, ReduceError> {
  const { data, marks } = state;
  switch (action.type) {
    case 'insert': {
      const count = data.nodes.length;
      const rangeError = checkRange('a skip list', count, count + 1, [
        ['index'],
        action.index,
      ]);
      if (rangeError !== undefined) return err(rangeError);
      if (action.height > data.maxLevel) {
        return err({
          code: 'OUT_OF_RANGE',
          path: ['height'],
          message: `height=${action.height} is out of range for a skip list whose maxLevel is ${data.maxLevel}`,
          hint: `Valid values are 1 to ${data.maxLevel}.`,
        });
      }
      const cells = data.nodes.reduce((sum, n) => sum + n.height, 0);
      const capError = checkCapacity('skip list', cells + action.height - 1);
      if (capError !== undefined) return err(capError);
      if (
        action.element.id === SKIP_LIST_HEAD ||
        data.nodes.some((n) => n.id === action.element.id)
      ) {
        return err({
          code: 'DUPLICATE_ID',
          path: ['element', 'id'],
          message:
            action.element.id === SKIP_LIST_HEAD
              ? `Id "${SKIP_LIST_HEAD}" is reserved for the head`
              : `A node with id "${action.element.id}" already exists`,
          hint: 'Use a fresh node id that is not "head".',
        });
      }
      const tower: SkipListTower = {
        id: action.element.id,
        value: action.element.value,
        height: action.height,
      };
      return ok({
        data: {
          maxLevel: data.maxLevel,
          nodes: insertAt(data.nodes, action.index, tower),
        },
        marks,
      });
    }

    case 'remove': {
      if (action.node === SKIP_LIST_HEAD) {
        return err({
          code: 'INVALID_OPERATION',
          path: ['node'],
          message: 'The head cannot be removed',
          hint: 'Remove a data node instead of the head.',
        });
      }
      const index = data.nodes.findIndex((n) => n.id === action.node);
      if (index < 0) return err(notFound(['node'], action.node, 'node'));
      const gone = action.node;
      const nextNodes = data.nodes.filter((n) => n.id !== gone);
      const pointers: Record<string, string> = {};
      for (const [name, target] of Object.entries(marks.pointers)) {
        if (target !== gone) pointers[name] = target;
      }
      return ok({
        data: { maxLevel: data.maxLevel, nodes: nextNodes },
        marks: buildMarks(
          marks.settled.filter((id) => id !== gone),
          pointers,
          marks.nodes?.filter((id) => id !== gone),
          marks.cells?.filter((c) => c.node !== gone),
          marks.links?.filter((l) => l.node !== gone),
        ),
      });
    }

    case 'highlight': {
      if (action.nodes !== undefined) {
        for (let k = 0; k < action.nodes.length; k++) {
          const id = action.nodes[k]!;
          if (towerHeight(data, id) === undefined)
            return err(notFound(['nodes', k], id, 'node'));
        }
      }
      if (action.cells !== undefined) {
        const cellError = checkCells(data, 'cells', action.cells);
        if (cellError !== undefined) return err(cellError);
      }
      if (action.links !== undefined) {
        const linkError = checkCells(data, 'links', action.links);
        if (linkError !== undefined) return err(linkError);
      }
      return ok({
        data,
        marks: buildMarks(
          marks.settled,
          marks.pointers,
          action.nodes === undefined ? undefined : [...action.nodes],
          action.cells === undefined
            ? undefined
            : action.cells.map((c) => ({ node: c.node, level: c.level })),
          action.links === undefined
            ? undefined
            : action.links.map((l) => ({ node: l.node, level: l.level })),
        ),
      });
    }

    case 'settle': {
      if (action.node === SKIP_LIST_HEAD) {
        return err({
          code: 'INVALID_OPERATION',
          path: ['node'],
          message: 'The head holds no key',
          hint: 'Settle a data node instead of the head.',
        });
      }
      if (!data.nodes.some((n) => n.id === action.node))
        return err(notFound(['node'], action.node, 'node'));
      if (marks.settled.includes(action.node)) return ok(state);
      return ok({
        data,
        marks: {
          ...marks,
          settled: [...marks.settled, action.node],
        },
      });
    }

    case 'pointer': {
      if (action.node === null) {
        if (!Object.hasOwn(marks.pointers, action.name)) return ok(state);
        return ok({
          data,
          marks: {
            ...marks,
            pointers: without(marks.pointers, action.name),
          },
        });
      }
      if (towerHeight(data, action.node) === undefined)
        return err(notFound(['node'], action.node, 'node'));
      return ok({
        data,
        marks: {
          ...marks,
          pointers: { ...marks.pointers, [action.name]: action.node },
        },
      });
    }
  }
}

export const skipListKind: StructureKind<
  SkipListDecl,
  SkipListState,
  SkipListAction
> = {
  init: initSkipList,
  beginStep: beginSkipListStep,
  reduce: reduceSkipList,
};
