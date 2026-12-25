/**
 * Third-party structure kind extensions (ADR 0050).
 *
 * Keeps core built-in conformance strictly closed over the twelve built-in
 * kinds (`kindNames`) while letting hosts register namespaced custom kinds
 * (`<namespace>:<name>`) per call via an immutable `SpecExtensionRegistry`,
 * or opt into safe fallback parsing (`unknownCustomKinds: 'fallback'`) for
 * documents carrying unregistered custom kinds.
 */
import { z } from 'zod';

import {
  isSafeKey,
  LIMITS,
  Place,
  type AnchoredSource,
  type Section,
  type Source,
  type StepMeta,
} from './common.ts';
import {
  formatPath,
  type ProtocolError,
  type ProtocolErrorCode,
} from './errors.ts';
import {
  kindNames,
  type KindSpec,
  type KindTypes,
  type StructureKindName,
} from './kinds/index.ts';
import type { LinkAction, LinkDecl } from './links.ts';
import type { ProtocolVersion } from './version.ts';
import type { StructureDecl, TargetedAction } from './visualization.ts';

/** Namespaces reserved by algomotion; third-party kinds may not use them. */
export const RESERVED_KIND_NAMESPACES = ['algomotion', 'core'] as const;

const RESERVED_NAMESPACE_SET: ReadonlySet<string> = new Set(
  RESERVED_KIND_NAMESPACES,
);

const BUILT_IN_KIND_SET: ReadonlySet<string> = new Set(kindNames);

/** Lowercase kebab-case segment matching ADR 0020 / ADR 0050 naming rules. */
const KEBAB_SEGMENT = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

const MAX_SEGMENT_LENGTH = 32;

/** Namespaced identifier of a third-party structure kind, e.g. `acme:ring-buffer`. */
export type CustomKindName = `${string}:${string}`;

/** Whether `value` is one of the twelve built-in structure kinds. */
export function isBuiltInKindName(value: unknown): value is StructureKindName {
  return typeof value === 'string' && BUILT_IN_KIND_SET.has(value);
}

/**
 * Whether `value` is a syntactically valid, non-reserved namespaced custom
 * structure kind identifier (`<namespace>:<name>`).
 */
export function isCustomKindName(value: unknown): value is CustomKindName {
  if (typeof value !== 'string' || !isSafeKey(value)) return false;
  const colon = value.indexOf(':');
  if (colon <= 0 || colon !== value.lastIndexOf(':')) return false;
  const namespace = value.slice(0, colon);
  const name = value.slice(colon + 1);
  if (namespace.length > MAX_SEGMENT_LENGTH || name.length > MAX_SEGMENT_LENGTH)
    return false;
  if (!KEBAB_SEGMENT.test(namespace) || !KEBAB_SEGMENT.test(name)) return false;
  if (RESERVED_NAMESPACE_SET.has(namespace)) return false;
  return !BUILT_IN_KIND_SET.has(value);
}

/** Zod schema for a valid, non-reserved namespaced custom kind identifier. */
export const CustomKindNameSchema: z.ZodType<CustomKindName> = z
  .string()
  .refine((v): v is CustomKindName => isCustomKindName(v), {
    message:
      'Custom kind must be "<namespace>:<name>" in lower-case kebab-case (each part <= 32 chars) and must not use reserved namespaces ("algomotion", "core")',
  });

/** Cross-structure link endpoint locators a custom kind may accept (ADR 0049). */
export const CUSTOM_LINK_LOCATORS = ['id', 'index', 'cell', 'bucket'] as const;
export type CustomLinkLocator = (typeof CUSTOM_LINK_LOCATORS)[number];

const CUSTOM_LINK_LOCATOR_SET: ReadonlySet<string> = new Set(
  CUSTOM_LINK_LOCATORS,
);

/** Common base fields shared by all third-party structure declarations. */
export interface CustomDeclBase {
  readonly kind: CustomKindName;
  readonly label?: string | undefined;
  readonly place?: Place | undefined;
}

/** Type parameter shape for `CustomKindSpec`. */
export interface CustomKindTypes extends KindTypes {
  readonly decl: CustomDeclBase & Readonly<Record<string, unknown>>;
  readonly declInput: CustomDeclBase & Readonly<Record<string, unknown>>;
  readonly action: { readonly type: string } & Readonly<
    Record<string, unknown>
  >;
  readonly actionInput: { readonly type: string } & Readonly<
    Record<string, unknown>
  >;
}

/**
 * Protocol-layer contract for a third-party structure kind (ADR 0012, 0050).
 *
 * Uses the exact `KindSpec` interface of built-in kinds, plus a namespaced
 * kind id and optional `linkLocators` declaring cross-structure link support.
 */
export interface CustomKindSpec<
  T extends CustomKindTypes = CustomKindTypes,
> extends KindSpec<T> {
  /**
   * Cross-structure link locators accepted when targeting this structure
   * (ADR 0049). Defaults to `['id']`; pass `[]` to disallow links.
   */
  readonly linkLocators?: readonly CustomLinkLocator[] | undefined;
}

/** Type-erased spec stored inside `SpecExtensionRegistry`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- heterogeneous specs are dispatched by kind id
export type AnyCustomKindSpec = CustomKindSpec<any>;

/** Canonical declaration of a third-party structure (registered or fallback). */
export type CustomStructureDecl = CustomDeclBase &
  Readonly<Record<string, unknown>>;

/** Canonical action targeting a third-party structure (registered or fallback). */
export interface CustomTargetedAction {
  readonly target: string;
  readonly type: string;
  readonly [key: string]: unknown;
}

/** Any canonical structure declaration: built-in or third-party. */
export type AnyStructureDecl = StructureDecl | CustomStructureDecl;

/** Any canonical targeted action: built-in or third-party. */
export type AnyTargetedAction = TargetedAction | CustomTargetedAction;

/** Whether `decl` belongs to a third-party structure kind. */
export function isCustomDecl(
  decl: AnyStructureDecl,
): decl is CustomStructureDecl {
  return !isBuiltInKindName(decl.kind);
}

/** One timeline step in a visualization that may include third-party kinds. */
export interface ExtendedStep {
  readonly actions: readonly AnyTargetedAction[];
  readonly links?: readonly LinkAction[] | undefined;
  readonly meta?: StepMeta | undefined;
}

/**
 * Canonical visualization that may declare third-party structure kinds
 * alongside built-in kinds. Built-in `Visualization` is assignable to this
 * type with zero conversion.
 */
export interface ExtendedVisualization {
  readonly version: ProtocolVersion;
  readonly title?: string | undefined;
  readonly source?: Source | undefined;
  readonly sources?: readonly AnchoredSource[] | undefined;
  readonly structures: Readonly<Record<string, AnyStructureDecl>>;
  readonly links?: readonly LinkDecl[] | undefined;
  readonly steps: readonly ExtendedStep[];
  readonly sections?: readonly Section[] | undefined;
}

/**
 * Policy when a document declares a valid namespaced custom kind
 * (`<namespace>:<name>`) that is not in `extensions`:
 * - `'error'` (default): reject with `UNKNOWN_KIND`.
 * - `'fallback'`: accept bounded JSON into a fallback representation so
 *   renderers can draw a safe placeholder block.
 */
export type UnknownCustomKindPolicy = 'error' | 'fallback';

/** Immutable per-call registry of third-party structure specs. */
export interface SpecExtensionRegistry {
  readonly kinds: ReadonlyMap<CustomKindName, AnyCustomKindSpec>;
  get(kind: string): AnyCustomKindSpec | undefined;
  has(kind: string): boolean;
  names(): readonly CustomKindName[];
}

/** Options for parsing documents that may use third-party structure kinds. */
export interface ParseOptions {
  /** Registered third-party structure kind specs (ADR 0050). */
  readonly extensions?:
    SpecExtensionRegistry | readonly AnyCustomKindSpec[] | undefined;
  /** Policy for unregistered namespaced custom kinds. Default `'error'`. */
  readonly unknownCustomKinds?: UnknownCustomKindPolicy | undefined;
}

/** Safety bounds for unregistered fallback custom kind payloads (ADR 0050). */
export const FALLBACK_LIMITS = {
  maxDepth: 12,
  maxNodes: 2_000,
} as const;

/** Object own-keys rejected recursively in fallback custom kind payloads. */
const DANGEROUS_KEYS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

const hasSafeParse = (schema: unknown): boolean =>
  typeof schema === 'object' &&
  schema !== null &&
  typeof (schema as { safeParse?: unknown }).safeParse === 'function';

/** Validates one `CustomKindSpec` registration entry and throws on misconfiguration. */
function assertValidCustomSpec(spec: AnyCustomKindSpec): void {
  if (typeof spec !== 'object' || spec === null)
    throw new TypeError('CustomKindSpec must be an object');
  if (!isCustomKindName(spec.kind)) {
    throw new TypeError(
      `Invalid custom kind name ${JSON.stringify(spec.kind)}: expected "<namespace>:<name>" in lower-case kebab-case (each part <= ${MAX_SEGMENT_LENGTH} chars), excluding reserved namespaces (${RESERVED_KIND_NAMESPACES.join(', ')})`,
    );
  }
  const requiredSchemas = [
    'decl',
    'declInput',
    'action',
    'actionInput',
  ] as const;
  for (const field of requiredSchemas) {
    if (!hasSafeParse(spec[field])) {
      throw new TypeError(
        `CustomKindSpec "${spec.kind}" is missing valid Zod schema "${field}"`,
      );
    }
  }
  if (!Array.isArray(spec.actionTypes))
    throw new TypeError(
      `CustomKindSpec "${spec.kind}" must provide an actionTypes array`,
    );
  const seenActions = new Set<string>();
  for (const type of spec.actionTypes) {
    if (typeof type !== 'string' || type.length === 0) {
      throw new TypeError(
        `CustomKindSpec "${spec.kind}" has an invalid action type: ${JSON.stringify(type)}`,
      );
    }
    if (seenActions.has(type)) {
      throw new TypeError(
        `CustomKindSpec "${spec.kind}" lists duplicate action type "${type}"`,
      );
    }
    seenActions.add(type);
  }
  if (spec.linkLocators !== undefined) {
    if (!Array.isArray(spec.linkLocators)) {
      throw new TypeError(
        `CustomKindSpec "${spec.kind}" linkLocators must be an array when provided`,
      );
    }
    for (const loc of spec.linkLocators) {
      if (!CUSTOM_LINK_LOCATOR_SET.has(loc)) {
        throw new TypeError(
          `CustomKindSpec "${spec.kind}" has invalid linkLocator ${JSON.stringify(loc)}; valid locators: ${CUSTOM_LINK_LOCATORS.join(', ')}`,
        );
      }
    }
  }
  const requiredFns = [
    'normalizeDecl',
    'declIds',
    'normalizeAction',
    'introducedIds',
  ] as const;
  for (const fn of requiredFns) {
    if (typeof spec[fn] !== 'function') {
      throw new TypeError(
        `CustomKindSpec "${spec.kind}" is missing required function "${fn}"`,
      );
    }
  }
  if (
    spec.validateDecl !== undefined &&
    typeof spec.validateDecl !== 'function'
  )
    throw new TypeError(
      `CustomKindSpec "${spec.kind}" validateDecl must be a function when provided`,
    );
}

/** Runtime structural check for a `SpecExtensionRegistry` instance. */
export function isSpecExtensionRegistry(
  value: unknown,
): value is SpecExtensionRegistry {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    return false;
  const reg = value as Partial<SpecExtensionRegistry>;
  return (
    reg.kinds instanceof Map &&
    typeof reg.get === 'function' &&
    typeof reg.has === 'function' &&
    typeof reg.names === 'function'
  );
}

/**
 * Builds an immutable `SpecExtensionRegistry` from third-party kind specs.
 * Throws a `TypeError` on invalid kind names, reserved namespaces, duplicates,
 * or malformed hooks.
 */
export function createSpecRegistry(
  specs: readonly AnyCustomKindSpec[],
): SpecExtensionRegistry {
  const map = new Map<CustomKindName, AnyCustomKindSpec>();
  for (const spec of specs) {
    assertValidCustomSpec(spec);
    if (map.has(spec.kind)) {
      throw new TypeError(
        `Duplicate custom kind "${spec.kind}" in extension registry`,
      );
    }
    map.set(spec.kind, spec);
  }
  const ordered = [...map.keys()];
  return {
    kinds: map,
    get: (kind) => map.get(kind as CustomKindName),
    has: (kind) => map.has(kind as CustomKindName),
    names: () => ordered,
  };
}

/** Normalizes either an existing registry or an array of specs, rejecting invalid inputs. */
export function resolveSpecRegistry(
  input: SpecExtensionRegistry | readonly AnyCustomKindSpec[] | undefined,
): SpecExtensionRegistry | undefined {
  if (input === undefined) return undefined;
  if (Array.isArray(input)) return createSpecRegistry(input);
  if (isSpecExtensionRegistry(input)) return input;
  throw new TypeError(
    'extensions must be a SpecExtensionRegistry (from createSpecRegistry) or an array of CustomKindSpec objects',
  );
}

interface FallbackVisitState {
  nodes: number;
  readonly code: ProtocolErrorCode;
  readonly errors: ProtocolError[];
}

/** Validates plain-object keys and recursively visits child entries. */
function visitFallbackObject(
  node: object,
  path: readonly PropertyKey[],
  depth: number,
  state: FallbackVisitState,
  visit: (
    child: unknown,
    childPath: readonly PropertyKey[],
    childDepth: number,
  ) => void,
): void {
  const proto = Object.getPrototypeOf(node);
  if (proto !== Object.prototype && proto !== null) {
    state.errors.push({
      code: state.code,
      path: formatPath(path),
      message: 'Fallback custom payload must contain plain JSON objects',
    });
    return;
  }
  for (const key of Object.keys(node)) {
    if (DANGEROUS_KEYS.has(key)) {
      state.errors.push({
        code: state.code,
        path: formatPath([...path, key]),
        message: `"${key}" cannot be used as a key in a custom payload`,
        hint: 'Choose another key name.',
      });
      continue;
    }
    visit((node as Record<string, unknown>)[key], [...path, key], depth + 1);
    if (state.nodes > FALLBACK_LIMITS.maxNodes) return;
  }
}

/**
 * Validates that an unregistered custom declaration or action payload contains
 * only bounded, prototype-safe JSON data (ADR 0050).
 */
export function validateFallbackPayload(
  value: unknown,
  basePath: readonly PropertyKey[],
  code: ProtocolErrorCode,
): ProtocolError[] {
  const state: FallbackVisitState = { nodes: 0, code, errors: [] };

  const visit = (
    node: unknown,
    path: readonly PropertyKey[],
    depth: number,
  ): void => {
    state.nodes += 1;
    if (state.nodes > FALLBACK_LIMITS.maxNodes) {
      if (state.nodes === FALLBACK_LIMITS.maxNodes + 1) {
        state.errors.push({
          code,
          path: formatPath(path),
          message: `Fallback custom payload exceeds ${FALLBACK_LIMITS.maxNodes} values`,
          hint: 'Keep custom payloads compact or register the structure kind plugin.',
        });
      }
      return;
    }
    if (depth > FALLBACK_LIMITS.maxDepth) {
      state.errors.push({
        code,
        path: formatPath(path),
        message: `Fallback custom payload exceeds nesting depth ${FALLBACK_LIMITS.maxDepth}`,
        hint: 'Flatten the payload or register the structure kind plugin.',
      });
      return;
    }
    if (node === null || typeof node === 'boolean') return;
    if (typeof node === 'number') {
      if (!Number.isFinite(node)) {
        state.errors.push({
          code,
          path: formatPath(path),
          message: 'Fallback custom payload numbers must be finite',
        });
      }
      return;
    }
    if (typeof node === 'string') {
      if (node.length > LIMITS.textLength) {
        state.errors.push({
          code,
          path: formatPath(path),
          message: `Fallback custom payload string exceeds ${LIMITS.textLength} characters`,
        });
      }
      return;
    }
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) {
        visit(node[i], [...path, i], depth + 1);
        if (state.nodes > FALLBACK_LIMITS.maxNodes) return;
      }
      return;
    }
    if (typeof node === 'object') {
      visitFallbackObject(node, path, depth, state, visit);
      return;
    }
    state.errors.push({
      code,
      path: formatPath(path),
      message: `Fallback custom payload cannot contain values of type "${typeof node}"`,
      hint: 'Use only JSON primitives, arrays, and plain objects.',
    });
  };

  visit(value, basePath, 0);
  return state.errors;
}

/**
 * Produces a deep, plain-JSON clone stripped of any prototype-polluting keys.
 * Assumes `validateFallbackPayload` has already passed.
 */
export function cloneSafeJson(value: unknown): unknown {
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'number' ||
    typeof value === 'string'
  )
    return value;
  if (Array.isArray(value)) return value.map((item) => cloneSafeJson(item));
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (DANGEROUS_KEYS.has(key)) continue;
    out[key] = cloneSafeJson((value as Record<string, unknown>)[key]);
  }
  return out;
}

/** Schema for optional common metadata fields on a fallback custom declaration. */
export const FallbackDeclBase = z.looseObject({
  kind: CustomKindNameSchema,
  label: z.string().max(LIMITS.textLength).optional(),
  place: Place.optional(),
});
