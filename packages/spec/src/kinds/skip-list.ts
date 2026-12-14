/**
 * The `skipList` kind (ADR 0047, protocol 1.2): a sentinel head and a row
 * of towers of linked levels, numbered from 0 at the bottom.
 *
 * Forward links are derived from row order and heights, not stored: at
 * level `l`, each tower reaching `l` links to the first tower to its right
 * that also reaches `l`, or to nil. The head is always present, leftmost,
 * of height `maxLevel`, and addressed by the reserved id `"head"`.
 *
 * Marks: `highlight` lasts one step; `settle` and `pointer` persist.
 */
import { z } from 'zod';

import {
  Element,
  ElementId,
  ElementInput,
  Index,
  LIMITS,
  Place,
  PointerName,
  Scalar,
} from '../common.ts';
import { typesOf, type DeclIssue, type IdRef, type KindSpec } from './kind.ts';
import { elementFieldIds, normalizeElementField } from './linear.ts';

/** Most levels a skip list has: the head's height and the tallest tower. */
export const MAX_SKIP_LIST_LEVEL = 16;

/** The id actions use for the head; no node may take it. */
export const SKIP_LIST_HEAD = 'head';

const Height = z
  .int()
  .min(1)
  .max(MAX_SKIP_LIST_LEVEL)
  .describe('Levels of a tower: 1 (level 0 only) to 16.');

export const SkipListNode = z
  .strictObject({ id: ElementId, value: Scalar, height: Height })
  .describe('A node: its key and the height of its tower.');
export type SkipListNode = z.infer<typeof SkipListNode>;

const SkipListNodeInput = z
  .strictObject({ id: ElementId.optional(), value: Scalar, height: Height })
  .describe(
    'A node: its key, the height of its tower and its id ("e0", "e1", … are generated when it has none).',
  );

const shape = {
  kind: z.literal('skipList'),
  label: z.string().max(LIMITS.textLength).optional(),
  place: Place.optional(),
  maxLevel: Height.describe(
    'Levels of the head, 1 to 16: no tower is taller. Levels are numbered from 0 at the bottom.',
  ),
};

export const SkipListDecl = z
  .strictObject({
    ...shape,
    nodes: z.array(SkipListNode).max(LIMITS.elementsPerStructure),
  })
  .describe('A skip list: a head and towers of linked levels.');
export type SkipListDecl = z.infer<typeof SkipListDecl>;

export const SkipListDeclInput = z
  .strictObject({
    ...shape,
    nodes: z
      .array(SkipListNodeInput)
      .max(LIMITS.elementsPerStructure)
      .optional()
      .describe('Nodes left to right; by default none.'),
  })
  .describe('A skip list: a head and towers of linked levels.');
export type SkipListDeclInput = z.infer<typeof SkipListDeclInput>;

function normalizeSkipListDecl(input: SkipListDeclInput): SkipListDecl {
  const { nodes: given = [], ...rest } = input;
  const taken = new Set(
    given.flatMap((n) => (n.id === undefined ? [] : [n.id])),
  );
  let next = 0;
  const fresh = (): string => {
    while (taken.has(`e${next}`)) next++;
    return `e${next++}`;
  };
  const nodes = given.map((n): SkipListNode => ({
    id: n.id ?? fresh(),
    value: n.value,
    height: n.height,
  }));
  return { ...rest, nodes };
}

/** Shape rules: tower heights within `maxLevel`, and at most 1,000 cells. */
export function validateSkipListDecl(decl: SkipListDecl): DeclIssue[] {
  const issues: DeclIssue[] = [];
  let total = 0;
  decl.nodes.forEach((node, k) => {
    total += node.height;
    if (node.height > decl.maxLevel)
      issues.push({
        path: ['nodes', k, 'height'],
        message: `Node "${node.id}" has height ${node.height}, but maxLevel is ${decl.maxLevel}`,
        hint: 'Raise maxLevel or lower the height.',
      });
  });
  if (total > LIMITS.elementsPerStructure)
    issues.push({
      path: ['nodes'],
      message: `The skip list holds ${total} elements, one per level of each node; at most ${LIMITS.elementsPerStructure} are allowed`,
    });
  return issues;
}

const NodeRef = ElementId.describe('A node id.');
const TowerRef = ElementId.describe('A node id, or "head" for the head.');
const Level = z
  .int()
  .min(0)
  .max(MAX_SKIP_LIST_LEVEL - 1)
  .describe('A level, from 0 at the bottom.');
const Cell = z
  .strictObject({ node: TowerRef, level: Level })
  .describe('The cell of `node` at `level`; in `links`, the link out of it.');
const Cells = z.array(Cell).max(LIMITS.elementsPerStructure);

const actions = <E extends z.ZodType>(element: E) =>
  z.discriminatedUnion('type', [
    z
      .strictObject({
        type: z.literal('insert'),
        index: Index,
        element,
        height: Height,
      })
      .describe(
        'Put a new node with a tower of `height` levels at row position `index` (equal to the number of nodes appends); it joins the forward links of every level it reaches.',
      ),
    z
      .strictObject({ type: z.literal('remove'), node: NodeRef })
      .describe(
        'Remove a node; at every level it reached, the links now pass it by.',
      ),
    z
      .strictObject({
        type: z.literal('highlight'),
        nodes: z.array(TowerRef).max(LIMITS.elementsPerStructure).optional(),
        cells: Cells.optional(),
        links: Cells.optional(),
      })
      .describe(
        'Highlight whole towers, single cells and the forward links out of cells (this step only).',
      ),
    z
      .strictObject({ type: z.literal('settle'), node: NodeRef })
      .describe('Mark a node as found (persists).'),
    z
      .strictObject({
        type: z.literal('pointer'),
        name: PointerName,
        node: TowerRef.nullable(),
      })
      .describe(
        'Point a named pointer at a node or the head; null removes it.',
      ),
  ]);

export const SkipListAction = actions(Element);
export type SkipListAction = z.infer<typeof SkipListAction>;
export const SkipListActionInput = actions(ElementInput);
export type SkipListActionInput = z.infer<typeof SkipListActionInput>;

/** The feature `skip lists` (protocol 1.2, ADR 0047): a `skipList` declaration. */
export const usesSkipLists = (d: {
  readonly structures: Readonly<Record<string, { readonly kind: string }>>;
}): boolean => Object.values(d.structures).some((s) => s.kind === 'skipList');

export const skipListSpec: KindSpec<{
  decl: SkipListDecl;
  declInput: SkipListDeclInput;
  action: SkipListAction;
  actionInput: SkipListActionInput;
}> = {
  kind: 'skipList',
  decl: SkipListDecl,
  declInput: SkipListDeclInput,
  action: SkipListAction,
  actionInput: SkipListActionInput,
  actionTypes: typesOf(SkipListAction),
  normalizeDecl: normalizeSkipListDecl,
  declIds: (decl): IdRef[] => [
    { id: SKIP_LIST_HEAD, path: [] },
    ...decl.nodes.map((n, k): IdRef => ({
      id: n.id,
      path: ['nodes', k, 'id'],
    })),
  ],
  validateDecl: validateSkipListDecl,
  normalizeAction: (action, ctx) =>
    normalizeElementField(action, ctx) as SkipListAction,
  introducedIds: (action) =>
    action.type === 'insert' ? elementFieldIds(action) : [],
};
