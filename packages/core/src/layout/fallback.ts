/**
 * Safe fallback runtime and layout for unregistered third-party structure
 * kinds (ADR 0050).
 *
 * When a caller opts into `unknownCustomKinds: 'fallback'`, documents
 * declaring a valid namespaced kind (`<namespace>:<name>`) without a loaded
 * plugin render a clearly captioned placeholder box using standard `SceneBox`
 * and `SceneText` primitives so every theme, SVG, TikZ, and `<algo-player>`
 * displays it cleanly alongside the rest of the visualization.
 */
import { textWidth } from '@algomotion/fonts';
import {
  ok,
  type CustomKindName,
  type CustomStructureDecl,
  type CustomTargetedAction,
  type Locale,
} from '@algomotion/spec';

import type { Block, LayoutInput, StructureState } from '../kind.ts';
import type { CustomKindRuntime } from '../plugins.ts';
import { ceilWidth, titleItems, titleRowHeight, titleWidth } from './common.ts';
import type { LayoutFonts, LayoutOptions } from './options.ts';
import type { SceneItem } from './scene.ts';
import { LAYOUT_WORDS } from './words.ts';

/** Maximum characters of the last action type shown in the fallback caption. */
const MAX_ACTION_LABEL = 24;

/** Maximum characters of the kind id shown inside the fallback placeholder box. */
const MAX_KIND_LABEL = 40;

export interface FallbackData {
  readonly kind: CustomKindName;
  readonly actionCount: number;
  readonly lastAction?: string;
}

export interface FallbackMarks {
  readonly updated: boolean;
}

export type FallbackState = StructureState<FallbackData, FallbackMarks>;

export interface FallbackMetrics {
  readonly maxKindEm: number;
  readonly maxStatusEm: number;
}

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

/** Formats the localized fallback status line without using Intl (QuickJS-safe). */
export function formatFallbackStatus(
  data: FallbackData,
  locale: Locale,
): string {
  const base = LAYOUT_WORDS[locale].pluginRequired;
  if (data.actionCount === 0) return base;
  const action =
    data.lastAction === undefined
      ? undefined
      : truncate(data.lastAction, MAX_ACTION_LABEL);
  if (locale === 'zh') {
    return action === undefined
      ? `${base} · 已应用 ${data.actionCount} 步`
      : `${base} · ${action} (${data.actionCount})`;
  }
  return action === undefined
    ? `${base} · ${data.actionCount} ${data.actionCount === 1 ? 'action' : 'actions'}`
    : `${base} · ${action} (${data.actionCount})`;
}

/** Measures one fallback state across both supported locales so canvas width never jumps. */
function measureFallback(
  state: FallbackState,
  _decl: CustomStructureDecl,
  fonts: LayoutFonts,
): FallbackMetrics {
  const kindLabel = truncate(state.data.kind, MAX_KIND_LABEL);
  const enStatus = formatFallbackStatus(state.data, 'en');
  const zhStatus = formatFallbackStatus(state.data, 'zh');
  return {
    maxKindEm: textWidth(kindLabel, fonts.value),
    maxStatusEm: Math.max(
      textWidth(enStatus, fonts.label),
      textWidth(zhStatus, fonts.label),
    ),
  };
}

function mergeFallbackMetrics(
  a: FallbackMetrics,
  b: FallbackMetrics,
): FallbackMetrics {
  return {
    maxKindEm: Math.max(a.maxKindEm, b.maxKindEm),
    maxStatusEm: Math.max(a.maxStatusEm, b.maxStatusEm),
  };
}

/** Lays out a clean framed placeholder box for an unregistered custom kind. */
export function layoutFallbackBlock({
  name,
  title,
  state,
  metrics,
  origin,
  options: o,
}: LayoutInput<CustomStructureDecl, FallbackState, FallbackMetrics>): Block {
  const kindLabel = truncate(state.data.kind, MAX_KIND_LABEL);
  const statusText = formatFallbackStatus(state.data, o.locale);
  const boxFontSize = Math.min(o.valueFontSize, 15);
  const statusFontSize = o.indexFontSize;

  const boxWidth = Math.max(
    o.minCellWidth * 3,
    ceilWidth(metrics.maxKindEm * boxFontSize + 2 * o.cellPadding),
  );
  const boxHeight = o.cellHeight;
  const statusWidth = ceilWidth(metrics.maxStatusEm * statusFontSize);
  const blockWidth = Math.max(boxWidth, titleWidth(title, o), statusWidth);

  const boxTop = origin.y + titleRowHeight(o);
  const statusY = boxTop + boxHeight + Math.ceil(statusFontSize * 1.1) + 4;
  const blockHeight = boxTop - origin.y + boxHeight + statusFontSize + 14;

  const items: SceneItem[] = [
    ...titleItems(name, title, origin, o),
    {
      type: 'box',
      key: `${name}/fallback-box`,
      x: origin.x,
      y: boxTop,
      width: boxWidth,
      height: boxHeight,
      role: state.marks.updated ? 'highlight' : 'default',
      text: kindLabel,
      fontSize: boxFontSize,
    },
    {
      type: 'text',
      key: `${name}/fallback-status`,
      x: origin.x,
      y: statusY,
      anchor: 'start',
      role: 'label',
      text: statusText,
      fontSize: statusFontSize,
    },
  ];

  return { items, width: blockWidth, height: blockHeight };
}

/**
 * Pure runtime used when `unknownCustomKinds: 'fallback'` encounters an
 * unregistered namespaced custom kind (ADR 0050).
 */
export const fallbackKindRuntime: CustomKindRuntime<
  CustomStructureDecl,
  FallbackState,
  CustomTargetedAction,
  FallbackMetrics
> = {
  init: (decl) => ({
    data: { kind: decl.kind, actionCount: 0 },
    marks: { updated: false },
  }),
  beginStep: (state) =>
    state.marks.updated ? { ...state, marks: { updated: false } } : state,
  reduce: (state, action) =>
    ok({
      data: {
        kind: state.data.kind,
        actionCount: state.data.actionCount + 1,
        lastAction: action.type,
      },
      marks: { updated: true },
    }),
  measure: measureFallback,
  mergeMetrics: mergeFallbackMetrics,
  layout: layoutFallbackBlock,
  validateLinkEndpoint: () => undefined,
  resolveLinkAnchor: (_endpoint, _state, items, name) =>
    items.find((item) => item.key === `${name}/fallback-box`),
};

/** Helper to keep options type referenced cleanly for external consumers. */
export type FallbackLayoutOptions = LayoutOptions;
