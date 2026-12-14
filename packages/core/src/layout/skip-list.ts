/**
 * Layout for the `skipList` kind (ADR 0047): a sentinel head column at
 * column 0 followed by node towers in row order, levels numbered from 0
 * at the bottom, horizontal forward arrows per level to the next taller
 * tower or to nil ("∅"), and pointer badges below level 0.
 */
import { SKIP_LIST_HEAD, type SkipListDecl } from '@algomotion/spec';

import type { Block, LayoutInput } from '../kind.ts';
import {
  forwardLinks,
  type SkipListCell,
  type SkipListState,
} from '../kinds/skip-list.ts';
import {
  badgeOverhang,
  ceilWidth,
  cellWidthFor,
  formatScalar,
  groupPointers,
  maxWidth,
  pointerAreaHeight,
  pointerItems,
  pointerRows,
  settledUnder,
  titleItems,
  titleRowHeight,
  titleWidth,
} from './common.ts';
import type { LayoutFonts } from './options.ts';
import type { BoxRole, SceneItem } from './scene.ts';

/** Sizes a skip list needs; merged over all frames so the layout stays stable. */
export interface SkipListMetrics {
  /** Most nodes in the row across the trace. */
  readonly slots: number;
  /** Widest displayed value, in em of the value font. */
  readonly valueWidth: number;
  /** Most pointers sharing one tower. */
  readonly pointerRows: number;
  /** Widest pointer name, in em of the value font. */
  readonly pointerWidth: number;
}

const LINK_GAP = 40;
const LEVEL_GAP = 4;
const NIL_WIDTH = 20;

export function measureSkipList(
  state: SkipListState,
  _decl: SkipListDecl,
  fonts: LayoutFonts,
): SkipListMetrics {
  return {
    slots: state.data.nodes.length,
    valueWidth: maxWidth(
      state.data.nodes.map((node) => formatScalar(node.value)),
      fonts.value,
    ),
    pointerRows: pointerRows(Object.entries(state.marks.pointers)),
    pointerWidth: maxWidth(Object.keys(state.marks.pointers), fonts.value),
  };
}

export const mergeSkipListMetrics = (
  a: SkipListMetrics,
  b: SkipListMetrics,
): SkipListMetrics => ({
  slots: Math.max(a.slots, b.slots),
  valueWidth: Math.max(a.valueWidth, b.valueWidth),
  pointerRows: Math.max(a.pointerRows, b.pointerRows),
  pointerWidth: Math.max(a.pointerWidth, b.pointerWidth),
});

function cellSet(
  entries: readonly SkipListCell[] | undefined,
): Map<string, Set<number>> {
  const map = new Map<string, Set<number>>();
  if (entries === undefined) return map;
  for (const { node, level } of entries) {
    let levels = map.get(node);
    if (levels === undefined) {
      levels = new Set<number>();
      map.set(node, levels);
    }
    levels.add(level);
  }
  return map;
}

export function layoutSkipList({
  name,
  title,
  state,
  metrics,
  origin,
  options: o,
  pointersShown,
}: LayoutInput<SkipListDecl, SkipListState, SkipListMetrics>): Block {
  const w = cellWidthFor(metrics.valueWidth, o);
  const h = o.cellHeight;
  const pitch = w + LINK_GAP;
  const maxLevel = state.data.maxLevel;

  const overhang = Math.max(18, badgeOverhang(metrics.pointerWidth, w, o));
  const levelLabels = Array.from({ length: maxLevel }, (_, l) => String(l));
  const gutter = o.showIndices
    ? ceilWidth(maxWidth(levelLabels, o.fonts.value) * o.indexFontSize) + 8
    : 0;
  const left = origin.x + Math.max(overhang, gutter);
  const top = origin.y + titleRowHeight(o);
  const x = (col: number) => left + col * pitch;
  const y = (level: number) => top + (maxLevel - 1 - level) * (h + LEVEL_GAP);
  const midY = (level: number) => y(level) + h / 2;
  const bottom = y(0) + h;

  const items: SceneItem[] = titleItems(name, title, origin, o);

  if (o.showIndices) {
    for (let level = 0; level < maxLevel; level++) {
      items.push({
        type: 'text',
        key: `${name}/level/${level}`,
        x: x(0) - 8,
        y: midY(level),
        anchor: 'end',
        role: 'index',
        text: String(level),
        fontSize: o.indexFontSize,
      });
    }
  }

  const highlightedNodes = new Set(state.marks.nodes ?? []);
  const highlightedCells = cellSet(state.marks.cells);
  const highlightedLinks = cellSet(state.marks.links);
  const settled = new Set(state.marks.settled);

  // Head tower at column 0.
  for (let level = 0; level < maxLevel; level++) {
    const isHighlighted =
      highlightedNodes.has(SKIP_LIST_HEAD) ||
      (highlightedCells.get(SKIP_LIST_HEAD)?.has(level) ?? false);
    items.push({
      type: 'box',
      key: `${name}/head/${level}`,
      x: x(0),
      y: y(level),
      width: w,
      height: h,
      role: isHighlighted ? 'highlight' : 'default',
      text: '',
      fontSize: o.valueFontSize,
    });
  }

  // Data towers at columns 1..nodes.length.
  const colOf = new Map<string, number>([[SKIP_LIST_HEAD, 0]]);
  state.data.nodes.forEach((node, k) => {
    const col = k + 1;
    colOf.set(node.id, col);
    const towerHighlighted = highlightedNodes.has(node.id);
    const nodeCells = highlightedCells.get(node.id);
    const isSettled = settled.has(node.id);
    const text = formatScalar(node.value);
    for (let level = 0; level < node.height; level++) {
      const role: BoxRole =
        towerHighlighted || (nodeCells?.has(level) ?? false)
          ? 'highlight'
          : isSettled
            ? 'settled'
            : 'default';
      items.push({
        type: 'box',
        key: `${name}/cell/${node.id}/${level}`,
        x: x(col),
        y: y(level),
        width: w,
        height: h,
        role,
        ...settledUnder(role, isSettled),
        text,
        fontSize: o.valueFontSize,
      });
    }
  });

  // Forward links per level.
  const nilX = x(state.data.nodes.length + 1);
  for (const link of forwardLinks(state.data)) {
    const fromCol = colOf.get(link.from);
    if (fromCol === undefined) continue;
    const toX = link.to === null ? nilX : x(colOf.get(link.to)!);
    const linkHighlighted =
      highlightedLinks.get(link.from)?.has(link.level) ?? false;
    items.push({
      type: 'edge',
      key: `${name}/link/${link.from}/${link.level}`,
      x1: x(fromCol) + w,
      y1: midY(link.level),
      x2: toX,
      y2: midY(link.level),
      role: linkHighlighted ? 'highlight' : 'link',
      directed: true,
      fontSize: o.indexFontSize,
    });
  }

  // Nil symbols at the end of every level.
  for (let level = 0; level < maxLevel; level++) {
    items.push({
      type: 'text',
      key: `${name}/nil/${level}`,
      x: nilX + NIL_WIDTH / 2,
      y: midY(level),
      anchor: 'middle',
      role: 'label',
      text: '∅',
      fontSize: o.indexFontSize,
    });
  }

  // Pointers below level 0.
  const byCol = groupPointers(
    Object.entries(state.marks.pointers).flatMap(([pointer, id]) => {
      const col = colOf.get(id);
      return col === undefined ? [] : [[pointer, col] as const];
    }),
  );
  items.push(...pointerItems(name, byCol, (col) => x(col) + w / 2, bottom, o));

  const band = pointerAreaHeight(metrics.pointerRows, o);
  const open = pointersShown !== false;
  return {
    items,
    width: Math.max(
      left - origin.x + (metrics.slots + 1) * pitch + NIL_WIDTH + overhang,
      titleWidth(title, o),
    ),
    height: bottom - origin.y + (open ? band : 0),
    ...(open || band === 0 ? {} : { reserved: band }),
  };
}
