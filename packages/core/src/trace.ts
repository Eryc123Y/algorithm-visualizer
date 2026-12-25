/**
 * The timeline engine (ADR 0001): a trace is replayed once up front, which
 * checks every action against the state it applies to, and then serves any
 * frame by replaying from the nearest cached checkpoint.
 */
import {
  err,
  formatPath,
  isBuiltInKindName,
  isCustomKindName,
  ok,
  parseVisualization,
  type Diagnostic,
  type ExtendedStep,
  type ExtendedVisualization,
  type Result,
  type Step,
  type UnknownCustomKindPolicy,
  type Visualization,
} from '@algomotion/spec';

import type { EngineError, ReduceError } from './errors.ts';
import {
  applyAction,
  beginStructureStep,
  initStructure,
  type AnyKindedState,
  type ExtendedVisualizationState,
  type VisualizationState,
} from './kinds/index.ts';
import {
  applyLinkStep,
  beginLinkStep,
  initLinks,
  type LinkLayerState,
} from './links.ts';
import {
  resolvePluginRegistry,
  type AnyStructureKindPlugin,
  type PluginRegistry,
} from './plugins.ts';

/** What a player shows at one point of the timeline. */
export interface Frame<
  S extends ExtendedVisualizationState = VisualizationState,
  T extends ExtendedStep = Step,
> {
  /** 0 is the initial state; frame `n` is the state after step `n`. */
  readonly index: number;
  readonly state: S;
  /**
   * Active cross-structure links at this frame (protocol 1.3, ADR 0049).
   * Absent when the document declares and modifies no cross-structure links.
   */
  readonly links?: LinkLayerState;
  /** The step that produced this frame, or undefined for frame 0. */
  readonly step: T | undefined;
}

export interface Trace<
  V extends ExtendedVisualization = Visualization,
  S extends ExtendedVisualizationState = VisualizationState,
> {
  readonly visualization: V;
  /** Number of steps. Frames are numbered 0 to `length` inclusive. */
  readonly length: number;
  /** Third-party plugin registry bound to this trace, when present (ADR 0050). */
  readonly plugins?: PluginRegistry;
  /** Fallback policy used for unregistered custom kinds (ADR 0050). */
  readonly unknownCustomKinds?: UnknownCustomKindPolicy;
  /** @throws RangeError if `index` is not an integer in `[0, length]`. */
  frame(index: number): Frame<S, V['steps'][number]>;
}

/** A trace whose structures may include third-party custom kinds (ADR 0050). */
export type ExtendedTrace = Trace<
  ExtendedVisualization,
  ExtendedVisualizationState
>;

export interface BaseCompileOptions {
  /** Cache the state every this many steps. Default 32. */
  readonly checkpointInterval?: number | undefined;
  readonly plugins?: undefined;
  readonly unknownCustomKinds?: 'error' | undefined;
}

export interface CompileOptions {
  /** Cache the state every this many steps. Default 32. */
  readonly checkpointInterval?: number | undefined;
  /** Registered third-party structure kind plugins (ADR 0050). */
  readonly plugins?:
    PluginRegistry | readonly AnyStructureKindPlugin[] | undefined;
  /** Policy for unregistered namespaced custom kinds. Default `'error'`. */
  readonly unknownCustomKinds?: UnknownCustomKindPolicy | undefined;
}

type StepFailure = {
  readonly kind: 'actions' | 'links';
  readonly action: number;
  readonly error: ReduceError;
};

interface Snapshot {
  readonly state: ExtendedVisualizationState;
  readonly links?: LinkLayerState;
}

function applyStep(
  snapshot: Snapshot,
  step: ExtendedStep,
  hasLinks: boolean,
  plugins: PluginRegistry | undefined,
): Result<Snapshot, StepFailure> {
  const next: Record<string, AnyKindedState> = {};
  for (const [name, entry] of Object.entries(snapshot.state))
    next[name] = beginStructureStep(entry, plugins);

  for (const [index, action] of step.actions.entries()) {
    // The parser guarantees every target exists.
    const result = applyAction(next[action.target]!, action, plugins);
    if (!result.ok)
      return err({ kind: 'actions', action: index, error: result.error });
    next[action.target] = result.value;
  }

  if (!hasLinks) return ok({ state: next });

  const startLinks = beginLinkStep(
    snapshot.links ?? { links: [], highlight: [] },
  );
  const linkResult = applyLinkStep(startLinks, step.links, next, plugins);
  if (!linkResult.ok)
    return err({
      kind: 'links',
      action: linkResult.error.action,
      error: linkResult.error.error,
    });
  return ok({ state: next, links: linkResult.value });
}

function initialState(
  vis: ExtendedVisualization,
  plugins: PluginRegistry | undefined,
  unknownCustomKinds: UnknownCustomKindPolicy,
): Result<ExtendedVisualizationState, EngineError> {
  const state: Record<string, AnyKindedState> = {};
  for (const [name, decl] of Object.entries(vis.structures)) {
    const kind: string = decl.kind;
    if (!isBuiltInKindName(kind) && !plugins?.has(kind)) {
      if (!isCustomKindName(kind)) {
        return err({
          code: 'INVALID_OPERATION',
          path: formatPath(['structures', name, 'kind']),
          message: `Invalid structure kind "${kind}"`,
          hint: 'Use a built-in kind or a valid non-reserved "<namespace>:<name>" custom kind.',
        });
      }
      if (unknownCustomKinds !== 'fallback') {
        return err({
          code: 'INVALID_OPERATION',
          path: formatPath(['structures', name, 'kind']),
          message: `Custom structure kind "${kind}" is not registered`,
          hint: `Pass a plugin for "${kind}" in options.plugins, or pass unknownCustomKinds: "fallback".`,
        });
      }
    }
    state[name] = initStructure(decl, plugins, unknownCustomKinds);
  }
  return ok(state);
}

/**
 * Replays a parsed visualization and returns a trace whose frames can be
 * read in any order. Stops at the first invalid action, because later
 * errors would describe a state that should never have existed.
 */
export function compileTrace(
  vis: Visualization,
  options?: BaseCompileOptions,
): Result<Trace, readonly EngineError[]>;
export function compileTrace(
  vis: ExtendedVisualization,
  options?: CompileOptions,
): Result<ExtendedTrace, readonly EngineError[]>;
export function compileTrace(
  vis: ExtendedVisualization,
  options: CompileOptions = {},
): Result<ExtendedTrace, readonly EngineError[]> {
  const { checkpointInterval = 32, unknownCustomKinds = 'error' } = options;
  if (!Number.isInteger(checkpointInterval) || checkpointInterval < 1)
    throw new RangeError('checkpointInterval must be a positive integer');

  const plugins = resolvePluginRegistry(options.plugins);
  const hasLinks =
    vis.links !== undefined ||
    vis.steps.some((step) => step.links !== undefined);
  const startStateResult = initialState(vis, plugins, unknownCustomKinds);
  if (!startStateResult.ok) return err([startStateResult.error]);
  const startState = startStateResult.value;

  let snapshot: Snapshot;
  if (hasLinks) {
    const initialized = initLinks(vis.links, startState, plugins);
    if (!initialized.ok) return err([initialized.error]);
    snapshot = { state: startState, links: initialized.value };
  } else {
    snapshot = { state: startState };
  }

  const checkpoints: Snapshot[] = [snapshot];

  for (const [s, step] of vis.steps.entries()) {
    const result = applyStep(snapshot, step, hasLinks, plugins);
    if (!result.ok) {
      const { kind, action, error } = result.error;
      const path = ['steps', s, kind, action, ...(error.path ?? [])];
      return err([
        {
          code: error.code,
          path: formatPath(path),
          message: error.message,
          ...(error.hint === undefined ? {} : { hint: error.hint }),
        },
      ]);
    }
    snapshot = result.value;
    if ((s + 1) % checkpointInterval === 0) checkpoints.push(snapshot);
  }

  const length = vis.steps.length;
  return ok({
    visualization: vis,
    length,
    ...(plugins === undefined ? {} : { plugins }),
    ...(unknownCustomKinds === 'error' ? {} : { unknownCustomKinds }),
    frame(index) {
      if (!Number.isInteger(index) || index < 0 || index > length)
        throw new RangeError(`Frame ${index} is outside [0, ${length}]`);
      const base = Math.floor(index / checkpointInterval);
      let current = checkpoints[base]!;
      for (let s = base * checkpointInterval; s < index; s++) {
        const result = applyStep(current, vis.steps[s]!, hasLinks, plugins);
        // Every step was validated by the replay above.
        if (!result.ok) throw new Error('Unreachable: replay failed');
        current = result.value;
      }
      return {
        index,
        state: current.state,
        ...(current.links === undefined ? {} : { links: current.links }),
        step: vis.steps[index - 1],
      };
    },
  });
}

/**
 * Parses and compiles untrusted input in one call: the entry point for
 * documents written by people or LLMs.
 */
export function loadTrace(
  input: unknown,
  options?: BaseCompileOptions,
): Result<Trace, readonly Diagnostic[]>;
export function loadTrace(
  input: unknown,
  options: CompileOptions,
): Result<ExtendedTrace, readonly Diagnostic[]>;
export function loadTrace(
  input: unknown,
  options?: CompileOptions,
): Result<ExtendedTrace, readonly Diagnostic[]> {
  const plugins = resolvePluginRegistry(options?.plugins);
  const parseOpts =
    plugins === undefined && options?.unknownCustomKinds === undefined
      ? undefined
      : {
          ...(plugins === undefined ? {} : { extensions: plugins.spec }),
          ...(options?.unknownCustomKinds === undefined
            ? {}
            : { unknownCustomKinds: options.unknownCustomKinds }),
        };
  const parsed = parseVisualization(input, parseOpts);
  if (!parsed.ok) return parsed;
  const compileOpts: CompileOptions = {
    ...(options?.checkpointInterval === undefined
      ? {}
      : { checkpointInterval: options.checkpointInterval }),
    ...(plugins === undefined ? {} : { plugins }),
    ...(options?.unknownCustomKinds === undefined
      ? {}
      : { unknownCustomKinds: options.unknownCustomKinds }),
  };
  return compileTrace(parsed.value, compileOpts);
}
