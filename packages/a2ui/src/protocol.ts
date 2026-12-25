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

/** Official A2UI v1.0 Basic Catalog identifier (universal host support). */
export const A2UI_BASIC_CATALOG_ID = 'https://a2ui.org/catalogs/basic/v1';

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

/** Action definition attached to interactive Basic Catalog widgets (`Button`, `Slider`). */
export interface A2uiActionSpec {
  readonly name: A2uiActionName;
  readonly context?: Readonly<
    Record<string, A2uiBindable<string | number | boolean | null>>
  >;
}

export interface A2uiCardComponent {
  readonly id: string;
  readonly component: 'Card';
  readonly child: string;
}

export interface A2uiColumnComponent {
  readonly id: string;
  readonly component: 'Column';
  readonly children: readonly string[];
  readonly align?: 'start' | 'center' | 'end' | 'stretch';
  readonly justify?: 'start' | 'center' | 'end' | 'spaceBetween';
}

export interface A2uiRowComponent {
  readonly id: string;
  readonly component: 'Row';
  readonly children: readonly string[];
  readonly align?: 'start' | 'center' | 'end' | 'stretch';
  readonly justify?: 'start' | 'center' | 'end' | 'spaceBetween';
}

export interface A2uiTextComponent {
  readonly id: string;
  readonly component: 'Text';
  readonly text: A2uiBindable<string>;
  readonly variant?:
    'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'body' | 'caption' | 'code';
}

export interface A2uiImageComponent {
  readonly id: string;
  readonly component: 'Image';
  readonly url: A2uiBindable<string>;
  readonly alt?: A2uiBindable<string>;
  readonly fit?: 'contain' | 'cover' | 'fill' | 'none' | 'scale-down';
}

export interface A2uiButtonComponent {
  readonly id: string;
  readonly component: 'Button';
  readonly child: string;
  readonly action: A2uiActionSpec;
  readonly variant?: 'primary' | 'secondary' | 'subtle';
  readonly disabled?: A2uiBindable<boolean>;
}

export interface A2uiSliderComponent {
  readonly id: string;
  readonly component: 'Slider';
  readonly value: A2uiBindable<number>;
  readonly min: number;
  readonly max: number;
  readonly step?: number;
  readonly label?: A2uiBindable<string>;
  readonly action: A2uiActionSpec;
}

export interface A2uiDividerComponent {
  readonly id: string;
  readonly component: 'Divider';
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

/** Validated renderer-to-agent `action` payload. */
export interface A2uiUserAction {
  readonly surfaceId: string;
  readonly name: A2uiActionName;
  readonly sourceComponentId?: string | undefined;
  readonly context?:
    Readonly<Record<string, string | number | boolean | null>> | undefined;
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

/** Checks recursively for prototype-polluting own-keys before Zod parsing. */
function findDangerousKeys(
  value: unknown,
  path: readonly PropertyKey[],
  out: Diagnostic[],
  depth = 0,
): void {
  if (depth > 8 || typeof value !== 'object' || value === null) return;
  if (Array.isArray(value)) {
    value.forEach((item, i) =>
      findDangerousKeys(item, [...path, i], out, depth + 1),
    );
    return;
  }
  for (const key of Object.keys(value)) {
    if (DANGEROUS_KEYS.has(key)) {
      out.push({
        code: 'INVALID_ACTION',
        path: formatPath([...path, key]),
        message: `"${key}" cannot be used as a key in an A2UI action`,
      });
      continue;
    }
    findDangerousKeys(
      (value as Record<string, unknown>)[key],
      [...path, key],
      out,
      depth + 1,
    );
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

const ActionEnvelopeSchema = z.strictObject({
  version: z.literal(A2UI_VERSION),
  action: z.strictObject({
    surfaceId: z.string().regex(A2UI_SURFACE_ID_PATTERN),
    name: z.enum(A2UI_ACTION_NAMES),
    sourceComponentId: z.string().min(1).max(64).optional(),
    context: z
      .record(z.string().min(1).max(64), ContextScalar)
      .refine((c) => Object.keys(c).length <= 16, {
        message: 'Action context may contain at most 16 fields',
      })
      .optional(),
  }),
});

/**
 * Validates an untrusted renderer-to-agent A2UI v1.0 `action` message.
 * Rejects prototype-polluting keys, wrong versions, and unknown action names.
 */
export function parseA2uiAction(
  input: unknown,
): Result<A2uiUserActionEnvelope, readonly Diagnostic[]> {
  const dangerous: Diagnostic[] = [];
  findDangerousKeys(input, [], dangerous);
  if (dangerous.length > 0) return err(dangerous);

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
