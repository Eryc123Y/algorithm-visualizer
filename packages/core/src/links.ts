/**
 * Cross-structure link state machine and endpoint validation (ADR 0049, protocol 1.3).
 *
 * Owns the pure runtime state (`LinkLayerState`) for directed links connecting
 * elements across two distinct declared structures. Runs after structure
 * actions within each step, validates endpoint existence against live
 * `VisualizationState`, and prunes dangling links when a structure action
 * removes a referenced element without an explicit unlink or relink.
 */
import {
  err,
  formatPath,
  LIMITS,
  ok,
  SKIP_LIST_HEAD,
  type IdEndpoint,
  type LinkAction,
  type LinkDecl,
  type LinkEndpoint,
  type Locale,
  type Result,
} from '@algomotion/spec';

import type { EngineError, ReduceError } from './errors.ts';
import {
  isCustomState,
  type CustomKindState,
  type ExtendedVisualizationState,
  type KindedState,
} from './kinds/index.ts';
import { fallbackKindRuntime } from './layout/fallback.ts';
import type { PluginRegistry } from './plugins.ts';

/** One live directed cross-structure link in a frame. */
export interface ActiveLink {
  readonly id: string;
  readonly from: LinkEndpoint;
  readonly to: LinkEndpoint;
  readonly label?: string;
}

/** Frame-level cross-structure link state (protocol 1.3, ADR 0049). */
export interface LinkLayerState {
  /** Active persistent cross-structure links, in creation order. */
  readonly links: readonly ActiveLink[];
  /** Active link ids highlighted for this step only. */
  readonly highlight: readonly string[];
}

export interface LinkStepFailure {
  readonly action: number;
  readonly error: ReduceError;
}

/** Validates a cross-structure link endpoint against a custom or fallback structure state. */
function validateCustomEndpointInState(
  endpoint: LinkEndpoint,
  entry: CustomKindState,
  path: readonly PropertyKey[],
  plugins?: PluginRegistry,
): ReduceError | undefined {
  if ('id' in endpoint && endpoint.level !== undefined) {
    return {
      code: 'INVALID_OPERATION',
      path: [...path, 'level'],
      message: `level is only valid for skipList endpoints, not ${entry.kind} "${endpoint.structure}"`,
    };
  }
  if (entry.fallback === true) {
    return fallbackKindRuntime.validateLinkEndpoint?.(
      endpoint,
      entry.state as Parameters<
        NonNullable<typeof fallbackKindRuntime.validateLinkEndpoint>
      >[1],
      path,
    );
  }
  const plugin = plugins?.get(entry.kind);
  if (plugin === undefined) {
    return {
      code: 'INVALID_OPERATION',
      path: [...path, 'structure'],
      message: `Custom structure kind "${entry.kind}" is not registered`,
      hint: `Pass a plugin for "${entry.kind}" in options.plugins.`,
    };
  }
  const locators = plugin.spec.linkLocators ?? ['id'];
  const used =
    'index' in endpoint
      ? 'index'
      : 'cell' in endpoint
        ? 'cell'
        : 'bucket' in endpoint
          ? 'bucket'
          : 'id';
  if (!locators.includes(used)) {
    return {
      code: 'INVALID_OPERATION',
      path: [...path, used],
      message: `${entry.kind} "${endpoint.structure}" cannot be addressed by ${used}`,
    };
  }
  if (plugin.runtime.validateLinkEndpoint !== undefined)
    return plugin.runtime.validateLinkEndpoint(endpoint, entry.state, path);
  return undefined;
}

/**
 * Checks whether `endpoint` resolves to an existing element, node, key, point,
 * cell, or bucket in `state`. Returns a `ReduceError` on failure, or undefined
 * when valid.
 */
export function validateEndpointInState(
  endpoint: LinkEndpoint,
  state: ExtendedVisualizationState,
  path: readonly PropertyKey[],
  plugins?: PluginRegistry,
): ReduceError | undefined {
  const entry = Object.hasOwn(state, endpoint.structure)
    ? state[endpoint.structure]
    : undefined;
  if (entry === undefined) {
    return {
      code: 'NOT_FOUND',
      path: [...path, 'structure'],
      message: `No structure named "${endpoint.structure}"`,
    };
  }

  if (isCustomState(entry))
    return validateCustomEndpointInState(endpoint, entry, path, plugins);

  if ('index' in endpoint) {
    if (
      entry.kind !== 'array' &&
      entry.kind !== 'stack' &&
      entry.kind !== 'queue' &&
      entry.kind !== 'linkedList'
    ) {
      return {
        code: 'INVALID_OPERATION',
        path: [...path, 'index'],
        message: `${entry.kind} "${endpoint.structure}" cannot be addressed by index`,
      };
    }
    const len = entry.state.data.length;
    if (endpoint.index < 0 || endpoint.index >= len) {
      return {
        code: 'OUT_OF_RANGE',
        path: [...path, 'index'],
        message: `index=${endpoint.index} is out of range for ${entry.kind} "${endpoint.structure}" of length ${len}`,
        hint:
          len === 0
            ? `"${endpoint.structure}" is currently empty.`
            : `Valid indices are 0 to ${len - 1}.`,
      };
    }
    return undefined;
  }

  if ('cell' in endpoint) {
    if (entry.kind !== 'table') {
      return {
        code: 'INVALID_OPERATION',
        path: [...path, 'cell'],
        message: `${entry.kind} "${endpoint.structure}" cannot be addressed by cell`,
      };
    }
    const [r, c] = endpoint.cell;
    const rows = entry.state.data.length;
    const cols = entry.state.data[0]?.length ?? 0;
    if (r < 0 || r >= rows || c < 0 || c >= cols) {
      return {
        code: 'OUT_OF_RANGE',
        path: [...path, 'cell'],
        message: `cell [${r}, ${c}] is out of range for table "${endpoint.structure}" (${rows}x${cols})`,
        hint:
          rows === 0 || cols === 0
            ? `Table "${endpoint.structure}" has no cells.`
            : `Valid rows are 0 to ${rows - 1} and valid columns are 0 to ${cols - 1}.`,
      };
    }
    return undefined;
  }

  if ('bucket' in endpoint) {
    if (entry.kind !== 'hashTable') {
      return {
        code: 'INVALID_OPERATION',
        path: [...path, 'bucket'],
        message: `${entry.kind} "${endpoint.structure}" cannot be addressed by bucket`,
      };
    }
    const buckets = entry.state.data.length;
    if (endpoint.bucket < 0 || endpoint.bucket >= buckets) {
      return {
        code: 'OUT_OF_RANGE',
        path: [...path, 'bucket'],
        message: `bucket=${endpoint.bucket} is out of range for hashTable "${endpoint.structure}" with ${buckets} buckets`,
        hint: `Valid buckets are 0 to ${buckets - 1}.`,
      };
    }
    return undefined;
  }

  return validateIdEndpointInState(endpoint, entry, path);
}

/** Validates an `id` (and optional `skipList` `level`) endpoint against `entry`. */
function validateIdEndpointInState(
  endpoint: IdEndpoint,
  entry: KindedState,
  path: readonly PropertyKey[],
): ReduceError | undefined {
  if (endpoint.level !== undefined && entry.kind !== 'skipList') {
    return {
      code: 'INVALID_OPERATION',
      path: [...path, 'level'],
      message: `level is only valid for skipList endpoints, not ${entry.kind} "${endpoint.structure}"`,
    };
  }

  switch (entry.kind) {
    case 'array':
    case 'stack':
    case 'queue':
    case 'linkedList':
      return entry.state.data.some((el) => el.id === endpoint.id)
        ? undefined
        : {
            code: 'NOT_FOUND',
            path: [...path, 'id'],
            message: `No element "${endpoint.id}" in ${entry.kind} "${endpoint.structure}"`,
          };
    case 'priorityQueue':
      return entry.state.data.items.some((item) => item.id === endpoint.id)
        ? undefined
        : {
            code: 'NOT_FOUND',
            path: [...path, 'id'],
            message: `No item "${endpoint.id}" in priorityQueue "${endpoint.structure}"`,
          };
    case 'tree':
    case 'graph':
      return entry.state.data.nodes.some((n) => n.id === endpoint.id)
        ? undefined
        : {
            code: 'NOT_FOUND',
            path: [...path, 'id'],
            message: `No node "${endpoint.id}" in ${entry.kind} "${endpoint.structure}"`,
          };
    case 'plane':
      return entry.state.data.points.some((p) => p.id === endpoint.id)
        ? undefined
        : {
            code: 'NOT_FOUND',
            path: [...path, 'id'],
            message: `No point "${endpoint.id}" in plane "${endpoint.structure}"`,
          };
    case 'hashTable':
      return entry.state.data.some((chain) =>
        chain.some((el) => el.id === endpoint.id),
      )
        ? undefined
        : {
            code: 'NOT_FOUND',
            path: [...path, 'id'],
            message: `No element "${endpoint.id}" in hashTable "${endpoint.structure}"`,
          };
    case 'btree':
      return entry.state.data.nodes.some(
        (n) => n.id === endpoint.id || n.keys.some((k) => k.id === endpoint.id),
      )
        ? undefined
        : {
            code: 'NOT_FOUND',
            path: [...path, 'id'],
            message: `No node or key "${endpoint.id}" in btree "${endpoint.structure}"`,
          };
    case 'skipList': {
      const level = endpoint.level ?? 0;
      if (endpoint.id === SKIP_LIST_HEAD) {
        return level >= 0 && level < entry.state.data.maxLevel
          ? undefined
          : {
              code: 'OUT_OF_RANGE',
              path: [...path, 'level'],
              message: `level=${level} is out of range for skipList "${endpoint.structure}" head (maxLevel ${entry.state.data.maxLevel})`,
              hint: `Valid levels are 0 to ${entry.state.data.maxLevel - 1}.`,
            };
      }
      const node = entry.state.data.nodes.find((n) => n.id === endpoint.id);
      if (node === undefined) {
        return {
          code: 'NOT_FOUND',
          path: [...path, 'id'],
          message: `No node "${endpoint.id}" in skipList "${endpoint.structure}"`,
        };
      }
      return level >= 0 && level < node.height
        ? undefined
        : {
            code: 'OUT_OF_RANGE',
            path: [...path, 'level'],
            message: `level=${level} is out of range for skipList node "${endpoint.id}" of height ${node.height}`,
            hint: `Valid levels are 0 to ${node.height - 1}.`,
          };
    }
    case 'table':
      return {
        code: 'INVALID_OPERATION',
        path: [...path, 'id'],
        message: `table "${endpoint.structure}" cannot be addressed by id`,
        hint: 'Use `cell: [row, column]` for table endpoints.',
      };
    default: {
      const unreachable: never = entry;
      return unreachable;
    }
  }
}

/** True when `endpoint` resolves to a live item in `state`. */
export const endpointExists = (
  endpoint: LinkEndpoint,
  state: ExtendedVisualizationState,
  plugins?: PluginRegistry,
): boolean =>
  validateEndpointInState(endpoint, state, [], plugins) === undefined;

/**
 * Builds the frame-0 link layer from top-level `vis.links`, checking that
 * every declared endpoint exists in frame 0's initial structure states.
 */
export function initLinks(
  decls: readonly LinkDecl[] | undefined,
  state: ExtendedVisualizationState,
  plugins?: PluginRegistry,
): Result<LinkLayerState, EngineError> {
  if (decls === undefined || decls.length === 0)
    return ok({ links: [], highlight: [] });
  const links: ActiveLink[] = [];
  const seen = new Set<string>();
  for (const [k, decl] of decls.entries()) {
    if (seen.has(decl.id)) {
      return err({
        code: 'DUPLICATE_ID',
        path: formatPath(['links', k, 'id']),
        message: `Link id "${decl.id}" is already used`,
      });
    }
    if (links.length >= LIMITS.links) {
      return err({
        code: 'LIMIT_EXCEEDED',
        path: formatPath(['links', k]),
        message: `At most ${LIMITS.links} cross-structure links are allowed`,
      });
    }
    if (decl.from.structure === decl.to.structure) {
      return err({
        code: 'INVALID_OPERATION',
        path: formatPath(['links', k, 'to', 'structure']),
        message: `Cross-structure link "${decl.id}" cannot connect "${decl.from.structure}" to itself`,
      });
    }
    const fromErr = validateEndpointInState(
      decl.from,
      state,
      ['links', k, 'from'],
      plugins,
    );
    if (fromErr !== undefined) {
      return err({
        code: fromErr.code,
        path: formatPath(fromErr.path ?? ['links', k, 'from']),
        message: fromErr.message,
        ...(fromErr.hint === undefined ? {} : { hint: fromErr.hint }),
      });
    }
    const toErr = validateEndpointInState(
      decl.to,
      state,
      ['links', k, 'to'],
      plugins,
    );
    if (toErr !== undefined) {
      return err({
        code: toErr.code,
        path: formatPath(toErr.path ?? ['links', k, 'to']),
        message: toErr.message,
        ...(toErr.hint === undefined ? {} : { hint: toErr.hint }),
      });
    }
    seen.add(decl.id);
    links.push({
      id: decl.id,
      from: decl.from,
      to: decl.to,
      ...(decl.label === undefined ? {} : { label: decl.label }),
    });
  }
  return ok({ links, highlight: [] });
}

/** Clears transient link highlights at the start of a step. */
export function beginLinkStep(layer: LinkLayerState): LinkLayerState {
  return layer.highlight.length === 0 ? layer : { ...layer, highlight: [] };
}

/** Applies one `link` action, returning an error or appending to `links`. */
function applyLinkCreate(
  links: ActiveLink[],
  action: Extract<LinkAction, { readonly type: 'link' }>,
  state: ExtendedVisualizationState,
  plugins?: PluginRegistry,
): ReduceError | undefined {
  if (links.some((l) => l.id === action.id)) {
    return {
      code: 'DUPLICATE_ID',
      path: ['id'],
      message: `Link "${action.id}" already exists`,
    };
  }
  if (links.length >= LIMITS.links) {
    return {
      code: 'LIMIT_EXCEEDED',
      message: `At most ${LIMITS.links} active cross-structure links are allowed`,
    };
  }
  if (action.from.structure === action.to.structure) {
    return {
      code: 'INVALID_OPERATION',
      path: ['to', 'structure'],
      message: `Cross-structure link "${action.id}" cannot connect "${action.from.structure}" to itself`,
    };
  }
  const fromErr = validateEndpointInState(
    action.from,
    state,
    ['from'],
    plugins,
  );
  if (fromErr !== undefined) return fromErr;
  const toErr = validateEndpointInState(action.to, state, ['to'], plugins);
  if (toErr !== undefined) return toErr;
  links.push({
    id: action.id,
    from: action.from,
    to: action.to,
    ...(action.label === undefined ? {} : { label: action.label }),
  });
  return undefined;
}

/** Applies one `relink` action in place while preserving link id and order. */
function applyLinkRelink(
  links: ActiveLink[],
  action: Extract<LinkAction, { readonly type: 'relink' }>,
  state: ExtendedVisualizationState,
  plugins?: PluginRegistry,
): ReduceError | undefined {
  const at = links.findIndex((l) => l.id === action.id);
  if (at < 0) {
    return {
      code: 'NOT_FOUND',
      path: ['id'],
      message: `No active link named "${action.id}"`,
    };
  }
  const current = links[at]!;
  const nextFrom = action.from ?? current.from;
  const nextTo = action.to ?? current.to;
  const nextLabel =
    action.label === undefined
      ? current.label
      : action.label === null
        ? undefined
        : action.label;
  if (nextFrom.structure === nextTo.structure) {
    return {
      code: 'INVALID_OPERATION',
      path:
        action.to !== undefined ? ['to', 'structure'] : ['from', 'structure'],
      message: `Cross-structure link "${action.id}" cannot connect "${nextFrom.structure}" to itself`,
    };
  }
  const fromErr = validateEndpointInState(
    nextFrom,
    state,
    action.from !== undefined ? ['from'] : ['id'],
    plugins,
  );
  if (fromErr !== undefined) return fromErr;
  const toErr = validateEndpointInState(
    nextTo,
    state,
    action.to !== undefined ? ['to'] : ['id'],
    plugins,
  );
  if (toErr !== undefined) return toErr;
  links[at] = {
    id: current.id,
    from: nextFrom,
    to: nextTo,
    ...(nextLabel === undefined ? {} : { label: nextLabel }),
  };
  return undefined;
}

/** Validates and deduplicates one `highlight` action against active links. */
function applyLinkHighlight(
  links: readonly ActiveLink[],
  action: Extract<LinkAction, { readonly type: 'highlight' }>,
  state: ExtendedVisualizationState,
  plugins?: PluginRegistry,
): Result<string[], ReduceError> {
  const seen = new Set<string>();
  const nextHighlight: string[] = [];
  for (const [k, id] of action.ids.entries()) {
    const found = links.find((l) => l.id === id);
    if (found === undefined) {
      return err({
        code: 'NOT_FOUND',
        path: ['ids', k],
        message: `No active link named "${id}"`,
      });
    }
    if (
      !endpointExists(found.from, state, plugins) ||
      !endpointExists(found.to, state, plugins)
    ) {
      return err({
        code: 'NOT_FOUND',
        path: ['ids', k],
        message: `Link "${id}" points to an element that was removed in this step`,
        hint: 'Unlink or relink it instead of highlighting it.',
      });
    }
    if (!seen.has(id)) {
      seen.add(id);
      nextHighlight.push(id);
    }
  }
  return ok(nextHighlight);
}

/**
 * Applies one step's `links` actions against the post-action `state`, then
 * prunes any link whose endpoint ceased to exist during the step's structure
 * actions. Pure: never mutates `layer`.
 */
export function applyLinkStep(
  layer: LinkLayerState,
  actions: readonly LinkAction[] | undefined,
  state: ExtendedVisualizationState,
  plugins?: PluginRegistry,
): Result<LinkLayerState, LinkStepFailure> {
  let links: ActiveLink[] = [...layer.links];
  let highlight: string[] = [...layer.highlight];

  for (const [index, action] of (actions ?? []).entries()) {
    switch (action.type) {
      case 'link': {
        const error = applyLinkCreate(links, action, state, plugins);
        if (error !== undefined) return err({ action: index, error });
        break;
      }
      case 'unlink': {
        const at = links.findIndex((l) => l.id === action.id);
        if (at < 0) {
          return err({
            action: index,
            error: {
              code: 'NOT_FOUND',
              path: ['id'],
              message: `No active link named "${action.id}"`,
            },
          });
        }
        links.splice(at, 1);
        highlight = highlight.filter((id) => id !== action.id);
        break;
      }
      case 'relink': {
        const error = applyLinkRelink(links, action, state, plugins);
        if (error !== undefined) return err({ action: index, error });
        break;
      }
      case 'highlight': {
        const result = applyLinkHighlight(links, action, state, plugins);
        if (!result.ok) return err({ action: index, error: result.error });
        highlight = result.value;
        break;
      }
      default: {
        const unreachable: never = action;
        return unreachable;
      }
    }
  }

  // Prune any link whose endpoint no longer resolves after this step's
  // structure actions (e.g., node removed without an explicit unlink).
  links = links.filter(
    (l) =>
      endpointExists(l.from, state, plugins) &&
      endpointExists(l.to, state, plugins),
  );
  const alive = new Set(links.map((l) => l.id));
  highlight = highlight.filter((id) => alive.has(id));

  return ok({ links, highlight });
}

/** Human-readable localized description of one cross-structure link endpoint. */
export function describeEndpoint(
  endpoint: LinkEndpoint,
  locale: Locale = 'en',
): string {
  if ('index' in endpoint)
    return locale === 'zh'
      ? `${endpoint.structure}[${endpoint.index}]`
      : `${endpoint.structure}[${endpoint.index}]`;
  if ('cell' in endpoint)
    return locale === 'zh'
      ? `${endpoint.structure} 单元格 (${endpoint.cell[0]}, ${endpoint.cell[1]})`
      : `${endpoint.structure} cell (${endpoint.cell[0]}, ${endpoint.cell[1]})`;
  if ('bucket' in endpoint)
    return locale === 'zh'
      ? `${endpoint.structure} 桶 ${endpoint.bucket}`
      : `${endpoint.structure} bucket ${endpoint.bucket}`;
  if (endpoint.level !== undefined)
    return locale === 'zh'
      ? `${endpoint.structure} 节点 ${endpoint.id} 第 ${endpoint.level} 层`
      : `${endpoint.structure} ${endpoint.id} level ${endpoint.level}`;
  return `${endpoint.structure}.${endpoint.id}`;
}

/** Accessible localized sentence describing a cross-structure link. */
export function describeLink(link: ActiveLink, locale: Locale = 'en'): string {
  const from = describeEndpoint(link.from, locale);
  const to = describeEndpoint(link.to, locale);
  if (locale === 'zh') {
    return link.label !== undefined && link.label !== ''
      ? `跨结构链接 ${link.label}：从 ${from} 指向 ${to}`
      : `跨结构链接：从 ${from} 指向 ${to}`;
  }
  return link.label !== undefined && link.label !== ''
    ? `Cross-structure link ${link.label} from ${from} to ${to}`
    : `Cross-structure link from ${from} to ${to}`;
}
