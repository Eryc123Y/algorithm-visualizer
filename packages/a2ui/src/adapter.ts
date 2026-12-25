/**
 * Algomotion -> A2UI v1.0 adapter and stateful interactive session (ADR 0051).
 *
 * Bridges any algomotion document (including protocol 1.3 cross-structure
 * links and ADR 0050 third-party structure kind plugins) or registry algorithm
 * run (`algorithm` + `input`, ADR 0032) and ADR 0020 step selectors into
 * deterministic A2UI v1.0 message streams with incremental `updateDataModel`
 * action handling.
 */
import {
  codeListings,
  loadTrace,
  parseSelector,
  PluginSafetyError,
  sectionAt,
  selectFrame,
  selectFrames,
  selectorOf,
  selectSeries,
  type AnyStructureKindPlugin,
  type CodeListing,
  type ExtendedTrace,
  type FigureLayout,
  type PluginRegistry,
} from '@algomotion/core';
import { runAlgorithm } from '@algomotion/recipes';
import {
  err,
  isLocale,
  LOCALES,
  ok,
  type Diagnostic,
  type ExtendedVisualization,
  type Locale,
  type Result,
  type UnknownCustomKindPolicy,
} from '@algomotion/spec';
import {
  isThemeName,
  prepareFigures,
  themeNames,
  type Figure,
  type PreparedFigures,
  type ThemeName,
} from '@algomotion/svg';

import { A2UI_CHROME_TEXT } from './chrome.ts';
import {
  buildBasicComponents,
  buildBasicSeriesComponents,
  buildCustomPlayerComponents,
} from './components.ts';
import {
  A2UI_ALGOMOTION_CATALOG_ID,
  A2UI_BASIC_CATALOG_ID,
  A2UI_SURFACE_ID_PATTERN,
  A2UI_VERSION,
  parseA2uiAction,
  type A2uiComponent,
  type A2uiMessage,
  type A2uiUserAction,
} from './protocol.ts';
import { canonicalJson, encodeSvgDataUri } from './serialize.ts';

/** Input visualization source: either a raw/canonical document or a registry run. */
export type A2uiSource =
  | { readonly document: unknown; readonly algorithm?: undefined }
  | {
      readonly algorithm: string;
      readonly input?: unknown;
      readonly document?: undefined;
    };

/** Target A2UI catalog mode: universal Basic Catalog or custom `AlgoMotionPlayer`. */
export type A2uiCatalogMode = 'basic' | 'algomotion';

/** Shared configuration for `createA2uiSession` and `toA2uiMessages`. */
export interface A2uiOptions {
  /** Stable A2UI surface identifier. Default `'algomotion'`. */
  readonly surfaceId?: string | undefined;
  /** Target component catalog. Default `'basic'`. */
  readonly catalog?: A2uiCatalogMode | undefined;
  /** Initial frame number or ADR 0020 selector (e.g. `'relax#2'`, `'insert-5'`, `'-1'`). Default `0`. */
  readonly step?: string | number | undefined;
  /** Built-in algomotion theme name. Default `'light'`. */
  readonly theme?: ThemeName | undefined;
  /** Placement of auxiliary `place: "side"` structures. Default `'wide'`. */
  readonly layout?: FigureLayout | undefined;
  /** Chrome and recipe narration locale (`'en'` or `'zh'`). Default `'en'`. */
  readonly locale?: Locale | undefined;
  /** Preferred code listing language (e.g. `'python'`, `'cpp'`). Defaults to `'pseudocode'` or first listing. */
  readonly language?: string | undefined;
  /** Include source code listing in Basic Catalog output when code exists. Default `true`. */
  readonly includeCode?: boolean | undefined;
  /** Include interactive step controls (`Button`s + `Slider`) in Basic Catalog output. Default `true`. */
  readonly includeControls?: boolean | undefined;
  /** Include section jump buttons in Basic Catalog output when sections exist. Default `true`. */
  readonly includeSections?: boolean | undefined;
  /** Third-party structure kind plugins (ADR 0050). */
  readonly plugins?:
    PluginRegistry | readonly AnyStructureKindPlugin[] | undefined;
  /** Fallback policy for unregistered custom structure kinds (ADR 0050). Default `'error'`. */
  readonly unknownCustomKinds?: UnknownCustomKindPolicy | undefined;
}

/** Options for one-shot `toA2uiMessages`, supporting multi-frame `steps` strips. */
export interface A2uiSeriesOptions extends A2uiOptions {
  /** ADR 0020 selectors rendered as a multi-frame Basic Catalog strip sharing one canvas. */
  readonly steps?: readonly (string | number)[] | undefined;
}

/** Immutable snapshot of an `A2uiSession`'s current viewing state. */
export interface A2uiSessionState {
  readonly surfaceId: string;
  readonly catalog: A2uiCatalogMode;
  readonly frame: number;
  readonly frames: number;
  readonly selector: string;
  readonly theme: ThemeName;
  readonly layout: FigureLayout;
  readonly locale: Locale;
  readonly language?: string | undefined;
  readonly sectionId?: string | undefined;
}

/** Stateful A2UI session emitting initial streams and incremental action updates. */
export interface A2uiSession {
  readonly surfaceId: string;
  readonly catalogId: string;
  readonly frames: number;
  readonly state: A2uiSessionState;
  /** Emits `[createSurface, updateComponents, updateDataModel]`. */
  initialMessages(): readonly A2uiMessage[];
  /** Validates and applies an incoming A2UI action, returning incremental update messages. */
  handleAction(
    rawAction: unknown,
  ): Result<readonly A2uiMessage[], readonly Diagnostic[]>;
  /** Emits `[deleteSurface]` for surface teardown. */
  deleteMessages(): readonly A2uiMessage[];
}

const LAYOUTS: readonly FigureLayout[] = ['wide', 'narrow'];
const CATALOGS: readonly A2uiCatalogMode[] = ['basic', 'algomotion'];

const fail = (
  code: string,
  path: string,
  message: string,
  hint?: string,
): Result<never, readonly Diagnostic[]> =>
  err([{ code, path, message, ...(hint === undefined ? {} : { hint }) }]);

/** Converts plugin registration or layout sandbox exceptions into structured diagnostics. */
function pluginErrorToDiagnostics(error: unknown): readonly Diagnostic[] {
  if (error instanceof PluginSafetyError) {
    return [
      {
        code: error.code,
        path: `$.structures.${error.structureName}`,
        message: error.message,
      },
    ];
  }
  return [
    {
      code: 'PLUGIN_ERROR',
      path: '$',
      message: error instanceof Error ? error.message : String(error),
    },
  ];
}

interface ValidatedOptions {
  readonly surfaceId: string;
  readonly catalog: A2uiCatalogMode;
  readonly theme: ThemeName;
  readonly layout: FigureLayout;
  readonly locale: Locale;
  readonly language: string | undefined;
  readonly includeCode: boolean;
  readonly includeControls: boolean;
  readonly includeSections: boolean;
  readonly plugins:
    PluginRegistry | readonly AnyStructureKindPlugin[] | undefined;
  readonly unknownCustomKinds: UnknownCustomKindPolicy;
}

/** Validates top-level adapter options before running algorithms or parsing traces. */
function validateOptions(
  options: A2uiOptions,
): Result<ValidatedOptions, readonly Diagnostic[]> {
  if (
    typeof options !== 'object' ||
    options === null ||
    Array.isArray(options)
  ) {
    return fail(
      'INVALID_OPTIONS',
      '$',
      'A2UI options must be a plain object when provided',
    );
  }
  const surfaceId = options.surfaceId ?? 'algomotion';
  if (
    typeof surfaceId !== 'string' ||
    !A2UI_SURFACE_ID_PATTERN.test(surfaceId)
  ) {
    return fail(
      'INVALID_SURFACE_ID',
      '$.surfaceId',
      `Invalid surfaceId ${JSON.stringify(surfaceId)}`,
      'Use 1 to 64 characters matching [A-Za-z0-9_.:-].',
    );
  }
  const catalog = options.catalog ?? 'basic';
  if (!CATALOGS.includes(catalog)) {
    return fail(
      'INVALID_CATALOG',
      '$.catalog',
      `Unknown catalog mode ${JSON.stringify(catalog)}`,
      `Valid catalog modes: ${CATALOGS.join(', ')}.`,
    );
  }
  const theme = options.theme ?? 'light';
  if (!isThemeName(theme)) {
    return fail(
      'UNKNOWN_THEME',
      '$.theme',
      `No theme named ${JSON.stringify(theme)}`,
      `Themes: ${themeNames.join(', ')}.`,
    );
  }
  const layout = options.layout ?? 'wide';
  if (!LAYOUTS.includes(layout)) {
    return fail(
      'UNKNOWN_LAYOUT',
      '$.layout',
      `No layout named ${JSON.stringify(layout)}`,
      `Layouts: ${LAYOUTS.join(', ')}.`,
    );
  }
  const locale = options.locale ?? 'en';
  if (!isLocale(locale)) {
    return fail(
      'UNKNOWN_LOCALE',
      '$.locale',
      `No locale named ${JSON.stringify(locale)}`,
      `Locales: ${LOCALES.join(', ')}.`,
    );
  }
  if (options.language !== undefined && typeof options.language !== 'string') {
    return fail(
      'INVALID_OPTIONS',
      '$.language',
      'A2UI option `language` must be a string when provided',
    );
  }
  for (const flag of [
    ['includeCode', options.includeCode],
    ['includeControls', options.includeControls],
    ['includeSections', options.includeSections],
  ] as const) {
    if (flag[1] !== undefined && typeof flag[1] !== 'boolean') {
      return fail(
        'INVALID_OPTIONS',
        `$.${flag[0]}`,
        `A2UI option \`${flag[0]}\` must be a boolean when provided`,
      );
    }
  }
  const unknownCustomKinds = options.unknownCustomKinds ?? 'error';
  if (unknownCustomKinds !== 'error' && unknownCustomKinds !== 'fallback') {
    return fail(
      'INVALID_OPTIONS',
      '$.unknownCustomKinds',
      `Invalid unknownCustomKinds policy ${JSON.stringify(unknownCustomKinds)}`,
      'Use "error" or "fallback".',
    );
  }
  return ok({
    surfaceId,
    catalog,
    theme,
    layout,
    locale,
    language: options.language,
    includeCode: options.includeCode ?? true,
    includeControls: options.includeControls ?? true,
    includeSections: options.includeSections ?? true,
    plugins: options.plugins,
    unknownCustomKinds,
  });
}

/** Resolves either a raw document or a registry algorithm run into a canonical trace. */
function loadSourceTrace(
  source: A2uiSource,
  opts: ValidatedOptions,
): Result<
  { readonly trace: ExtendedTrace; readonly rawDoc: unknown },
  readonly Diagnostic[]
> {
  if (typeof source !== 'object' || source === null) {
    return fail(
      'INVALID_SOURCE',
      '$',
      'A2UI source must specify either `document` or `algorithm`',
    );
  }
  const hasDoc = source.document !== undefined;
  const hasAlg = source.algorithm !== undefined;
  if (hasDoc === hasAlg) {
    return fail(
      'INVALID_SOURCE',
      '$',
      'Provide exactly one of `document` or `algorithm` in A2UI source',
    );
  }
  let rawDoc: unknown;
  if (hasAlg) {
    if (typeof source.algorithm !== 'string' || source.algorithm.length === 0) {
      return fail(
        'INVALID_SOURCE',
        '$.algorithm',
        'A2UI source `algorithm` must be a non-empty string',
      );
    }
    const ran = runAlgorithm(source.algorithm, source.input, {
      locale: opts.locale,
    });
    if (!ran.ok) return ran;
    rawDoc = ran.value.document;
  } else {
    rawDoc = source.document;
  }

  try {
    const loaded =
      opts.plugins === undefined && opts.unknownCustomKinds === 'error'
        ? loadTrace(rawDoc)
        : loadTrace(rawDoc, {
            ...(opts.plugins === undefined ? {} : { plugins: opts.plugins }),
            unknownCustomKinds: opts.unknownCustomKinds,
          });
    return loaded.ok ? ok({ trace: loaded.value, rawDoc }) : loaded;
  } catch (error) {
    return err(pluginErrorToDiagnostics(error));
  }
}

/**
 * Resolves a single frame or section opening frame from a step selector,
 * matching `<algo-player>`'s `openingFrame` semantics (ADR 0020).
 */
function resolveOpeningFrame(
  doc: ExtendedVisualization,
  selector: string | number | undefined,
): Result<number, readonly Diagnostic[]> {
  if (selector === undefined) return ok(0);
  const range = selectFrames(doc, selector);
  if (!range.ok) return err([range.error]);
  if (range.value.from === range.value.to) return ok(range.value.from);

  // Bare section selectors open on the section's first step; multi-frame ranges fail.
  const parsed =
    typeof selector === 'string' ? parseSelector(selector) : undefined;
  if (
    parsed?.ok === true &&
    parsed.value.type === 'name' &&
    parsed.value.section === undefined &&
    parsed.value.nth === undefined
  ) {
    const sectionName = parsed.value.name;
    const sec = doc.sections?.find((s) => s.id === sectionName);
    if (sec !== undefined) return ok(sec.start + 1);
  }
  const single = selectFrame(doc, selector);
  return single.ok ? ok(single.value) : err([single.error]);
}

/** Chooses initial code listing language: preferred -> pseudocode -> first listing. */
function pickInitialLanguage(
  listings: readonly CodeListing[],
  preferred: string | undefined,
): string | undefined {
  if (listings.length === 0) return undefined;
  if (preferred !== undefined) {
    const found = listings.find((l) => l.language === preferred);
    if (found !== undefined) return found.language;
  }
  const pseudo = listings.find((l) => l.language === 'pseudocode');
  return (pseudo ?? listings[0])?.language;
}

/** Formats step variables deterministically in code-unit key order (no `Intl`). */
function formatVarsText(
  vars: Readonly<Record<string, unknown>> | undefined,
  locale: Locale,
): string {
  if (vars === undefined) return '';
  const keys = Object.keys(vars).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  if (keys.length === 0) return '';
  const entries = keys.map((k) => `${k} = ${canonicalJson(vars[k])}`);
  return `${A2UI_CHROME_TEXT[locale].variables}: ${entries.join(', ')}`;
}

/** Formats a source code listing with 1-based line numbers and active-line marker. */
function formatCodeText(
  listing: CodeListing | undefined,
  activeLine: number | undefined,
): string {
  if (listing === undefined) return '';
  const lines = listing.source.code.split('\n');
  const pad = String(lines.length).length;
  return lines
    .map((line, i) => {
      const n = i + 1;
      const prefix = n === activeLine ? '>' : ' ';
      const num = String(n).padStart(pad, ' ');
      return `${prefix} ${num} | ${line}`;
    })
    .join('\n');
}

/** Builds a theme-scoped SVG `PreparedFigures` cache with safe plugin error handling. */
function prepareFiguresForTheme(
  doc: ExtendedVisualization,
  theme: ThemeName,
  opts: ValidatedOptions,
): Result<PreparedFigures, readonly Diagnostic[]> {
  try {
    return prepareFigures(doc, {
      theme,
      layout: opts.layout,
      locale: opts.locale,
      ...(opts.plugins === undefined ? {} : { plugins: opts.plugins }),
      unknownCustomKinds: opts.unknownCustomKinds,
    });
  } catch (error) {
    return err(pluginErrorToDiagnostics(error));
  }
}

/** Computes the Basic Catalog data model payload for one rendered frame. */
function basicFrameDataModel(
  doc: ExtendedVisualization,
  figure: Figure,
  theme: ThemeName,
  locale: Locale,
  listings: readonly CodeListing[],
  language: string | undefined,
): Record<string, unknown> {
  const t = A2UI_CHROME_TEXT[locale];
  const frame = figure.frame;
  const maxFrame = doc.steps.length;
  const step = frame > 0 ? doc.steps[frame - 1] : undefined;
  const section = sectionAt(doc, frame);
  const status = t.frameStatus(frame, maxFrame, section?.title);
  const narration =
    step?.meta?.narration ?? (frame === 0 ? t.initialState : '');
  const title = doc.title ?? 'Visualization';
  const listing = listings.find((l) => l.language === language) ?? listings[0];
  const activeLine = listing?.lineOf(step);
  const altParts = [title, status, ...(narration === '' ? [] : [narration])];

  return {
    title,
    status,
    sectionTitle: section?.title ?? '',
    narration,
    frame,
    maxFrame,
    selector: figure.selector,
    imageUrl: encodeSvgDataUri(figure.svg),
    imageAlt: altParts.join(' - '),
    varsText: formatVarsText(step?.meta?.vars, locale),
    codeText: formatCodeText(listing, activeLine),
    codeLanguage: listing?.language ?? '',
    theme,
    canPrev: frame > 0,
    canNext: frame < maxFrame,
  };
}

/** Computes the custom `AlgoMotionPlayer` catalog data model payload. */
function customPlayerDataModel(
  doc: ExtendedVisualization,
  frame: number,
  theme: ThemeName,
  layout: FigureLayout,
  locale: Locale,
  language: string | undefined,
): Record<string, unknown> {
  return {
    player: {
      document: doc,
      frame,
      selector: selectorOf(doc, frame),
      theme,
      layout,
      locale,
      ...(language === undefined ? {} : { language }),
    },
  };
}

/** Applies one validated user action to mutable session state, returning errors on invalid targets. */
function resolveActionTransition(
  action: A2uiUserAction,
  doc: ExtendedVisualization,
  listings: readonly CodeListing[],
  current: {
    readonly frame: number;
    readonly theme: ThemeName;
    readonly language: string | undefined;
  },
): Result<
  {
    readonly frame: number;
    readonly theme: ThemeName;
    readonly language: string | undefined;
  },
  readonly Diagnostic[]
> {
  const maxFrame = doc.steps.length;
  switch (action.name) {
    case 'first':
      return ok({ ...current, frame: 0 });
    case 'last':
      return ok({ ...current, frame: maxFrame });
    case 'prev':
      return ok({ ...current, frame: Math.max(0, current.frame - 1) });
    case 'next':
      return ok({ ...current, frame: Math.min(maxFrame, current.frame + 1) });
    case 'seek': {
      const ctx = action.context;
      const rawSelector = ctx?.['selector'];
      if (typeof rawSelector === 'string') {
        const resolved = resolveOpeningFrame(doc, rawSelector);
        return resolved.ok
          ? ok({ ...current, frame: resolved.value })
          : resolved;
      }
      const rawNum = ctx?.['frame'] ?? ctx?.['value'];
      if (
        typeof rawNum !== 'number' ||
        !Number.isInteger(rawNum) ||
        rawNum < 0 ||
        rawNum > maxFrame
      ) {
        return fail(
          'OUT_OF_RANGE',
          '$.action.context',
          `seek requires an integer frame in [0, ${maxFrame}] or a valid selector string`,
        );
      }
      return ok({ ...current, frame: rawNum });
    }
    case 'select_section': {
      const sectionId = action.context?.['sectionId'];
      if (typeof sectionId !== 'string') {
        return fail(
          'INVALID_ACTION',
          '$.action.context.sectionId',
          'select_section requires a string sectionId',
        );
      }
      const found = doc.sections?.find((s) => s.id === sectionId);
      if (found === undefined) {
        return fail(
          'NO_MATCH',
          '$.action.context.sectionId',
          `No section named ${JSON.stringify(sectionId)}`,
        );
      }
      return ok({ ...current, frame: found.start + 1 });
    }
    case 'select_language': {
      const lang = action.context?.['language'];
      if (typeof lang !== 'string') {
        return fail(
          'INVALID_ACTION',
          '$.action.context.language',
          'select_language requires a string language',
        );
      }
      if (!listings.some((l) => l.language === lang)) {
        return fail(
          'UNKNOWN_LANGUAGE',
          '$.action.context.language',
          `Language ${JSON.stringify(lang)} is not available in this document`,
        );
      }
      return ok({ ...current, language: lang });
    }
    case 'select_theme': {
      const theme = action.context?.['theme'];
      if (typeof theme !== 'string' || !isThemeName(theme)) {
        return fail(
          'UNKNOWN_THEME',
          '$.action.context.theme',
          `No theme named ${JSON.stringify(theme)}`,
          `Themes: ${themeNames.join(', ')}.`,
        );
      }
      return ok({ ...current, theme });
    }
  }
}

/** Creates a per-theme cached data model renderer for a single A2UI session. */
function createDataModelRenderer(
  doc: ExtendedVisualization,
  listings: readonly CodeListing[],
  opts: ValidatedOptions,
): (
  frame: number,
  theme: ThemeName,
  language: string | undefined,
) => Result<Record<string, unknown>, readonly Diagnostic[]> {
  const figureCache = new Map<ThemeName, PreparedFigures>();
  return (frame, theme, language) => {
    if (opts.catalog === 'algomotion') {
      return ok(
        customPlayerDataModel(
          doc,
          frame,
          theme,
          opts.layout,
          opts.locale,
          language,
        ),
      );
    }
    let prepared = figureCache.get(theme);
    if (prepared === undefined) {
      const built = prepareFiguresForTheme(doc, theme, opts);
      if (!built.ok) return built;
      prepared = built.value;
      figureCache.set(theme, prepared);
    }
    let fig: Result<Figure, readonly Diagnostic[]>;
    try {
      fig = prepared.figure(frame);
    } catch (error) {
      return err(pluginErrorToDiagnostics(error));
    }
    if (!fig.ok) return fig;
    return ok(
      basicFrameDataModel(
        doc,
        fig.value,
        theme,
        opts.locale,
        listings,
        language,
      ),
    );
  };
}

/**
 * Creates a deterministic, stateful A2UI v1.0 session for an algomotion
 * visualization document or registry algorithm run (ADR 0051).
 */
export function createA2uiSession(
  source: A2uiSource,
  options: A2uiOptions = {},
): Result<A2uiSession, readonly Diagnostic[]> {
  const validated = validateOptions(options);
  if (!validated.ok) return validated;
  const opts = validated.value;

  const loaded = loadSourceTrace(source, opts);
  if (!loaded.ok) return loaded;
  const trace = loaded.value.trace;
  const doc = trace.visualization;

  const initialFrameRes = resolveOpeningFrame(doc, options.step);
  if (!initialFrameRes.ok) return initialFrameRes;

  const listings = codeListings(doc);
  const catalogId =
    opts.catalog === 'algomotion'
      ? A2UI_ALGOMOTION_CATALOG_ID
      : A2UI_BASIC_CATALOG_ID;
  const dataModelFor = createDataModelRenderer(doc, listings, opts);

  let currentFrame = initialFrameRes.value;
  let currentTheme: ThemeName = opts.theme;
  let currentLanguage: string | undefined = pickInitialLanguage(
    listings,
    opts.language,
  );

  // Render the initial frame up front so broken custom plugins fail cleanly.
  const initialModel = dataModelFor(
    currentFrame,
    currentTheme,
    currentLanguage,
  );
  if (!initialModel.ok) return initialModel;
  let currentModel: Record<string, unknown> = initialModel.value;

  const hasVars = doc.steps.some(
    (s) => s.meta?.vars !== undefined && Object.keys(s.meta.vars).length > 0,
  );
  const components: readonly A2uiComponent[] =
    opts.catalog === 'algomotion'
      ? buildCustomPlayerComponents(listings.length > 0)
      : buildBasicComponents({
          maxFrame: doc.steps.length,
          locale: opts.locale,
          hasVars,
          includeCode: opts.includeCode && listings.length > 0,
          languages: listings.map((l) => l.language),
          includeControls: opts.includeControls,
          sections: opts.includeSections ? (doc.sections ?? []) : [],
        });

  return ok({
    surfaceId: opts.surfaceId,
    catalogId,
    frames: trace.length + 1,
    get state(): A2uiSessionState {
      const sec = sectionAt(doc, currentFrame);
      return {
        surfaceId: opts.surfaceId,
        catalog: opts.catalog,
        frame: currentFrame,
        frames: trace.length + 1,
        selector: selectorOf(doc, currentFrame),
        theme: currentTheme,
        layout: opts.layout,
        locale: opts.locale,
        ...(currentLanguage === undefined ? {} : { language: currentLanguage }),
        ...(sec === undefined ? {} : { sectionId: sec.id }),
      };
    },
    initialMessages() {
      return [
        {
          version: A2UI_VERSION,
          createSurface: { surfaceId: opts.surfaceId, catalogId },
        },
        {
          version: A2UI_VERSION,
          updateComponents: { surfaceId: opts.surfaceId, components },
        },
        {
          version: A2UI_VERSION,
          updateDataModel: {
            surfaceId: opts.surfaceId,
            path: '/',
            value: currentModel,
          },
        },
      ];
    },
    handleAction(rawAction) {
      const parsed = parseA2uiAction(rawAction);
      if (!parsed.ok) return parsed;
      const action = parsed.value.action;
      if (action.surfaceId !== opts.surfaceId) {
        return fail(
          'SURFACE_MISMATCH',
          '$.action.surfaceId',
          `Action targets surface ${JSON.stringify(action.surfaceId)}, expected ${JSON.stringify(opts.surfaceId)}`,
        );
      }
      const next = resolveActionTransition(action, doc, listings, {
        frame: currentFrame,
        theme: currentTheme,
        language: currentLanguage,
      });
      if (!next.ok) return next;
      const model = dataModelFor(
        next.value.frame,
        next.value.theme,
        next.value.language,
      );
      if (!model.ok) return model;
      currentFrame = next.value.frame;
      currentTheme = next.value.theme;
      currentLanguage = next.value.language;
      currentModel = model.value;
      return ok([
        {
          version: A2UI_VERSION,
          updateDataModel: {
            surfaceId: opts.surfaceId,
            path: '/',
            value: currentModel,
          },
        },
      ]);
    },
    deleteMessages() {
      return [
        {
          version: A2UI_VERSION,
          deleteSurface: { surfaceId: opts.surfaceId },
        },
      ];
    },
  });
}

/**
 * One-shot adapter converting an algomotion document or registry algorithm run
 * into deterministic A2UI v1.0 messages. When `options.steps` is supplied,
 * emits a multi-frame Basic Catalog strip sharing one trace-wide canvas.
 */
export function toA2uiMessages(
  source: A2uiSource,
  options: A2uiSeriesOptions = {},
): Result<readonly A2uiMessage[], readonly Diagnostic[]> {
  if (
    typeof options !== 'object' ||
    options === null ||
    Array.isArray(options)
  ) {
    return fail(
      'INVALID_OPTIONS',
      '$',
      'A2UI options must be a plain object when provided',
    );
  }
  if (options.steps === undefined) {
    const session = createA2uiSession(source, options);
    return session.ok ? ok(session.value.initialMessages()) : session;
  }
  if (options.step !== undefined) {
    return fail(
      'INVALID_OPTIONS',
      '$.steps',
      'Provide either `step` or `steps`, not both',
    );
  }
  if (!Array.isArray(options.steps) || options.steps.length === 0) {
    return fail(
      'INVALID_OPTIONS',
      '$.steps',
      '`steps` must be a non-empty array of frame selectors',
    );
  }

  const validated = validateOptions(options);
  if (!validated.ok) return validated;
  const opts = validated.value;
  if (opts.catalog === 'algomotion') {
    return fail(
      'INVALID_OPTIONS',
      '$.steps',
      'Multi-frame `steps` series is only supported with catalog: "basic"',
      'Pass `step` for a single frame in catalog: "algomotion", or omit `catalog` for a Basic Catalog strip.',
    );
  }

  const loaded = loadSourceTrace(source, opts);
  if (!loaded.ok) return loaded;
  const doc = loaded.value.trace.visualization;
  const selected = selectSeries(doc, options.steps);
  if (!selected.ok) return err([selected.error]);

  const prepared = prepareFiguresForTheme(doc, opts.theme, opts);
  if (!prepared.ok) return prepared;

  let figures: readonly Figure[];
  try {
    const res = prepared.value.figures(options.steps);
    if (!res.ok) return res;
    figures = res.value;
  } catch (error) {
    return err(pluginErrorToDiagnostics(error));
  }

  const t = A2UI_CHROME_TEXT[opts.locale];
  const title = doc.title ?? 'Visualization';
  const maxFrame = doc.steps.length;
  const frameItems = figures.map((fig) => {
    const step = fig.frame > 0 ? doc.steps[fig.frame - 1] : undefined;
    const section = sectionAt(doc, fig.frame);
    const status = t.frameStatus(fig.frame, maxFrame, section?.title);
    const narration =
      step?.meta?.narration ?? (fig.frame === 0 ? t.initialState : '');
    const altParts = [title, status, ...(narration === '' ? [] : [narration])];
    return {
      frame: fig.frame,
      selector: fig.selector,
      status,
      narration,
      imageUrl: encodeSvgDataUri(fig.svg),
      imageAlt: altParts.join(' - '),
    };
  });

  const components = buildBasicSeriesComponents(frameItems.length);
  return ok([
    {
      version: A2UI_VERSION,
      createSurface: {
        surfaceId: opts.surfaceId,
        catalogId: A2UI_BASIC_CATALOG_ID,
      },
    },
    {
      version: A2UI_VERSION,
      updateComponents: { surfaceId: opts.surfaceId, components },
    },
    {
      version: A2UI_VERSION,
      updateDataModel: {
        surfaceId: opts.surfaceId,
        path: '/',
        value: { title, theme: opts.theme, frames: frameItems },
      },
    },
  ]);
}
