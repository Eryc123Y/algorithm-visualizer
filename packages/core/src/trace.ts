/**
 * The timeline engine (ADR 0001): a trace is replayed once up front, which
 * checks every action against the state it applies to, and then serves any
 * frame by replaying from the nearest cached checkpoint.
 */
import {
  err,
  formatPath,
  ok,
  parseVisualization,
  type Diagnostic,
  type Result,
  type Step,
  type Visualization,
} from '@algomotion/spec';

import type { EngineError, ReduceError } from './errors.ts';
import {
  applyAction,
  beginStructureStep,
  initStructure,
  type KindedState,
  type VisualizationState,
} from './kinds/index.ts';
import {
  applyLinkStep,
  beginLinkStep,
  initLinks,
  type LinkLayerState,
} from './links.ts';

/** What a player shows at one point of the timeline. */
export interface Frame {
  /** 0 is the initial state; frame `n` is the state after step `n`. */
  readonly index: number;
  readonly state: VisualizationState;
  /**
   * Active cross-structure links at this frame (protocol 1.3, ADR 0049).
   * Absent when the document declares and modifies no cross-structure links.
   */
  readonly links?: LinkLayerState;
  /** The step that produced this frame, or undefined for frame 0. */
  readonly step: Step | undefined;
}

export interface Trace {
  readonly visualization: Visualization;
  /** Number of steps. Frames are numbered 0 to `length` inclusive. */
  readonly length: number;
  /** @throws RangeError if `index` is not an integer in `[0, length]`. */
  frame(index: number): Frame;
}

export interface CompileOptions {
  /** Cache the state every this many steps. Default 32. */
  readonly checkpointInterval?: number;
}

type StepFailure = {
  readonly kind: 'actions' | 'links';
  readonly action: number;
  readonly error: ReduceError;
};

interface Snapshot {
  readonly state: VisualizationState;
  readonly links?: LinkLayerState;
}

function applyStep(
  snapshot: Snapshot,
  step: Step,
  hasLinks: boolean,
): Result<Snapshot, StepFailure> {
  const next: Record<string, KindedState> = {};
  for (const [name, entry] of Object.entries(snapshot.state))
    next[name] = beginStructureStep(entry);

  for (const [index, action] of step.actions.entries()) {
    // The parser guarantees every target exists.
    const result = applyAction(next[action.target]!, action);
    if (!result.ok)
      return err({ kind: 'actions', action: index, error: result.error });
    next[action.target] = result.value;
  }

  if (!hasLinks) return ok({ state: next });

  const startLinks = beginLinkStep(
    snapshot.links ?? { links: [], highlight: [] },
  );
  const linkResult = applyLinkStep(startLinks, step.links, next);
  if (!linkResult.ok)
    return err({
      kind: 'links',
      action: linkResult.error.action,
      error: linkResult.error.error,
    });
  return ok({ state: next, links: linkResult.value });
}

function initialState(vis: Visualization): VisualizationState {
  const state: Record<string, KindedState> = {};
  for (const [name, decl] of Object.entries(vis.structures))
    state[name] = initStructure(decl);
  return state;
}

/**
 * Replays a parsed visualization and returns a trace whose frames can be
 * read in any order. Stops at the first invalid action, because later
 * errors would describe a state that should never have existed.
 */
export function compileTrace(
  vis: Visualization,
  { checkpointInterval = 32 }: CompileOptions = {},
): Result<Trace, readonly EngineError[]> {
  if (!Number.isInteger(checkpointInterval) || checkpointInterval < 1)
    throw new RangeError('checkpointInterval must be a positive integer');

  const hasLinks =
    vis.links !== undefined ||
    vis.steps.some((step) => step.links !== undefined);
  const startState = initialState(vis);
  let snapshot: Snapshot;
  if (hasLinks) {
    const initialized = initLinks(vis.links, startState);
    if (!initialized.ok) return err([initialized.error]);
    snapshot = { state: startState, links: initialized.value };
  } else {
    snapshot = { state: startState };
  }

  const checkpoints: Snapshot[] = [snapshot];

  for (const [s, step] of vis.steps.entries()) {
    const result = applyStep(snapshot, step, hasLinks);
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
    frame(index) {
      if (!Number.isInteger(index) || index < 0 || index > length)
        throw new RangeError(`Frame ${index} is outside [0, ${length}]`);
      const base = Math.floor(index / checkpointInterval);
      let current = checkpoints[base]!;
      for (let s = base * checkpointInterval; s < index; s++) {
        const result = applyStep(current, vis.steps[s]!, hasLinks);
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
  options?: CompileOptions,
): Result<Trace, readonly Diagnostic[]> {
  const parsed = parseVisualization(input);
  return parsed.ok ? compileTrace(parsed.value, options) : parsed;
}
