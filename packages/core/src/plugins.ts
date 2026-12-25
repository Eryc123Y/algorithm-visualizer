/**
 * Engine-side plugin contract, registry, and layout sandbox for third-party
 * structure kinds (ADR 0012, 0050).
 *
 * Keeps core built-in runtimes closed and zero-cost while letting host code
 * pass an explicit, immutable `PluginRegistry` into `loadTrace`,
 * `compileTrace`, `layoutState`, `prepareScenes`, `prepareFigures`,
 * `prepareTikzFigures`, and `<algo-player>`.
 */
import {
  createSpecRegistry,
  isSpecExtensionRegistry,
  type CustomDeclBase,
  type CustomKindName,
  type CustomKindSpec,
  type CustomKindTypes,
  type CustomStructureDecl,
  type LinkEndpoint,
  type SpecExtensionRegistry,
} from '@algomotion/spec';

import type { ReduceError } from './errors.ts';
import type { Block, KindRuntime } from './kind.ts';
import type { SceneItem } from './layout/scene.ts';

/** Upper bound on SceneItems one third-party structure block may emit. */
export const MAX_CUSTOM_SCENE_ITEMS = 8_000;

/** Upper bound on absolute coordinate or size emitted by a custom layout. */
export const MAX_SCENE_COORD = 1_000_000;

/**
 * Engine-layer contract for a third-party structure kind (ADR 0012, 0050).
 *
 * Extends `KindRuntime` with optional cross-structure link hooks (ADR 0049)
 * so custom structures interoperate cleanly with protocol 1.3 links.
 */
export interface CustomKindRuntime<
  Decl extends CustomDeclBase = CustomStructureDecl,
  State = unknown,
  Action extends { readonly type: string } = { readonly type: string },
  Metrics = unknown,
> extends KindRuntime<Decl, State, Action, Metrics> {
  /**
   * Optional runtime check that `endpoint` resolves to a live item in `state`.
   * Return a `ReduceError` when invalid, or `undefined` when valid.
   */
  readonly validateLinkEndpoint?:
    | ((
        endpoint: LinkEndpoint,
        state: State,
        path: readonly PropertyKey[],
      ) => ReduceError | undefined)
    | undefined;
  /**
   * Optional anchor item lookup for routing cross-structure links to/from
   * `endpoint`. When omitted, core checks `${name}/element/${endpoint.id}`
   * and otherwise anchors to the block's first box or node.
   */
  readonly resolveLinkAnchor?:
    | ((
        endpoint: LinkEndpoint,
        state: State,
        items: readonly SceneItem[],
        name: string,
      ) => SceneItem | undefined)
    | undefined;
}

/**
 * Complete third-party structure kind plugin pairing its protocol spec with
 * its pure, DOM-free engine runtime (ADR 0050).
 */
export interface StructureKindPlugin<
  T extends CustomKindTypes = CustomKindTypes,
  State = unknown,
  Metrics = unknown,
> {
  readonly kind: T['decl']['kind'];
  readonly spec: CustomKindSpec<T>;
  readonly runtime: CustomKindRuntime<T['decl'], State, T['action'], Metrics>;
}

/**
 * Identity helper preserving exact declaration, action, state, and metrics
 * types while inferring them directly from the spec's Zod schemas and runtime
 * hooks without explicit type arguments.
 */
export function defineStructureKindPlugin<
  Decl extends CustomDeclBase & Readonly<Record<string, unknown>>,
  DeclInput extends CustomDeclBase & Readonly<Record<string, unknown>>,
  Action extends { readonly type: string } & Readonly<Record<string, unknown>>,
  ActionInput extends { readonly type: string } & Readonly<
    Record<string, unknown>
  >,
  State,
  Metrics,
>(
  plugin: StructureKindPlugin<
    {
      readonly decl: Decl;
      readonly declInput: DeclInput;
      readonly action: Action;
      readonly actionInput: ActionInput;
    },
    State,
    Metrics
  >,
): StructureKindPlugin<
  {
    readonly decl: Decl;
    readonly declInput: DeclInput;
    readonly action: Action;
    readonly actionInput: ActionInput;
  },
  State,
  Metrics
> {
  return plugin;
}

/** Type-erased plugin entry stored inside `PluginRegistry`. */
export type AnyStructureKindPlugin = StructureKindPlugin<
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- heterogeneous registry entries are dispatched by kind id
  any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- heterogeneous state per plugin
  any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- heterogeneous metrics per plugin
  any
>;

/** Immutable per-call registry of third-party structure kind plugins. */
export interface PluginRegistry {
  readonly spec: SpecExtensionRegistry;
  readonly plugins: ReadonlyMap<CustomKindName, AnyStructureKindPlugin>;
  get(kind: string): AnyStructureKindPlugin | undefined;
  has(kind: string): boolean;
  names(): readonly CustomKindName[];
}

/** Validates one plugin's runtime hooks and kind alignment. */
function assertValidPlugin(plugin: AnyStructureKindPlugin): void {
  if (typeof plugin !== 'object' || plugin === null)
    throw new TypeError('StructureKindPlugin must be an object');
  if (typeof plugin.spec !== 'object' || plugin.spec === null)
    throw new TypeError(
      `StructureKindPlugin ${JSON.stringify(plugin.kind)} is missing spec`,
    );
  if (plugin.kind !== plugin.spec.kind) {
    throw new TypeError(
      `StructureKindPlugin kind ${JSON.stringify(plugin.kind)} does not match spec.kind ${JSON.stringify(plugin.spec.kind)}`,
    );
  }
  if (typeof plugin.runtime !== 'object' || plugin.runtime === null)
    throw new TypeError(
      `StructureKindPlugin "${plugin.kind}" is missing runtime`,
    );
  const required = [
    'init',
    'beginStep',
    'reduce',
    'measure',
    'mergeMetrics',
    'layout',
  ] as const;
  for (const fn of required) {
    if (typeof plugin.runtime[fn] !== 'function') {
      throw new TypeError(
        `StructureKindPlugin "${plugin.kind}" runtime is missing required function "${fn}"`,
      );
    }
  }
  if (
    plugin.runtime.validateLinkEndpoint !== undefined &&
    typeof plugin.runtime.validateLinkEndpoint !== 'function'
  ) {
    throw new TypeError(
      `StructureKindPlugin "${plugin.kind}" runtime.validateLinkEndpoint must be a function when provided`,
    );
  }
  if (
    plugin.runtime.resolveLinkAnchor !== undefined &&
    typeof plugin.runtime.resolveLinkAnchor !== 'function'
  ) {
    throw new TypeError(
      `StructureKindPlugin "${plugin.kind}" runtime.resolveLinkAnchor must be a function when provided`,
    );
  }
}

/**
 * Builds an immutable `PluginRegistry` from third-party plugins, validating
 * both protocol specs and engine runtime hooks up front.
 */
export function createPluginRegistry(
  plugins: readonly AnyStructureKindPlugin[],
): PluginRegistry {
  for (const plugin of plugins) assertValidPlugin(plugin);
  const spec = createSpecRegistry(plugins.map((p) => p.spec));
  const map = new Map<CustomKindName, AnyStructureKindPlugin>();
  for (const plugin of plugins) map.set(plugin.kind as CustomKindName, plugin);
  const ordered = spec.names();
  return {
    spec,
    plugins: map,
    get: (kind) => map.get(kind as CustomKindName),
    has: (kind) => map.has(kind as CustomKindName),
    names: () => ordered,
  };
}

/** Runtime structural check for a `PluginRegistry` instance. */
export function isPluginRegistry(value: unknown): value is PluginRegistry {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    return false;
  const reg = value as Partial<PluginRegistry>;
  return (
    isSpecExtensionRegistry(reg.spec) &&
    reg.plugins instanceof Map &&
    typeof reg.get === 'function' &&
    typeof reg.has === 'function' &&
    typeof reg.names === 'function'
  );
}

/** Normalizes either an existing registry or an array of plugins, rejecting invalid inputs. */
export function resolvePluginRegistry(
  input: PluginRegistry | readonly AnyStructureKindPlugin[] | undefined,
): PluginRegistry | undefined {
  if (input === undefined) return undefined;
  if (Array.isArray(input)) return createPluginRegistry(input);
  if (isPluginRegistry(input)) return input;
  throw new TypeError(
    'plugins must be a PluginRegistry (from createPluginRegistry) or an array of StructureKindPlugin objects',
  );
}

/** Safety boundary violation codes raised by `sandboxBlock` (ADR 0050). */
export type PluginSafetyErrorCode =
  | 'INVALID_BLOCK_SIZE'
  | 'TOO_MANY_ITEMS'
  | 'KEY_PREFIX_VIOLATION'
  | 'DUPLICATE_KEY'
  | 'INVALID_GEOMETRY';

/** Thrown when a third-party plugin's layout violates scene safety invariants. */
export class PluginSafetyError extends Error {
  readonly code: PluginSafetyErrorCode;
  readonly pluginKind: string;
  readonly structureName: string;

  constructor(
    code: PluginSafetyErrorCode,
    pluginKind: string,
    structureName: string,
    message: string,
  ) {
    super(
      `[${code}] Custom kind "${pluginKind}" for structure "${structureName}": ${message}`,
    );
    this.name = 'PluginSafetyError';
    this.code = code;
    this.pluginKind = pluginKind;
    this.structureName = structureName;
  }
}

const isBoundedCoord = (n: unknown): n is number =>
  typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= MAX_SCENE_COORD;

const isBoundedSize = (n: unknown): n is number =>
  typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= MAX_SCENE_COORD;

/** Validates finite, bounded geometry fields of one `SceneItem`. */
function assertValidItemGeometry(
  item: SceneItem,
  pluginKind: string,
  name: string,
): void {
  const fail = (detail: string): never => {
    throw new PluginSafetyError(
      'INVALID_GEOMETRY',
      pluginKind,
      name,
      `item "${item.key}" has ${detail}`,
    );
  };
  switch (item.type) {
    case 'box':
    case 'badge':
      if (
        !isBoundedCoord(item.x) ||
        !isBoundedCoord(item.y) ||
        !isBoundedSize(item.width) ||
        !isBoundedSize(item.height) ||
        !isBoundedSize(item.fontSize)
      )
        fail('non-finite or out-of-bounds box/badge geometry');
      return;
    case 'node':
      if (
        !isBoundedCoord(item.x) ||
        !isBoundedCoord(item.y) ||
        !isBoundedSize(item.radius) ||
        !isBoundedSize(item.fontSize) ||
        (item.width !== undefined && !isBoundedSize(item.width)) ||
        (item.labelAngle !== undefined && !isBoundedCoord(item.labelAngle))
      )
        fail('non-finite or out-of-bounds node geometry');
      return;
    case 'edge':
      if (
        !isBoundedCoord(item.x1) ||
        !isBoundedCoord(item.y1) ||
        !isBoundedCoord(item.x2) ||
        !isBoundedCoord(item.y2) ||
        !isBoundedSize(item.fontSize) ||
        (item.loopAngle !== undefined && !isBoundedCoord(item.loopAngle)) ||
        (item.labelAt !== undefined &&
          (!Number.isFinite(item.labelAt) ||
            item.labelAt < 0 ||
            item.labelAt > 1))
      )
        fail('non-finite or out-of-bounds edge geometry');
      if (item.via !== undefined) {
        if (!Array.isArray(item.via)) fail('non-array edge via field');
        if (item.via.length > MAX_CUSTOM_SCENE_ITEMS)
          fail('too many edge bend points');
        for (const pt of item.via) {
          if (
            typeof pt !== 'object' ||
            pt === null ||
            !isBoundedCoord(pt.x) ||
            !isBoundedCoord(pt.y)
          )
            fail('non-finite or out-of-bounds edge bend point');
        }
      }
      return;
    case 'text':
      if (
        !isBoundedCoord(item.x) ||
        !isBoundedCoord(item.y) ||
        !isBoundedSize(item.fontSize)
      )
        fail('non-finite or out-of-bounds text geometry');
      return;
    case 'arrow':
      if (
        !isBoundedCoord(item.x1) ||
        !isBoundedCoord(item.y1) ||
        !isBoundedCoord(item.x2) ||
        !isBoundedCoord(item.y2)
      )
        fail('non-finite or out-of-bounds arrow geometry');
      return;
    default:
      fail(
        `unknown SceneItem type ${JSON.stringify((item as { type?: unknown }).type)}`,
      );
  }
}

/**
 * Verifies safety invariants on a `Block` emitted by a third-party kind's
 * `layout(...)` (ADR 0050): bounded dimensions, bounded item count, strict
 * `${name}/` key prefix isolation, key uniqueness, and finite geometry.
 */
export function sandboxBlock(
  name: string,
  block: Block,
  pluginKind: string,
): Block {
  if (
    typeof block !== 'object' ||
    block === null ||
    !isBoundedSize(block.width) ||
    !isBoundedSize(block.height) ||
    (block.reserved !== undefined && !isBoundedSize(block.reserved))
  ) {
    throw new PluginSafetyError(
      'INVALID_BLOCK_SIZE',
      pluginKind,
      name,
      'block width, height, and optional reserved must be finite non-negative numbers within bounds',
    );
  }
  if (!Array.isArray(block.items)) {
    throw new PluginSafetyError(
      'INVALID_GEOMETRY',
      pluginKind,
      name,
      'block.items must be an array',
    );
  }
  if (block.items.length > MAX_CUSTOM_SCENE_ITEMS) {
    throw new PluginSafetyError(
      'TOO_MANY_ITEMS',
      pluginKind,
      name,
      `emitted ${block.items.length} items, exceeding limit ${MAX_CUSTOM_SCENE_ITEMS}`,
    );
  }
  const prefix = `${name}/`;
  const seenKeys = new Set<string>();
  for (const item of block.items) {
    if (
      typeof item !== 'object' ||
      item === null ||
      typeof item.key !== 'string' ||
      !item.key.startsWith(prefix) ||
      item.key.length <= prefix.length
    ) {
      throw new PluginSafetyError(
        'KEY_PREFIX_VIOLATION',
        pluginKind,
        name,
        `item key ${JSON.stringify((item as { key?: unknown } | null)?.key)} must start with "${prefix}"`,
      );
    }
    if (seenKeys.has(item.key)) {
      throw new PluginSafetyError(
        'DUPLICATE_KEY',
        pluginKind,
        name,
        `duplicate scene item key "${item.key}"`,
      );
    }
    seenKeys.add(item.key);
    assertValidItemGeometry(item, pluginKind, name);
  }
  return block;
}
