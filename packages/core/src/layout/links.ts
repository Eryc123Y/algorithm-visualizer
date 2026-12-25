/**
 * Cross-structure link layout and obstacle-aware orthogonal channel routing
 * (ADR 0049, protocol 1.3).
 *
 * Resolves link endpoints to live `SceneBox` / `SceneNode` geometry across all
 * twelve structure kinds, computes trace-wide `LinkMetrics` so canvas sizes
 * stay constant across frames (ADR 0008, 0025), and routes directed dashed
 * `SceneEdge`s cleanly through reserved inter-column, inter-structure, and
 * outer margin corridors without overlapping cells, nodes, or pointer badges.
 */
import {
  SKIP_LIST_HEAD,
  type ExtendedVisualization,
  type LinkEndpoint,
} from '@algomotion/spec';

import {
  isCustomState,
  type AnyKindedState,
  type CustomKindState,
  type ExtendedVisualizationState,
} from '../kinds/index.ts';
import {
  describeLink,
  type ActiveLink,
  type LinkLayerState,
} from '../links.ts';
import { PluginSafetyError, type PluginRegistry } from '../plugins.ts';
import type { ExtendedTrace } from '../trace.ts';
import { maxWidth } from './common.ts';
import { edgeLabelBox, labelSegment, type Point } from './edge-label.ts';
import { fallbackKindRuntime } from './fallback.ts';
import type { LayoutFonts, LayoutOptions } from './options.ts';
import type { SceneEdge, SceneItem } from './scene.ts';

/** Trace-wide sizing metrics for cross-structure links. */
export interface LinkMetrics {
  /** Maximum active links in any single frame of the trace. */
  readonly maxLinks: number;
  /** Widest link label across the trace, in em of the value font. */
  readonly maxLabelWidth: number;
  /** True when at least one link in the trace carries a non-empty label. */
  readonly hasLabels: boolean;
}

export const EMPTY_LINK_METRICS: LinkMetrics = {
  maxLinks: 0,
  maxLabelWidth: 0,
  hasLabels: false,
};

/** Measures one frame's cross-structure link layer. */
export function measureLinkLayer(
  layer: LinkLayerState | undefined,
  fonts: LayoutFonts,
): LinkMetrics {
  if (layer === undefined || layer.links.length === 0)
    return EMPTY_LINK_METRICS;
  const labels = layer.links
    .map((l) => l.label)
    .filter((l): l is string => l !== undefined && l !== '');
  return {
    maxLinks: layer.links.length,
    maxLabelWidth: maxWidth(labels, fonts.value),
    hasLabels: labels.length > 0,
  };
}

/** Merges two frames' cross-structure link metrics by taking maxima. */
export function mergeLinkMetrics(a: LinkMetrics, b: LinkMetrics): LinkMetrics {
  return {
    maxLinks: Math.max(a.maxLinks, b.maxLinks),
    maxLabelWidth: Math.max(a.maxLabelWidth, b.maxLabelWidth),
    hasLabels: a.hasLabels || b.hasLabels,
  };
}

/** Measures cross-structure link metrics across every frame of a trace. */
export function measureTraceLinks(
  trace: ExtendedTrace,
  fonts: LayoutFonts,
): LinkMetrics {
  let out = measureLinkLayer(trace.frame(0).links, fonts);
  for (let i = 1; i <= trace.length; i++)
    out = mergeLinkMetrics(out, measureLinkLayer(trace.frame(i).links, fonts));
  return out;
}

/** Maximum distinct parallel lane tracks reserved before cycling. */
const MAX_TRACKS = 8;
/** Pixel spacing between parallel cross-structure link tracks. */
const LANE_STEP = 10;
/** Minimum clearance margin on each side of a routing corridor. */
const BASE_BAND = 16;

export interface LinkMargins {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
  readonly columnGap: number;
  readonly structureGap: number;
  readonly tracks: number;
}

/**
 * Computes canvas padding and inter-structure gaps needed to route
 * cross-structure links cleanly. Returns the untouched defaults when
 * `metrics.maxLinks === 0` so 1.0/1.1/1.2 scenes do not move by a single pixel.
 */
export function linkMargins(
  metrics: LinkMetrics,
  o: LayoutOptions,
): LinkMargins {
  if (metrics.maxLinks === 0) {
    return {
      top: o.padding,
      bottom: o.padding,
      left: o.padding,
      right: o.padding,
      columnGap: o.columnGap,
      structureGap: o.structureGap,
      tracks: 0,
    };
  }
  const tracks = Math.min(metrics.maxLinks, MAX_TRACKS);
  const band = BASE_BAND + tracks * LANE_STEP;
  const labelW = metrics.hasLabels
    ? Math.ceil(metrics.maxLabelWidth * o.indexFontSize) + 20
    : 0;
  const labelH = metrics.hasLabels ? o.indexFontSize + 12 : 0;
  // Reserve both the outer routing band and full label width so labels placed
  // outward from outer vertical tracks stay strictly inside canvas margins.
  return {
    top: o.padding + band + labelH,
    bottom: o.padding + band + labelH,
    left: o.padding + band + labelW,
    right: o.padding + band + labelW,
    columnGap: Math.max(o.columnGap, band + 16 + Math.min(labelW, 64)),
    structureGap: Math.max(o.structureGap, band + 12 + labelH),
    tracks,
  };
}

export interface Rect {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

/** Geometry of one laid-out structure block, used for routing corridors. */
export interface PlacedBlock {
  readonly name: string;
  readonly column: number;
  readonly row: number;
  readonly rect: Rect;
  readonly items: readonly SceneItem[];
}

/** Geometry of a column of placed structures. */
export interface PlacedColumn {
  readonly index: number;
  readonly x1: number;
  readonly x2: number;
  readonly y1: number;
  readonly y2: number;
}

type Face = 'left' | 'right' | 'top' | 'bottom';

interface Anchor {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly cx: number;
  readonly cy: number;
  readonly keys: ReadonlySet<string>;
}

const boxAnchor = (
  x: number,
  y: number,
  width: number,
  height: number,
  keys: readonly string[],
): Anchor => ({
  x1: x,
  y1: y,
  x2: x + width,
  y2: y + height,
  cx: x + width / 2,
  cy: y + height / 2,
  keys: new Set(keys),
});

function itemAnchor(item: SceneItem): Anchor | undefined {
  if (item.type === 'box')
    return boxAnchor(item.x, item.y, item.width, item.height, [item.key]);
  if (item.type === 'node') {
    const hw = Math.max(item.radius, (item.width ?? 0) / 2);
    return {
      x1: item.x - hw,
      y1: item.y - item.radius,
      x2: item.x + hw,
      y2: item.y + item.radius,
      cx: item.x,
      cy: item.y,
      keys: new Set([item.key]),
    };
  }
  return undefined;
}

/** Resolves a link anchor for a registered custom kind or fallback structure. */
function resolveCustomAnchor(
  endpoint: LinkEndpoint,
  entry: CustomKindState,
  block: PlacedBlock,
  byKey: ReadonlyMap<string, SceneItem>,
  plugins?: PluginRegistry,
): Anchor | undefined {
  const name = endpoint.structure;
  if (entry.fallback === true) {
    const fallbackItem = fallbackKindRuntime.resolveLinkAnchor?.(
      endpoint,
      entry.state as Parameters<
        NonNullable<typeof fallbackKindRuntime.resolveLinkAnchor>
      >[1],
      block.items,
      name,
    );
    return fallbackItem === undefined ? undefined : itemAnchor(fallbackItem);
  }
  const plugin = plugins?.get(entry.kind);
  if (plugin?.runtime.resolveLinkAnchor !== undefined) {
    const customItem = plugin.runtime.resolveLinkAnchor(
      endpoint,
      entry.state,
      block.items,
      name,
    );
    if (customItem === undefined) return undefined;
    // Enforce sandbox isolation: resolveLinkAnchor may only return an item
    // that already passed `sandboxBlock` inside this structure's block.
    if (
      typeof customItem !== 'object' ||
      customItem === null ||
      typeof customItem.key !== 'string' ||
      byKey.get(customItem.key) !== customItem
    ) {
      throw new PluginSafetyError(
        'INVALID_GEOMETRY',
        entry.kind,
        name,
        'resolveLinkAnchor must return a SceneItem belonging to the structure block',
      );
    }
    return itemAnchor(customItem);
  }
  if ('id' in endpoint) {
    const direct = byKey.get(`${name}/element/${endpoint.id}`);
    if (direct !== undefined) return itemAnchor(direct);
  }
  const first = block.items.find(
    (item) => item.type === 'box' || item.type === 'node',
  );
  return first === undefined ? undefined : itemAnchor(first);
}

/** Resolves a link endpoint to its rendered anchor geometry inside its block. */
function resolveAnchor(
  endpoint: LinkEndpoint,
  entry: AnyKindedState,
  block: PlacedBlock,
  plugins?: PluginRegistry,
): Anchor | undefined {
  const byKey = new Map<string, SceneItem>();
  for (const item of block.items) byKey.set(item.key, item);
  const name = endpoint.structure;

  if (isCustomState(entry))
    return resolveCustomAnchor(endpoint, entry, block, byKey, plugins);

  if ('index' in endpoint) {
    if (
      entry.kind !== 'array' &&
      entry.kind !== 'stack' &&
      entry.kind !== 'queue' &&
      entry.kind !== 'linkedList'
    )
      return undefined;
    const el = entry.state.data[endpoint.index];
    if (el === undefined) return undefined;
    const item = byKey.get(`${name}/element/${el.id}`);
    return item === undefined ? undefined : itemAnchor(item);
  }

  if ('cell' in endpoint) {
    const item = byKey.get(
      `${name}/cell/${endpoint.cell[0]}/${endpoint.cell[1]}`,
    );
    return item === undefined ? undefined : itemAnchor(item);
  }

  if ('bucket' in endpoint) {
    const item = byKey.get(`${name}/bucket/${endpoint.bucket}`);
    return item === undefined ? undefined : itemAnchor(item);
  }

  // IdEndpoint
  if (entry.kind === 'plane') {
    const item = byKey.get(`${name}/point/${endpoint.id}`);
    return item === undefined ? undefined : itemAnchor(item);
  }
  if (entry.kind === 'skipList') {
    const level = endpoint.level ?? 0;
    const key =
      endpoint.id === SKIP_LIST_HEAD
        ? `${name}/head/${level}`
        : `${name}/cell/${endpoint.id}/${level}`;
    const item = byKey.get(key);
    return item === undefined ? undefined : itemAnchor(item);
  }
  if (entry.kind === 'btree') {
    const direct =
      byKey.get(`${name}/key/${endpoint.id}`) ??
      byKey.get(`${name}/empty/${endpoint.id}`);
    if (direct !== undefined) return itemAnchor(direct);
    const node = entry.state.data.nodes.find((n) => n.id === endpoint.id);
    if (node === undefined) return undefined;
    const boxes = node.keys
      .map((k) => byKey.get(`${name}/key/${k.id}`))
      .filter((i): i is SceneItem & { type: 'box' } => i?.type === 'box');
    if (boxes.length === 0) return undefined;
    const x1 = Math.min(...boxes.map((b) => b.x));
    const y1 = Math.min(...boxes.map((b) => b.y));
    const x2 = Math.max(...boxes.map((b) => b.x + b.width));
    const y2 = Math.max(...boxes.map((b) => b.y + b.height));
    return boxAnchor(
      x1,
      y1,
      x2 - x1,
      y2 - y1,
      boxes.map((b) => b.key),
    );
  }

  const item = byKey.get(`${name}/element/${endpoint.id}`);
  return item === undefined ? undefined : itemAnchor(item);
}

/** Boundary port on the chosen cardinal face of an anchor. */
function portOf(a: Anchor, face: Face): Point {
  switch (face) {
    case 'left':
      return { x: a.x1, y: a.cy };
    case 'right':
      return { x: a.x2, y: a.cy };
    case 'top':
      return { x: a.cx, y: a.y1 };
    case 'bottom':
      return { x: a.cx, y: a.y2 };
  }
}

/** Obstacles inside a structure block that an orthogonal exit must avoid. */
function blockObstacles(
  block: PlacedBlock,
  exclude: ReadonlySet<string>,
): Rect[] {
  const out: Rect[] = [];
  for (const item of block.items) {
    if (exclude.has(item.key)) continue;
    if (item.type === 'box') {
      out.push({
        x1: item.x,
        y1: item.y,
        x2: item.x + item.width,
        y2: item.y + item.height,
      });
    } else if (item.type === 'node') {
      const hw = Math.max(item.radius, (item.width ?? 0) / 2);
      out.push({
        x1: item.x - hw,
        y1: item.y - item.radius,
        x2: item.x + hw,
        y2: item.y + item.radius,
      });
    } else if (item.type === 'badge') {
      out.push({
        x1: item.x - item.width / 2,
        y1: item.y - item.height / 2,
        x2: item.x + item.width / 2,
        y2: item.y + item.height / 2,
      });
    }
  }
  return out;
}

const rectsOverlap = (a: Rect, b: Rect): boolean =>
  a.x1 < b.x2 - 0.5 &&
  b.x1 < a.x2 - 0.5 &&
  a.y1 < b.y2 - 0.5 &&
  b.y1 < a.y2 - 0.5;

/**
 * True when a 4 px corridor from `anchor`'s `face` to `block.rect`'s boundary
 * hits no other cell, node, or pointer badge in `block`.
 */
function faceIsClear(anchor: Anchor, face: Face, block: PlacedBlock): boolean {
  const pad = 2;
  const strip: Rect =
    face === 'left'
      ? {
          x1: block.rect.x1 - 1,
          y1: anchor.cy - pad,
          x2: anchor.x1 - 0.5,
          y2: anchor.cy + pad,
        }
      : face === 'right'
        ? {
            x1: anchor.x2 + 0.5,
            y1: anchor.cy - pad,
            x2: block.rect.x2 + 1,
            y2: anchor.cy + pad,
          }
        : face === 'top'
          ? {
              x1: anchor.cx - pad,
              y1: block.rect.y1 - 1,
              x2: anchor.cx + pad,
              y2: anchor.y1 - 0.5,
            }
          : {
              x1: anchor.cx - pad,
              y1: anchor.y2 + 0.5,
              x2: anchor.cx + pad,
              y2: block.rect.y2 + 1,
            };
  return !blockObstacles(block, anchor.keys).some((obs) =>
    rectsOverlap(strip, obs),
  );
}

/** Removes duplicate and collinear interior vertices from an orthogonal path. */
function simplifyPath(points: readonly Point[]): Point[] {
  const deduped: Point[] = [];
  for (const p of points) {
    const prev = deduped.at(-1);
    if (
      prev !== undefined &&
      Math.abs(prev.x - p.x) < 0.25 &&
      Math.abs(prev.y - p.y) < 0.25
    )
      continue;
    deduped.push(p);
  }
  if (deduped.length <= 2) return deduped;
  const out: Point[] = [deduped[0]!];
  for (let i = 1; i < deduped.length - 1; i++) {
    const a = out.at(-1)!;
    const b = deduped[i]!;
    const c = deduped[i + 1]!;
    const sameX = Math.abs(a.x - b.x) < 0.25 && Math.abs(b.x - c.x) < 0.25;
    const sameY = Math.abs(a.y - b.y) < 0.25 && Math.abs(b.y - c.y) < 0.25;
    if (!sameX && !sameY) out.push(b);
  }
  out.push(deduped.at(-1)!);
  return out;
}

/** Picks `'top'` or `'bottom'` for an anchor, preferring a clear face and shorter travel. */
function pickVerticalFace(
  anchor: Anchor,
  block: PlacedBlock,
  targetY: number,
): 'top' | 'bottom' {
  const topClear = faceIsClear(anchor, 'top', block);
  const bottomClear = faceIsClear(anchor, 'bottom', block);
  if (topClear && !bottomClear) return 'top';
  if (bottomClear && !topClear) return 'bottom';
  return targetY < anchor.cy ? 'top' : 'bottom';
}

/** Picks `'left'` or `'right'` for an anchor, preferring a clear face. */
function pickHorizontalFace(
  anchor: Anchor,
  block: PlacedBlock,
  prefer: 'left' | 'right',
): 'left' | 'right' {
  const other = prefer === 'left' ? 'right' : 'left';
  if (faceIsClear(anchor, prefer, block)) return prefer;
  if (faceIsClear(anchor, other, block)) return other;
  return prefer;
}

/**
 * Builds the exit leg from `anchor` (in `block`) to vertical corridor `laneX`,
 * using horizontal face `face` when unobstructed or stepping out via a clear
 * top/bottom lane otherwise. When `reverse` is true, returns the entry leg
 * from `laneX` into `anchor`.
 */
function legToVerticalCorridor(
  anchor: Anchor,
  block: PlacedBlock,
  face: 'left' | 'right',
  laneX: number,
  otherY: number,
  trackOffset: number,
  reverse: boolean,
): Point[] {
  let pts: Point[];
  if (faceIsClear(anchor, face, block)) {
    const p = portOf(anchor, face);
    pts = [p, { x: laneX, y: p.y }];
  } else {
    const vFace = pickVerticalFace(anchor, block, otherY);
    const laneY =
      vFace === 'top'
        ? block.rect.y1 - trackOffset
        : block.rect.y2 + trackOffset;
    const p = portOf(anchor, vFace);
    pts = [p, { x: p.x, y: laneY }, { x: laneX, y: laneY }];
  }
  return reverse ? pts.reverse() : pts;
}

/**
 * Computes an orthogonal channel path from `from` (in `blockA`) to `to` (in
 * `blockB`) using lane `trackOffset` within reserved corridors.
 */
function routeOrthogonal(
  from: Anchor,
  blockA: PlacedBlock,
  to: Anchor,
  blockB: PlacedBlock,
  columns: readonly PlacedColumn[],
  trackOffset: number,
): Point[] {
  // Case 1: Structures lie in different columns (wide layout: main <-> side).
  if (blockA.column !== blockB.column) {
    const leftCol = columns[Math.min(blockA.column, blockB.column)]!;
    const rightCol = columns[Math.max(blockA.column, blockB.column)]!;
    const gapSpan = rightCol.x1 - leftCol.x2;
    const midX = leftCol.x2 + Math.min(trackOffset, Math.max(8, gapSpan - 8));
    const faceA: 'left' | 'right' =
      blockA.column < blockB.column ? 'right' : 'left';
    const faceB: 'left' | 'right' =
      blockB.column < blockA.column ? 'right' : 'left';
    return simplifyPath([
      ...legToVerticalCorridor(
        from,
        blockA,
        faceA,
        midX,
        to.cy,
        trackOffset,
        false,
      ),
      ...legToVerticalCorridor(
        to,
        blockB,
        faceB,
        midX,
        from.cy,
        trackOffset,
        true,
      ),
    ]);
  }

  // Case 2: Same column (narrow layout, or two structures stacked in one column).
  const col = columns[blockA.column]!;
  if (Math.abs(blockA.row - blockB.row) === 1) {
    const upper = blockA.row < blockB.row ? blockA : blockB;
    const lower = blockA.row < blockB.row ? blockB : blockA;
    const gapSpan = lower.rect.y1 - upper.rect.y2;
    const midY =
      upper.rect.y2 + Math.min(trackOffset, Math.max(8, gapSpan - 8));
    const vA: 'top' | 'bottom' = blockA.row < blockB.row ? 'bottom' : 'top';
    const vB: 'top' | 'bottom' = blockA.row < blockB.row ? 'top' : 'bottom';
    if (faceIsClear(from, vA, blockA) && faceIsClear(to, vB, blockB)) {
      const pA = portOf(from, vA);
      const pB = portOf(to, vB);
      return simplifyPath([pA, { x: pA.x, y: midY }, { x: pB.x, y: midY }, pB]);
    }
  }

  // Non-adjacent rows or blocked facing ports: route via outer vertical corridor.
  const preferSide: 'left' | 'right' =
    blockA.column === 0 && columns.length > 1 ? 'left' : 'right';
  const sideA = pickHorizontalFace(from, blockA, preferSide);
  const sideB = pickHorizontalFace(to, blockB, sideA);
  const side: 'left' | 'right' = sideA === sideB ? sideA : preferSide;
  const laneX = side === 'right' ? col.x2 + trackOffset : col.x1 - trackOffset;

  return simplifyPath([
    ...legToVerticalCorridor(
      from,
      blockA,
      side,
      laneX,
      to.cy,
      trackOffset,
      false,
    ),
    ...legToVerticalCorridor(
      to,
      blockB,
      side,
      laneX,
      from.cy,
      trackOffset,
      true,
    ),
  ]);
}

const LABEL_ATS: readonly number[] = [0.5, 0.38, 0.62, 0.28, 0.72];

/** Collects bounding rectangles of all boxes, nodes, and badges across blocks. */
function allStructureObstacles(
  blocks: ReadonlyMap<string, PlacedBlock>,
): Rect[] {
  const empty = new Set<string>();
  const out: Rect[] = [];
  for (const block of blocks.values()) {
    for (const r of blockObstacles(block, empty)) out.push(r);
  }
  return out;
}

/**
 * Minimum distance from `box` to any obstacle rect (negative when overlapping).
 */
function minRectClearance(box: Rect, obstacles: readonly Rect[]): number {
  let min = Infinity;
  for (const r of obstacles) {
    const dx = Math.max(r.x1 - box.x2, box.x1 - r.x2);
    const dy = Math.max(r.y1 - box.y2, box.y1 - r.y2);
    const dist =
      dx > 0 || dy > 0
        ? Math.hypot(Math.max(0, dx), Math.max(0, dy))
        : Math.max(dx, dy);
    if (dist < min) min = dist;
  }
  return min;
}

/**
 * Places each cross-structure link's optional label strictly inside canvas
 * bounds while avoiding structure cells, nodes, badges, and earlier link labels.
 */
function placeCrossLinkLabels(
  edges: readonly SceneEdge[],
  blocks: ReadonlyMap<string, PlacedBlock>,
  sceneWidth: number,
  sceneHeight: number,
  fonts: LayoutFonts,
): SceneEdge[] {
  const obstacles = allStructureObstacles(blocks);
  const placedLabels: Rect[] = [];

  return edges.map((edge) => {
    if (edge.label === undefined) return edge;
    const [a, b] = labelSegment(edge);
    if (Math.hypot(b.x - a.x, b.y - a.y) < 0.5) return edge;

    const sides: readonly ('left' | 'right')[] = ['left', 'right'];
    let best:
      | {
          side: 'left' | 'right';
          at: number;
          box: Rect;
          inside: boolean;
          clear: number;
        }
      | undefined;

    for (const at of LABEL_ATS) {
      for (const side of sides) {
        const candidate: SceneEdge = { ...edge, labelSide: side, labelAt: at };
        const lb = edgeLabelBox(candidate, a, b, fonts.value, at);
        const box: Rect = {
          x1: lb.x - lb.halfWidth - 1,
          y1: lb.y - lb.halfHeight - 1,
          x2: lb.x + lb.halfWidth + 1,
          y2: lb.y + lb.halfHeight + 1,
        };
        const inside =
          box.x1 >= 2 &&
          box.x2 <= sceneWidth - 2 &&
          box.y1 >= 2 &&
          box.y2 <= sceneHeight - 2;
        const clear = Math.min(
          minRectClearance(box, obstacles),
          minRectClearance(box, placedLabels),
        );
        const better =
          best === undefined ||
          (inside && !best.inside) ||
          (inside === best.inside &&
            ((clear >= 2 && best.clear < 2) ||
              (clear >= 2 === best.clear >= 2 && clear > best.clear + 0.5)));
        if (better) best = { side, at, box, inside, clear };
      }
    }

    if (best === undefined) return edge;
    placedLabels.push(best.box);
    return {
      ...edge,
      labelSide: best.side,
      ...(best.at === 0.5 ? {} : { labelAt: best.at }),
    };
  });
}

/**
 * Lays out all active cross-structure links for one frame as routed, dashed
 * `SceneEdge` items with accessible descriptions and deterministic lane
 * allocation.
 */
export function layoutCrossLinks(
  vis: ExtendedVisualization,
  state: ExtendedVisualizationState,
  layer: LinkLayerState | undefined,
  blocks: ReadonlyMap<string, PlacedBlock>,
  columns: readonly PlacedColumn[],
  sceneWidth: number,
  sceneHeight: number,
  tracks: number,
  options: LayoutOptions,
  plugins?: PluginRegistry,
): SceneItem[] {
  if (layer === undefined || layer.links.length === 0) return [];
  const highlighted = new Set(layer.highlight);

  interface ResolvedLink {
    readonly link: ActiveLink;
    readonly from: Anchor;
    readonly blockA: PlacedBlock;
    readonly to: Anchor;
    readonly blockB: PlacedBlock;
  }

  const resolved: ResolvedLink[] = [];
  for (const link of layer.links) {
    const entryA = state[link.from.structure];
    const entryB = state[link.to.structure];
    const blockA = blocks.get(link.from.structure);
    const blockB = blocks.get(link.to.structure);
    if (!entryA || !entryB || !blockA || !blockB) continue;
    const from = resolveAnchor(link.from, entryA, blockA, plugins);
    const to = resolveAnchor(link.to, entryB, blockB, plugins);
    if (!from || !to) continue;
    resolved.push({ link, from, blockA, to, blockB });
  }

  // Sort deterministically by source vertical position, then target position,
  // then id (code-unit order, no Intl for QuickJS portability).
  resolved.sort(
    (p, q) =>
      p.from.cy - q.from.cy ||
      p.from.cx - q.from.cx ||
      p.to.cy - q.to.cy ||
      p.to.cx - q.to.cx ||
      (p.link.id < q.link.id ? -1 : p.link.id > q.link.id ? 1 : 0),
  );

  const trackMod = Math.max(1, tracks);
  const edges: SceneEdge[] = [];
  resolved.forEach((entry, k) => {
    const track = k % trackMod;
    const trackOffset = 10 + track * LANE_STEP;
    const pts = routeOrthogonal(
      entry.from,
      entry.blockA,
      entry.to,
      entry.blockB,
      columns,
      trackOffset,
    );
    const start = pts[0]!;
    const end = pts.at(-1)!;
    const via = pts.slice(1, -1);
    const label =
      entry.link.label !== undefined && entry.link.label !== ''
        ? entry.link.label
        : undefined;
    const rawEdge: SceneEdge = {
      type: 'edge',
      key: `$links/edge/${entry.link.id}`,
      x1: start.x,
      y1: start.y,
      x2: end.x,
      y2: end.y,
      role: highlighted.has(entry.link.id) ? 'highlight' : 'link',
      directed: true,
      dashed: true,
      ...(via.length === 0 ? {} : { via }),
      ...(label === undefined ? {} : { label }),
      description: describeLink(entry.link, options.locale),
      fontSize: options.indexFontSize,
    };
    edges.push(rawEdge);
  });

  // Avoid unused param warning if vis is reserved for future theme/title metadata.
  void vis;
  return placeCrossLinkLabels(
    edges,
    blocks,
    sceneWidth,
    sceneHeight,
    options.fonts,
  );
}
