/**
 * Layout of whole frames: `layoutState(vis, state, metrics) → Scene`.
 *
 * Layout is pure and DOM-free (ADR 0003). It takes metrics measured over the
 * whole trace (ADR 0008) so that sizes and positions do not jump between
 * frames, with text measured in the fonts of the layout options (ADR 0024).
 */
import {
  isBuiltInKindName,
  type AnyStructureDecl,
  type CustomKindName,
  type CustomStructureDecl,
  type ExtendedVisualization,
  type StructureDecl,
  type StructureKindName,
  type Visualization,
} from '@algomotion/spec';

import type { Block } from '../kind.ts';
import {
  isCustomState,
  type AnyKindedState,
  type ExtendedVisualizationState,
  type VisualizationState,
} from '../kinds/index.ts';
import { initLinks, type LinkLayerState } from '../links.ts';
import { sandboxBlock, type PluginRegistry } from '../plugins.ts';
import { runtimes, type CoreTypeMap } from '../registry.ts';
import type { ExtendedTrace } from '../trace.ts';
import {
  fallbackKindRuntime,
  type FallbackMetrics,
  type FallbackState,
} from './fallback.ts';
import {
  layoutCrossLinks,
  linkMargins,
  measureLinkLayer,
  measureTraceLinks,
  type LinkMetrics,
  type PlacedBlock,
  type PlacedColumn,
} from './links.ts';
import {
  defaultFonts,
  defaultLayoutOptions,
  type LayoutFonts,
  type LayoutOptions,
} from './options.ts';
import { arrangeStructures, type FigureColumn } from './placement.ts';
import type { Scene, SceneItem } from './scene.ts';

export * from './array.ts';
export * from './btree.ts';
export * from './plane.ts';
export * from './graph.ts';
export * from './hash-table.ts';
export * from './table.ts';
export * from './array-heap.ts';
export * from './common.ts';
export * from './edge-label.ts';
export * from './fallback.ts';
export * from './linked-list.ts';
export * from './links.ts';
export * from './priority-queue.ts';
export * from './queue.ts';
export * from './skip-list.ts';
export * from './stack.ts';
export * from './tree.ts';
export * from './node-tree.ts';
export * from './notes.ts';
export * from './options.ts';
export * from './words.ts';
export * from './placement.ts';
export * from './scene.ts';

/** Metrics of one built-in structure, tagged with its kind. */
export type KindedMetrics<K extends StructureKindName = StructureKindName> = {
  [P in K]: { readonly kind: P; readonly metrics: CoreTypeMap[P]['metrics'] };
}[K];

/** Metrics of one third-party structure (plugin or fallback). */
export interface CustomKindMetrics {
  readonly kind: CustomKindName;
  readonly metrics: unknown;
  readonly fallback?: true;
}

/** Any structure metrics: built-in or third-party. */
export type AnyKindedMetrics = KindedMetrics | CustomKindMetrics;

function isCustomMetrics(m: AnyKindedMetrics): m is CustomKindMetrics {
  return !isBuiltInKindName(m.kind);
}

/** Metrics of every built-in structure in a visualization, keyed by name. */
export type SceneMetrics = Readonly<Record<string, KindedMetrics>>;

/** Metrics of every structure in an extended visualization, keyed by name. */
export type ExtendedSceneMetrics = Readonly<Record<string, AnyKindedMetrics>>;

// Generic dispatch helpers; see kinds/index.ts for the pattern.

function measureOf<K extends StructureKindName>(
  kind: K,
  state: CoreTypeMap[K]['state'],
  decl: CoreTypeMap[K]['decl'],
  fonts: LayoutFonts,
) {
  return runtimes[kind].measure(state, decl, fonts);
}

function mergeOf<K extends StructureKindName>(
  kind: K,
  a: CoreTypeMap[K]['metrics'],
  b: CoreTypeMap[K]['metrics'],
) {
  return runtimes[kind].mergeMetrics(a, b);
}

function layoutOf<K extends StructureKindName>(
  kind: K,
  input: Parameters<(typeof runtimes)[K]['layout']>[0],
): Block {
  return runtimes[kind].layout(input);
}

function measureStructure(
  entry: AnyKindedState,
  decl: AnyStructureDecl,
  fonts: LayoutFonts,
  plugins?: PluginRegistry,
): AnyKindedMetrics {
  if (!isCustomState(entry)) {
    return {
      kind: entry.kind,
      metrics: measureOf(entry.kind, entry.state, decl as StructureDecl, fonts),
    } as KindedMetrics;
  }
  if (entry.fallback === true) {
    return {
      kind: entry.kind,
      metrics: fallbackKindRuntime.measure(
        entry.state as FallbackState,
        decl as CustomStructureDecl,
        fonts,
      ),
      fallback: true,
    };
  }
  const plugin = plugins?.get(entry.kind);
  if (plugin === undefined)
    throw new Error(`Custom structure kind "${entry.kind}" is not registered`);
  return {
    kind: entry.kind,
    metrics: plugin.runtime.measure(entry.state, decl, fonts),
  };
}

function mergeStructure(
  a: AnyKindedMetrics,
  b: AnyKindedMetrics,
  plugins?: PluginRegistry,
): AnyKindedMetrics {
  if (a.kind !== b.kind) {
    throw new Error(
      `Cannot merge metrics for kind "${a.kind}" with kind "${b.kind}"`,
    );
  }
  if (!isCustomMetrics(a) && !isCustomMetrics(b)) {
    return {
      kind: a.kind,
      metrics: mergeOf(a.kind, a.metrics, b.metrics),
    } as KindedMetrics;
  }
  if (!isCustomMetrics(a) || !isCustomMetrics(b)) {
    throw new Error(
      `Cannot merge metrics for built-in kind "${a.kind}" with custom kind "${b.kind}"`,
    );
  }
  if (Boolean(a.fallback) !== Boolean(b.fallback)) {
    throw new Error(
      `Cannot merge fallback and plugin metrics for custom kind "${a.kind}"`,
    );
  }
  if (a.fallback === true) {
    return {
      kind: a.kind,
      metrics: fallbackKindRuntime.mergeMetrics(
        a.metrics as FallbackMetrics,
        b.metrics as FallbackMetrics,
      ),
      fallback: true,
    };
  }
  const plugin = plugins?.get(a.kind);
  if (plugin === undefined)
    throw new Error(`Custom structure kind "${a.kind}" is not registered`);
  return {
    kind: a.kind,
    metrics: plugin.runtime.mergeMetrics(a.metrics, b.metrics),
  };
}

/** Metrics of one state, with text measured in `fonts`. */
export function measureState(
  vis: Visualization,
  state: VisualizationState,
  fonts?: LayoutFonts,
): SceneMetrics;
export function measureState(
  vis: ExtendedVisualization,
  state: ExtendedVisualizationState,
  fonts?: LayoutFonts,
  plugins?: PluginRegistry,
): ExtendedSceneMetrics;
export function measureState(
  vis: ExtendedVisualization,
  state: ExtendedVisualizationState,
  fonts: LayoutFonts = defaultFonts,
  plugins?: PluginRegistry,
): ExtendedSceneMetrics {
  const out: Record<string, AnyKindedMetrics> = {};
  for (const [name, entry] of Object.entries(state)) {
    const decl = vis.structures[name];
    if (decl !== undefined)
      out[name] = measureStructure(entry, decl, fonts, plugins);
  }
  return out;
}

export function mergeMetrics(a: SceneMetrics, b: SceneMetrics): SceneMetrics;
export function mergeMetrics(
  a: ExtendedSceneMetrics,
  b: ExtendedSceneMetrics,
  plugins?: PluginRegistry,
): ExtendedSceneMetrics;
export function mergeMetrics(
  a: ExtendedSceneMetrics,
  b: ExtendedSceneMetrics,
  plugins?: PluginRegistry,
): ExtendedSceneMetrics {
  const out: Record<string, AnyKindedMetrics> = { ...a };
  for (const [name, m] of Object.entries(b)) {
    const prev = out[name];
    out[name] = prev === undefined ? m : mergeStructure(prev, m, plugins);
  }
  return out;
}

/** Measures every frame of a trace, with text measured in `fonts`. */
export function measureTrace(
  trace: ExtendedTrace,
  fonts: LayoutFonts = defaultFonts,
): ExtendedSceneMetrics {
  const vis = trace.visualization;
  let metrics = measureState(vis, trace.frame(0).state, fonts, trace.plugins);
  for (let i = 1; i <= trace.length; i++)
    metrics = mergeMetrics(
      metrics,
      measureState(vis, trace.frame(i).state, fonts, trace.plugins),
      trace.plugins,
    );
  return metrics;
}

/** Lays out one structure entry (built-in, registered plugin, or fallback). */
function layoutEntry(
  name: string,
  title: string,
  decl: AnyStructureDecl,
  entry: AnyKindedState,
  m: AnyKindedMetrics,
  origin: { readonly x: number; readonly y: number },
  region: FigureColumn['region'],
  closed: boolean,
  options: LayoutOptions,
  plugins?: PluginRegistry,
): Block {
  const baseInput = {
    name,
    title,
    decl,
    state: entry.state,
    metrics: m.metrics,
    origin,
    region,
    ...(closed ? { pointersShown: false } : {}),
    options,
  };
  if (!isCustomState(entry)) {
    return layoutOf(
      entry.kind,
      baseInput as Parameters<
        (typeof runtimes)[typeof entry.kind]['layout']
      >[0],
    );
  }
  if (entry.fallback === true) {
    return sandboxBlock(
      name,
      fallbackKindRuntime.layout(
        baseInput as Parameters<typeof fallbackKindRuntime.layout>[0],
      ),
      entry.kind,
    );
  }
  const plugin = plugins?.get(entry.kind);
  if (plugin === undefined)
    throw new Error(`Custom structure kind "${entry.kind}" is not registered`);
  return sandboxBlock(name, plugin.runtime.layout(baseInput), entry.kind);
}

/** A column's items, placed blocks, and size. */
interface ColumnLayout {
  readonly items: readonly SceneItem[];
  readonly blocks: readonly PlacedBlock[];
  readonly width: number;
  readonly height: number;
}

/**
 * Lays out the structures of one column top to bottom from `origin`,
 * skipping any the state lacks.
 */
function layoutColumn(
  vis: ExtendedVisualization,
  state: ExtendedVisualizationState,
  measured: ExtendedSceneMetrics,
  column: FigureColumn,
  columnIndex: number,
  origin: { readonly x: number; readonly y: number },
  structureGap: number,
  o: LayoutOptions,
  closed: ReadonlySet<string>,
  plugins?: PluginRegistry,
): ColumnLayout {
  const items: SceneItem[] = [];
  const blocks: PlacedBlock[] = [];
  let y = origin.y;
  let width = 0;
  let row = 0;
  // Room closed bands give up in this frame, kept in the column's size.
  let reserved = 0;
  // A lone structure's id says nothing the figure does not; a label does.
  const lone = Object.keys(vis.structures).length === 1;
  for (const name of column.names) {
    const decl = vis.structures[name]!;
    const entry = state[name];
    const m =
      measured[name] ??
      (entry && measureStructure(entry, decl, o.fonts, plugins));
    if (entry === undefined || m === undefined) continue;
    if (row > 0) y += structureGap;

    const blockTop = y;
    const block = layoutEntry(
      name,
      decl.label ?? name,
      decl,
      entry,
      m,
      { x: origin.x, y: blockTop },
      column.region,
      closed.has(name),
      lone && decl.label === undefined ? { ...o, showTitles: false } : o,
      plugins,
    );
    // A loop, not push(...items): spreading a large array overflows the stack.
    for (const item of block.items) items.push(item);
    blocks.push({
      name,
      column: columnIndex,
      row,
      rect: {
        x1: origin.x,
        y1: blockTop,
        x2: origin.x + block.width,
        y2: blockTop + block.height,
      },
      items: block.items,
    });
    width = Math.max(width, block.width);
    y += block.height;
    reserved += block.reserved ?? 0;
    row += 1;
  }
  return { items, blocks, width, height: y - origin.y + reserved };
}

/**
 * Lays out one state. `metrics` default to the state's own; metrics passed
 * in must have been measured with `options.fonts`. Structures go in the
 * columns of `arrangeStructures` (ADR 0029): a second column starts after
 * the widest block of the first, plus `columnGap`. When cross-structure links
 * are present (ADR 0049), routing corridors are reserved from `linkMetrics` so
 * the canvas size stays constant across every frame of a trace.
 */
export function layoutState(
  vis: ExtendedVisualization,
  state: ExtendedVisualizationState,
  metrics?: ExtendedSceneMetrics,
  options: LayoutOptions = defaultLayoutOptions,
  closedBands: ReadonlySet<string> = new Set(),
  links?: LinkLayerState,
  linkMetrics?: LinkMetrics,
  plugins?: PluginRegistry,
): Scene {
  const o = options;
  const measured = metrics ?? measureState(vis, state, o.fonts, plugins);
  const activeLinks =
    links !== undefined
      ? links
      : vis.links !== undefined && vis.links.length > 0
        ? (() => {
            const initialized = initLinks(vis.links, state, plugins);
            return initialized.ok ? initialized.value : undefined;
          })()
        : undefined;
  const resolvedLinkMetrics =
    linkMetrics ?? measureLinkLayer(activeLinks, o.fonts);
  const margins = linkMargins(resolvedLinkMetrics, o);

  const items: SceneItem[] = [];
  const blocks = new Map<string, PlacedBlock>();
  const columns: PlacedColumn[] = [];
  let x = margins.left;
  let width = 0;
  let height = 0;

  for (const [k, column] of arrangeStructures(
    vis.structures,
    o.layout,
  ).entries()) {
    if (k > 0) x += margins.columnGap;
    const colStart = x;
    const laid = layoutColumn(
      vis,
      state,
      measured,
      column,
      k,
      { x: colStart, y: margins.top },
      margins.structureGap,
      o,
      closedBands,
      plugins,
    );
    for (const item of laid.items) items.push(item);
    for (const block of laid.blocks) blocks.set(block.name, block);
    columns.push({
      index: k,
      x1: colStart,
      x2: colStart + laid.width,
      y1: margins.top,
      y2: margins.top + laid.height,
    });
    x += laid.width;
    width = x - margins.left;
    height = Math.max(height, laid.height);
  }

  const sceneWidth = margins.left + width + margins.right;
  const sceneHeight = margins.top + height + margins.bottom;

  if (activeLinks !== undefined && activeLinks.links.length > 0) {
    const routed = layoutCrossLinks(
      vis,
      state,
      activeLinks,
      blocks,
      columns,
      sceneWidth,
      sceneHeight,
      margins.tracks,
      o,
      plugins,
    );
    for (const item of routed) items.push(item);
  }

  return {
    width: sceneWidth,
    height: sceneHeight,
    title: vis.title ?? 'Visualization',
    items,
  };
}

/**
 * For each structure with a pointer band, the first and last frame in
 * which it has a pointer (ADR 0031).
 */
function pointerSpans(trace: ExtendedTrace): Map<string, [number, number]> {
  const spans = new Map<string, [number, number]>();
  for (let i = 0; i <= trace.length; i++)
    for (const [name, entry] of Object.entries(trace.frame(i).state)) {
      if (
        entry.kind !== 'array' &&
        entry.kind !== 'linkedList' &&
        entry.kind !== 'skipList'
      )
        continue;
      if (Object.keys(entry.state.marks.pointers).length === 0) continue;
      const span = spans.get(name);
      if (span === undefined) spans.set(name, [i, i]);
      else span[1] = i;
    }
  return spans;
}

/** Lays out the frames of a trace with metrics shared by all of them. */
export interface TraceLayout {
  readonly metrics: ExtendedSceneMetrics;
  sceneAt(index: number): Scene;
}

export function layoutTrace(
  trace: ExtendedTrace,
  options: Partial<LayoutOptions> = {},
): TraceLayout {
  // `fonts: undefined` (e.g. from a theme without metrics) keeps the default.
  const o: LayoutOptions = {
    ...defaultLayoutOptions,
    ...options,
    fonts: options.fonts ?? defaultFonts,
  };
  const metrics = measureTrace(trace, o.fonts);
  const linksMetrics = measureTraceLinks(trace, o.fonts);
  const spans = pointerSpans(trace);
  // Bands below a built-in pointer-bearing structure open over the frames
  // from its first pointer to its last, and close outside them (ADR 0031).
  // Third-party structures stay open (`pointersShown: undefined`) because
  // `pointerSpans` only tracks built-in array/linkedList/skipList marks.
  const closedAt = (index: number): ReadonlySet<string> =>
    new Set(
      Object.entries(trace.visualization.structures)
        .filter(
          ([, decl]) =>
            decl.kind === 'array' ||
            decl.kind === 'linkedList' ||
            decl.kind === 'skipList',
        )
        .map(([name]) => name)
        .filter((name) => {
          const span = spans.get(name);
          return span === undefined || index < span[0] || index > span[1];
        }),
    );
  return {
    metrics,
    sceneAt: (index) => {
      const frame = trace.frame(index);
      return layoutState(
        trace.visualization,
        frame.state,
        metrics,
        o,
        closedAt(index),
        frame.links,
        linksMetrics,
        trace.plugins,
      );
    },
  };
}
