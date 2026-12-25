/**
 * Built-in kinds and dispatch on a structure's kind through the registry.
 */
import {
  err,
  isBuiltInKindName,
  isCustomDecl,
  isCustomKindName,
  ok,
  type AnyStructureDecl,
  type AnyTargetedAction,
  type CustomKindName,
  type Result,
  type StructureDecl,
  type StructureKindName,
  type TargetedAction,
  type UnknownCustomKindPolicy,
} from '@algomotion/spec';

import type { ReduceError } from '../errors.ts';
import { fallbackKindRuntime } from '../layout/fallback.ts';
import type { PluginRegistry } from '../plugins.ts';
import { runtimes, type CoreTypeMap } from '../registry.ts';

export * from './array.ts';
export * from './btree.ts';
export * from './plane.ts';
export * from './graph.ts';
export * from './hash-table.ts';
export * from './table.ts';
export * from './linked-list.ts';
export * from './priority-queue.ts';
export * from './queue.ts';
export * from './skip-list.ts';
export * from './stack.ts';
export * from './tree.ts';

/** A structure's state tagged with its kind, so renderers can switch on it. */
export type KindedState<K extends StructureKindName = StructureKindName> = {
  [P in K]: { readonly kind: P; readonly state: CoreTypeMap[P]['state'] };
}[K];

/** State of a third-party structure kind (registered plugin or fallback). */
export interface CustomKindState {
  readonly kind: CustomKindName;
  readonly state: unknown;
  readonly fallback?: true;
}

/** Any structure state: built-in or third-party. */
export type AnyKindedState = KindedState | CustomKindState;

/** Whether `entry` holds a third-party structure kind state. */
export function isCustomState(entry: AnyKindedState): entry is CustomKindState {
  return !isBuiltInKindName(entry.kind);
}

/** The state of every built-in structure in a visualization, keyed by name. */
export type VisualizationState = Readonly<Record<string, KindedState>>;

/** The state of every structure in an extended visualization, keyed by name. */
export type ExtendedVisualizationState = Readonly<
  Record<string, AnyKindedState>
>;

// Dispatch helpers are generic in the kind K, so `runtimes[kind]` is the
// runtime for K and accepts K's declaration, state and action (TypeScript's
// "correlated union" pattern). Callers pass a value whose kind they read from
// the same object, so K and the value always agree.

function initOf<K extends StructureKindName>(
  kind: K,
  decl: CoreTypeMap[K]['decl'],
) {
  return runtimes[kind].init(decl);
}

function beginOf<K extends StructureKindName>(
  kind: K,
  state: CoreTypeMap[K]['state'],
) {
  return runtimes[kind].beginStep(state);
}

function reduceOf<K extends StructureKindName>(
  kind: K,
  state: CoreTypeMap[K]['state'],
  action: CoreTypeMap[K]['action'],
) {
  return runtimes[kind].reduce(state, action);
}

export function initStructure(decl: StructureDecl): KindedState;
export function initStructure(
  decl: AnyStructureDecl,
  plugins?: PluginRegistry,
  unknownCustomKinds?: UnknownCustomKindPolicy,
): AnyKindedState;
export function initStructure(
  decl: AnyStructureDecl,
  plugins?: PluginRegistry,
  unknownCustomKinds: UnknownCustomKindPolicy = 'error',
): AnyKindedState {
  if (!isCustomDecl(decl))
    return {
      kind: decl.kind,
      state: initOf(decl.kind, decl),
    } as KindedState;
  const plugin = plugins?.get(decl.kind);
  if (plugin !== undefined)
    return {
      kind: decl.kind,
      state: plugin.runtime.init(decl),
    };
  if (unknownCustomKinds === 'fallback' && isCustomKindName(decl.kind))
    return {
      kind: decl.kind,
      state: fallbackKindRuntime.init(decl),
      fallback: true,
    };
  throw new Error(
    `Custom structure kind "${decl.kind}" is not registered in plugins`,
  );
}

export function beginStructureStep(entry: KindedState): KindedState;
export function beginStructureStep(
  entry: AnyKindedState,
  plugins?: PluginRegistry,
): AnyKindedState;
export function beginStructureStep(
  entry: AnyKindedState,
  plugins?: PluginRegistry,
): AnyKindedState {
  if (!isCustomState(entry)) {
    const state = beginOf(entry.kind, entry.state);
    return state === entry.state
      ? entry
      : ({ kind: entry.kind, state } as KindedState);
  }
  if (entry.fallback === true) {
    const state = fallbackKindRuntime.beginStep(
      entry.state as Parameters<typeof fallbackKindRuntime.beginStep>[0],
    );
    return state === entry.state ? entry : { ...entry, state };
  }
  const plugin = plugins?.get(entry.kind);
  if (plugin === undefined) return entry;
  const state = plugin.runtime.beginStep(entry.state);
  return state === entry.state ? entry : { ...entry, state };
}

/**
 * Applies an action to the structure it targets. The parser guarantees that
 * the action belongs to the target's kind, which the cast restates.
 */
export function applyAction(
  entry: KindedState,
  action: TargetedAction,
): Result<KindedState, ReduceError>;
export function applyAction(
  entry: AnyKindedState,
  action: AnyTargetedAction,
  plugins?: PluginRegistry,
): Result<AnyKindedState, ReduceError>;
export function applyAction(
  entry: AnyKindedState,
  action: AnyTargetedAction,
  plugins?: PluginRegistry,
): Result<AnyKindedState, ReduceError> {
  if (!isCustomState(entry)) {
    const result = reduceOf(
      entry.kind,
      entry.state,
      action as CoreTypeMap[typeof entry.kind]['action'],
    );
    return result.ok
      ? ok({ kind: entry.kind, state: result.value } as KindedState)
      : result;
  }
  if (entry.fallback === true) {
    const result = fallbackKindRuntime.reduce(
      entry.state as Parameters<typeof fallbackKindRuntime.reduce>[0],
      action,
    );
    return result.ok ? ok({ ...entry, state: result.value }) : result;
  }
  const plugin = plugins?.get(entry.kind);
  if (plugin === undefined) {
    return err({
      code: 'INVALID_OPERATION',
      message: `Custom structure kind "${entry.kind}" is not registered`,
      hint: `Pass a plugin for "${entry.kind}" in options.plugins.`,
    });
  }
  const result = plugin.runtime.reduce(entry.state, action);
  return result.ok ? ok({ ...entry, state: result.value }) : result;
}
