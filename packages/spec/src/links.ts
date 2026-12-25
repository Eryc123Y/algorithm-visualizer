/**
 * Cross-structure links (ADR 0049, protocol 1.3).
 *
 * Models directed references connecting an addressable item in one declared
 * structure to an addressable item in another declared structure (for example,
 * a table cell or array slot pointing to a linked-list or tree node).
 *
 * Owns endpoint/declaration/action Zod schemas, static endpoint-to-kind
 * validation, and the protocol 1.3 feature predicate `usesCrossStructureLinks`.
 */
import { z } from 'zod';

import { ElementId, Index, LIMITS, StructureName } from './common.ts';
import {
  formatPath,
  type ProtocolError,
  type ProtocolErrorCode,
} from './errors.ts';
import {
  isBuiltInKindName,
  type CustomLinkLocator,
  type SpecExtensionRegistry,
} from './extensions.ts';
import type { StructureKindName } from './kinds/index.ts';
import { MAX_SKIP_LIST_LEVEL } from './kinds/skip-list.ts';
import { Cell } from './kinds/table.ts';

const SkipLevel = z
  .int()
  .min(0)
  .max(MAX_SKIP_LIST_LEVEL - 1)
  .describe('Skip list tower level, from 0 at the bottom.');

/** Reference to an element, node, key, or point by its stable id. */
export const IdEndpoint = z
  .strictObject({
    structure: StructureName,
    id: ElementId.describe(
      'Element, node, key, or point id (or "head" in a skipList).',
    ),
    level: SkipLevel.optional().describe(
      'Level of a skipList tower (0 at bottom); valid only for skipList.',
    ),
  })
  .describe('Reference by stable element, node, key, or point id.');
export type IdEndpoint = z.infer<typeof IdEndpoint>;

/** Reference to a zero-based slot in an indexed linear structure. */
export const IndexEndpoint = z
  .strictObject({
    structure: StructureName,
    index: Index.describe(
      'Zero-based slot position in an array, stack, queue, or linkedList.',
    ),
  })
  .describe('Reference by zero-based index in a linear structure.');
export type IndexEndpoint = z.infer<typeof IndexEndpoint>;

/** Reference to a [row, column] cell in a table. */
export const CellEndpoint = z
  .strictObject({
    structure: StructureName,
    cell: Cell.describe('Zero-based [row, column] cell of a table.'),
  })
  .describe('Reference to a cell of a table.');
export type CellEndpoint = z.infer<typeof CellEndpoint>;

/** Reference to a zero-based bucket header in a hash table. */
export const BucketEndpoint = z
  .strictObject({
    structure: StructureName,
    bucket: Index.describe('Zero-based bucket index of a hashTable.'),
  })
  .describe('Reference to a bucket header of a hashTable.');
export type BucketEndpoint = z.infer<typeof BucketEndpoint>;

/**
 * One end of a cross-structure link: a declared structure plus a locator
 * matching its kind (`id`, `index`, `cell`, or `bucket`).
 */
export const LinkEndpoint = z
  .union([IdEndpoint, IndexEndpoint, CellEndpoint, BucketEndpoint])
  .describe(
    'One end of a cross-structure link: a declared structure plus an id, index, cell, or bucket locator.',
  );
export type LinkEndpoint = z.infer<typeof LinkEndpoint>;

const LinkLabel = z
  .string()
  .max(LIMITS.textLength)
  .describe('Short caption drawn beside the cross-structure link.');

/** Initial cross-structure link in canonical form (`id` required). */
export const LinkDecl = z
  .strictObject({
    id: ElementId.describe(
      'Identifier of the link, unique across the whole trace.',
    ),
    from: LinkEndpoint,
    to: LinkEndpoint,
    label: LinkLabel.optional(),
  })
  .describe('A directed cross-structure link in canonical form.');
export type LinkDecl = z.infer<typeof LinkDecl>;

/** Initial cross-structure link in authoring form (`id` optional). */
export const LinkDeclInput = z
  .strictObject({
    id: ElementId.optional().describe(
      'Optional link identifier ("l0", "l1", ... generated when omitted).',
    ),
    from: LinkEndpoint,
    to: LinkEndpoint,
    label: LinkLabel.optional(),
  })
  .describe('A directed cross-structure link in authoring form.');
export type LinkDeclInput = z.infer<typeof LinkDeclInput>;

const linkActions = <Id extends z.ZodType>(id: Id) =>
  z.discriminatedUnion('type', [
    z
      .strictObject({
        type: z.literal('link'),
        id,
        from: LinkEndpoint,
        to: LinkEndpoint,
        label: LinkLabel.optional(),
      })
      .describe(
        'Create a persistent directed link between two declared structures.',
      ),
    z
      .strictObject({
        type: z.literal('unlink'),
        id: ElementId,
      })
      .describe('Remove an active cross-structure link.'),
    z
      .strictObject({
        type: z.literal('relink'),
        id: ElementId,
        from: LinkEndpoint.optional(),
        to: LinkEndpoint.optional(),
        label: LinkLabel.nullable().optional(),
      })
      .refine(
        (a) =>
          a.from !== undefined || a.to !== undefined || a.label !== undefined,
        {
          message: 'relink must specify at least one of from, to, or label',
        },
      )
      .meta({
        anyOf: [
          { required: ['from'] },
          { required: ['to'] },
          { required: ['label'] },
        ],
      })
      .describe(
        'Update endpoints or label of an active cross-structure link while keeping its id; null clears the label.',
      ),
    z
      .strictObject({
        type: z.literal('highlight'),
        ids: z.array(ElementId).max(LIMITS.links),
      })
      .describe('Highlight active cross-structure links for this step only.'),
  ]);

/** Step-level cross-structure link action in canonical form. */
export const LinkAction = linkActions(ElementId);
export type LinkAction = z.infer<typeof LinkAction>;

/** Step-level cross-structure link action in authoring form. */
export const LinkActionInput = linkActions(ElementId.optional());
export type LinkActionInput = z.infer<typeof LinkActionInput>;

/** Valid `type` discriminants for step-level cross-structure link actions. */
export const LINK_ACTION_TYPES = [
  'link',
  'unlink',
  'relink',
  'highlight',
] as const;
export type LinkActionType = (typeof LINK_ACTION_TYPES)[number];

/** Structure kinds that accept a zero-based `index` endpoint locator. */
const INDEXED_KINDS: ReadonlySet<StructureKindName> = new Set([
  'array',
  'stack',
  'queue',
  'linkedList',
]);

/** Human-readable locator hint for each built-in structure kind. */
export function allowedLocatorsForKind(kind: StructureKindName): string {
  if (kind === 'table') return '`cell` ([row, column])';
  if (kind === 'hashTable') return '`bucket` or `id`';
  if (kind === 'skipList') return '`id` (with optional `level`)';
  if (INDEXED_KINDS.has(kind)) return '`index` or `id`';
  return '`id`';
}

/** Human-readable locator hint for a custom structure kind's allowed locators. */
function allowedLocatorsForCustom(
  locators: readonly CustomLinkLocator[],
): string {
  if (locators.length === 0) return 'no cross-structure links';
  return locators
    .map((loc) => (loc === 'cell' ? '`cell` ([row, column])' : `\`${loc}\``))
    .join(' or ');
}

/**
 * Validates statically that a link endpoint targets a declared structure and
 * uses a locator field compatible with that structure's kind. Supports both
 * built-in kinds and third-party custom kinds (ADR 0049, 0050).
 */
export function validateLinkEndpoint(
  endpoint: LinkEndpoint,
  structures: Readonly<Record<string, { readonly kind: string }>>,
  path: readonly PropertyKey[],
  mismatchCode: ProtocolErrorCode,
  extensions?: SpecExtensionRegistry,
  fallbackStructures?: ReadonlySet<string>,
): ProtocolError | undefined {
  const decl = Object.hasOwn(structures, endpoint.structure)
    ? structures[endpoint.structure]
    : undefined;
  if (decl === undefined) {
    return {
      code: 'UNKNOWN_TARGET',
      path: formatPath([...path, 'structure']),
      message: `No structure named "${endpoint.structure}"`,
      hint: `Declared structures: ${Object.keys(structures).join(', ')}.`,
    };
  }
  const kind = decl.kind;

  if (!isBuiltInKindName(kind)) {
    if ('id' in endpoint && endpoint.level !== undefined) {
      return {
        code: mismatchCode,
        path: formatPath([...path, 'level']),
        message: `\`level\` is only valid for skipList endpoints, not ${kind} "${endpoint.structure}"`,
        hint: 'Remove `level`, or target a skipList structure.',
      };
    }
    if (fallbackStructures?.has(endpoint.structure)) return undefined;
    const spec = extensions?.get(kind);
    const locators: readonly CustomLinkLocator[] = spec?.linkLocators ?? ['id'];
    const used: CustomLinkLocator =
      'index' in endpoint
        ? 'index'
        : 'cell' in endpoint
          ? 'cell'
          : 'bucket' in endpoint
            ? 'bucket'
            : 'id';
    if (!locators.includes(used)) {
      const hint =
        locators.length === 0
          ? `${kind} "${endpoint.structure}" does not support cross-structure links.`
          : `Address ${kind} "${endpoint.structure}" with ${allowedLocatorsForCustom(locators)}.`;
      return {
        code: mismatchCode,
        path: formatPath([...path, used]),
        message: `${kind} "${endpoint.structure}" cannot be addressed by ${used}`,
        hint,
      };
    }
    return undefined;
  }

  const allowed = allowedLocatorsForKind(kind);

  if ('index' in endpoint) {
    if (!INDEXED_KINDS.has(kind)) {
      return {
        code: mismatchCode,
        path: formatPath([...path, 'index']),
        message: `${kind} "${endpoint.structure}" cannot be addressed by index`,
        hint: `Address ${kind} "${endpoint.structure}" with ${allowed}.`,
      };
    }
    return undefined;
  }
  if ('cell' in endpoint) {
    if (kind !== 'table') {
      return {
        code: mismatchCode,
        path: formatPath([...path, 'cell']),
        message: `${kind} "${endpoint.structure}" cannot be addressed by cell`,
        hint: `Address ${kind} "${endpoint.structure}" with ${allowed}.`,
      };
    }
    return undefined;
  }
  if ('bucket' in endpoint) {
    if (kind !== 'hashTable') {
      return {
        code: mismatchCode,
        path: formatPath([...path, 'bucket']),
        message: `${kind} "${endpoint.structure}" cannot be addressed by bucket`,
        hint: `Address ${kind} "${endpoint.structure}" with ${allowed}.`,
      };
    }
    return undefined;
  }
  // IdEndpoint
  if (kind === 'table') {
    return {
      code: mismatchCode,
      path: formatPath([...path, 'id']),
      message: `table "${endpoint.structure}" cannot be addressed by id`,
      hint: `Address table "${endpoint.structure}" with ${allowed}.`,
    };
  }
  if (endpoint.level !== undefined && kind !== 'skipList') {
    return {
      code: mismatchCode,
      path: formatPath([...path, 'level']),
      message: `\`level\` is only valid for skipList endpoints, not ${kind} "${endpoint.structure}"`,
      hint: 'Remove `level`, or target a skipList structure.',
    };
  }
  return undefined;
}

/**
 * Protocol 1.3 feature predicate (ADR 0049): true whenever top-level `links`
 * or any step's `links` field is present on the document.
 */
export function usesCrossStructureLinks(document: {
  readonly links?: unknown;
  readonly steps: readonly { readonly links?: unknown }[];
}): boolean {
  return (
    document.links !== undefined ||
    document.steps.some((step) => step.links !== undefined)
  );
}
