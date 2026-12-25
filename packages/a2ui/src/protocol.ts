/**
 * A2UI v1.0 declarative wire protocol types, Zod action validator, and
 * custom `AlgoMotionPlayer` catalog schema (ADR 0051).
 *
 * Pure ES2022 with zero DOM, Node.js, or `Intl` dependencies.
 */
import { z } from 'zod';

import {
  err,
  formatPath,
  ok,
  type Diagnostic,
  type Result,
} from '@algomotion/spec';

/** Target A2UI protocol version emitted and validated by this adapter. */
export const A2UI_VERSION = '1.0' as const;

/** Official A2UI v1.0 Basic Catalog identifier (`catalogs/basic/v1/catalog.json`). */
export const A2UI_BASIC_CATALOG_ID =
  'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json';

/** Custom A2UI catalog identifier adding the native `AlgoMotionPlayer` widget. */
export const A2UI_ALGOMOTION_CATALOG_ID =
  'https://algomotion.turing2234.com/a2ui/catalog/v1';

/** Allowed identifier pattern for A2UI surface IDs. */
export const A2UI_SURFACE_ID_PATTERN = /^[A-Za-z0-9_.:-]{1,64}$/;

/** Supported renderer-to-agent action names dispatched by algomotion surfaces. */
export const A2UI_ACTION_NAMES = [
  'prev',
  'next',
  'first',
  'last',
  'seek',
  'select_section',
  'select_language',
  'select_theme',
] as const;

export type A2uiActionName = (typeof A2UI_ACTION_NAMES)[number];

/** Dynamic binding to a JSON Pointer (RFC 6901) path in the surface data model. */
export interface A2uiPathBinding {
  readonly '@path': string;
}

/** Either a literal value `T` or a dynamic `@path` binding into the data model. */
export type A2uiBindable<T> = T | A2uiPathBinding;

/** Validation check rule (`common_types.json#/$defs/CheckRule`) on Checkable widgets. */
export interface A2uiCheckRule {
  readonly condition: A2uiPathBinding;
  readonly message?: string;
}

/** Event action definition (`common_types.json#/$defs/Action`) on interactive widgets. */
export interface A2uiActionSpec {
  readonly event: {
    readonly name: A2uiActionName;
    readonly userMessage?: A2uiBindable<string>;
    readonly context?: Readonly<
      Record<string, A2uiBindable<string | number | boolean | null>>
    >;
  };
}

export type A2uiJustify =
  | 'start'
  | 'center'
  | 'end'
  | 'spaceBetween'
  | 'spaceAround'
  | 'spaceEvenly'
  | 'stretch';

export type A2uiAlign = 'start' | 'center' | 'end' | 'stretch';

export interface A2uiCardComponent {
  readonly id: string;
  readonly component: 'Card';
  readonly child: string;
}

export interface A2uiColumnComponent {
  readonly id: string;
  readonly component: 'Column';
  readonly children: readonly string[];
  readonly align?: A2uiAlign;
  readonly justify?: A2uiJustify;
}

export interface A2uiRowComponent {
  readonly id: string;
  readonly component: 'Row';
  readonly children: readonly string[];
  readonly align?: A2uiAlign;
  readonly justify?: A2uiJustify;
}

export interface A2uiTextComponent {
  readonly id: string;
  readonly component: 'Text';
  readonly text: A2uiBindable<string>;
  readonly variant?: 'caption' | 'body';
}

export interface A2uiImageComponent {
  readonly id: string;
  readonly component: 'Image';
  readonly url: A2uiBindable<string>;
  readonly description?: A2uiBindable<string>;
  readonly fit?: 'contain' | 'cover' | 'fill' | 'none' | 'scaleDown';
  readonly variant?:
    | 'icon'
    | 'avatar'
    | 'smallFeature'
    | 'mediumFeature'
    | 'largeFeature'
    | 'header';
}

export interface A2uiButtonComponent {
  readonly id: string;
  readonly component: 'Button';
  readonly child: string;
  readonly action: A2uiActionSpec;
  readonly variant?: 'default' | 'primary' | 'borderless';
  readonly '@checks'?: readonly A2uiCheckRule[];
}

export interface A2uiSliderComponent {
  readonly id: string;
  readonly component: 'Slider';
  readonly value: A2uiBindable<number>;
  readonly min?: number;
  readonly max: number;
  readonly steps?: number;
  readonly label?: A2uiBindable<string>;
  readonly '@checks'?: readonly A2uiCheckRule[];
}

export interface A2uiDividerComponent {
  readonly id: string;
  readonly component: 'Divider';
  readonly axis?: 'horizontal' | 'vertical';
}

/** Custom catalog component backed by `<algo-player>` on hosts that register it. */
export interface A2uiAlgoMotionPlayerComponent {
  readonly id: string;
  readonly component: 'AlgoMotionPlayer';
  readonly document: A2uiBindable<unknown>;
  readonly frame: A2uiBindable<number>;
  readonly selector: A2uiBindable<string>;
  readonly theme: A2uiBindable<string>;
  readonly layout: A2uiBindable<string>;
  readonly locale: A2uiBindable<string>;
  readonly language?: A2uiBindable<string>;
}

export type A2uiComponent =
  | A2uiCardComponent
  | A2uiColumnComponent
  | A2uiRowComponent
  | A2uiTextComponent
  | A2uiImageComponent
  | A2uiButtonComponent
  | A2uiSliderComponent
  | A2uiDividerComponent
  | A2uiAlgoMotionPlayerComponent;

export interface CreateSurfaceMessage {
  readonly version: typeof A2UI_VERSION;
  readonly createSurface: {
    readonly surfaceId: string;
    readonly catalogId: string;
  };
}

export interface UpdateComponentsMessage {
  readonly version: typeof A2UI_VERSION;
  readonly updateComponents: {
    readonly surfaceId: string;
    readonly components: readonly A2uiComponent[];
  };
}

export interface UpdateDataModelMessage {
  readonly version: typeof A2UI_VERSION;
  readonly updateDataModel: {
    readonly surfaceId: string;
    readonly path: string;
    readonly value: unknown;
  };
}

export interface DeleteSurfaceMessage {
  readonly version: typeof A2UI_VERSION;
  readonly deleteSurface: {
    readonly surfaceId: string;
  };
}

/** Agent-to-renderer A2UI v1.0 wire message. */
export type A2uiMessage =
  | CreateSurfaceMessage
  | UpdateComponentsMessage
  | UpdateDataModelMessage
  | DeleteSurfaceMessage;

/** Validated renderer-to-agent `action` payload (`renderer_to_agent.json`). */
export interface A2uiUserAction {
  readonly surfaceId: string;
  readonly name: A2uiActionName;
  readonly sourceComponentId?: string | undefined;
  readonly catalogId?: string | undefined;
  readonly timestamp?: string | undefined;
  readonly userMessage?: string | undefined;
  readonly context?:
    Readonly<Record<string, string | number | boolean | null>> | undefined;
  readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}

/** Validated renderer-to-agent A2UI v1.0 action envelope. */
export interface A2uiUserActionEnvelope {
  readonly version: typeof A2UI_VERSION;
  readonly action: A2uiUserAction;
}

const DANGEROUS_KEYS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

const ACTION_TREE_LIMITS = {
  maxDepth: 8,
  maxNodes: 256,
} as const;

interface ActionVisitState {
  nodes: number;
  readonly seen: Set<object>;
  readonly errors: Diagnostic[];
}

/**
 * Walks an untrusted A2UI action value with cycle detection, a strict node
 * budget, and a hard nesting-depth cap, rejecting prototype-polluting keys
 * anywhere in the tree before Zod parsing.
 */
function inspectActionTree(
  value: unknown,
  path: readonly PropertyKey[],
  state: ActionVisitState,
  depth = 0,
): void {
  state.nodes += 1;
  if (state.nodes > ACTION_TREE_LIMITS.maxNodes) {
    if (state.nodes === ACTION_TREE_LIMITS.maxNodes + 1) {
      state.errors.push({
        code: 'INVALID_ACTION',
        path: formatPath(path),
        message: `A2UI action payload exceeds ${ACTION_TREE_LIMITS.maxNodes} values`,
      });
    }
    return;
  }
  if (depth > ACTION_TREE_LIMITS.maxDepth) {
    state.errors.push({
      code: 'INVALID_ACTION',
      path: formatPath(path),
      message: `A2UI action payload exceeds nesting depth ${ACTION_TREE_LIMITS.maxDepth}`,
    });
    return;
  }
  if (typeof value !== 'object' || value === null) return;
  if (state.seen.has(value)) {
    state.errors.push({
      code: 'INVALID_ACTION',
      path: formatPath(path),
      message: 'Cyclic reference is not allowed in an A2UI action',
    });
    return;
  }
  state.seen.add(value);
  try {
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) {
        inspectActionTree(value[i], [...path, i], state, depth + 1);
        if (state.nodes > ACTION_TREE_LIMITS.maxNodes) return;
      }
      return;
    }
    for (const key of Object.keys(value)) {
      if (DANGEROUS_KEYS.has(key)) {
        state.errors.push({
          code: 'INVALID_ACTION',
          path: formatPath([...path, key]),
          message: `"${key}" cannot be used as a key in an A2UI action`,
        });
        continue;
      }
      inspectActionTree(
        (value as Record<string, unknown>)[key],
        [...path, key],
        state,
        depth + 1,
      );
      if (state.nodes > ACTION_TREE_LIMITS.maxNodes) return;
    }
  } finally {
    state.seen.delete(value);
  }
}

const ContextScalar = z.union([
  z.string().max(200),
  z
    .number()
    .refine(Number.isFinite, { message: 'Context numbers must be finite' }),
  z.boolean(),
  z.null(),
]);

const MetadataValue: z.ZodType<unknown> = z.lazy(() =>
  z.union([
    z.string().max(500),
    z
      .number()
      .refine(Number.isFinite, { message: 'Metadata numbers must be finite' }),
    z.boolean(),
    z.null(),
    z.array(MetadataValue).max(32),
    z
      .record(z.string().min(1).max(64), MetadataValue)
      .refine((obj) => Object.keys(obj).length <= 16, {
        message: 'Metadata objects may contain at most 16 fields',
      }),
  ]),
);

const ActionEnvelopeSchema = z.strictObject({
  version: z.literal(A2UI_VERSION),
  action: z.strictObject({
    surfaceId: z.string().regex(A2UI_SURFACE_ID_PATTERN),
    name: z.enum(A2UI_ACTION_NAMES),
    sourceComponentId: z.string().min(1).max(64).optional(),
    catalogId: z.string().min(1).max(256).optional(),
    timestamp: z.string().min(1).max(64).optional(),
    userMessage: z.string().max(500).optional(),
    context: z
      .record(z.string().min(1).max(64), ContextScalar)
      .refine((c) => Object.keys(c).length <= 16, {
        message: 'Action context may contain at most 16 fields',
      })
      .optional(),
    metadata: z
      .record(z.string().min(1).max(64), MetadataValue)
      .refine((m) => Object.keys(m).length <= 16, {
        message: 'Action metadata may contain at most 16 fields',
      })
      .optional(),
  }),
});

/**
 * Validates an untrusted renderer-to-agent A2UI v1.0 `action` message.
 * Accepts both full A2UI v1.0 renderer envelopes (`timestamp`, `userMessage`,
 * `catalogId`, `metadata`) and minimal programmatic envelopes, while rejecting
 * cyclic references, oversized trees, prototype-polluting keys, wrong versions,
 * and unknown action names.
 */
export function parseA2uiAction(
  input: unknown,
): Result<A2uiUserActionEnvelope, readonly Diagnostic[]> {
  const state: ActionVisitState = {
    nodes: 0,
    seen: new Set(),
    errors: [],
  };
  inspectActionTree(input, [], state);
  if (state.errors.length > 0) return err(state.errors);

  const parsed = ActionEnvelopeSchema.safeParse(input);
  if (!parsed.success) {
    return err(
      parsed.error.issues.map((issue) => ({
        code: 'INVALID_ACTION',
        path: formatPath(issue.path),
        message: issue.message,
      })),
    );
  }
  return ok(parsed.data);
}

/**
 * Machine-readable Draft 2020-12 catalog descriptor for A2UI hosts that
 * register `<algo-player>` under `A2UI_ALGOMOTION_CATALOG_ID`.
 */
export const ALGOMOTION_A2UI_CATALOG = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: A2UI_ALGOMOTION_CATALOG_ID,
  catalogId: A2UI_ALGOMOTION_CATALOG_ID,
  title: 'AlgoMotion A2UI Catalog',
  version: A2UI_VERSION,
  extends: A2UI_BASIC_CATALOG_ID,
  components: {
    AlgoMotionPlayer: {
      type: 'object',
      additionalProperties: false,
      required: [
        'id',
        'component',
        'document',
        'frame',
        'selector',
        'theme',
        'layout',
        'locale',
      ],
      properties: {
        id: { type: 'string', minLength: 1, maxLength: 64 },
        component: { const: 'AlgoMotionPlayer' },
        document: {
          description:
            'Canonical algomotion visualization document or @path binding.',
        },
        frame: {
          description: 'Active frame index (0..length) or @path binding.',
        },
        selector: {
          description:
            'Active ADR 0020 frame selector string or @path binding.',
        },
        theme: {
          description: 'Built-in algomotion theme name or @path binding.',
        },
        layout: {
          description:
            'Figure column layout ("wide" or "narrow") or @path binding.',
        },
        locale: {
          description: 'UI chrome locale ("en" or "zh") or @path binding.',
        },
        language: {
          description: 'Active source code listing language or @path binding.',
        },
      },
    },
  },
} as const;
