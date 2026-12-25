/**
 * Reference third-party structure kind plugin (`acme:ring-buffer`) used across
 * core, SVG, TikZ, and `<algo-player>` conformance tests (ADR 0050).
 *
 * Demonstrates a complete fixed-capacity circular buffer with declaration and
 * action shorthands, trace-wide id allocation, `head`/`tail` pointer badges,
 * trace-wide em text measurement, and protocol 1.3 cross-structure link
 * validation + anchor resolution.
 */
import { z } from 'zod';

import {
  Element,
  ElementId,
  ElementInput,
  err,
  isElement,
  LIMITS,
  noIds,
  ok,
  Place,
  typesOf,
  type CustomKindSpec,
  type CustomKindTypes,
  type Element as ElementValue,
  type LinkEndpoint,
} from '@algomotion/spec';

import {
  badgeOverhang,
  badgeWidthFor,
  cellWidthFor,
  defineStructureKindPlugin,
  formatScalar,
  groupPointers,
  indexRowHeight,
  maxWidth,
  pointerAreaHeight,
  pointerItems,
  pointerRows,
  titleItems,
  titleRowHeight,
  titleWidth,
  type Block,
  type LayoutInput,
  type ReduceError,
  type SceneItem,
  type StructureState,
} from '../../src/index.ts';

export const RingBufferDecl = z.strictObject({
  kind: z.literal('acme:ring-buffer'),
  capacity: z.int().min(1).max(32),
  initial: z.array(Element).max(32),
  label: z.string().max(LIMITS.textLength).optional(),
  place: Place.optional(),
});
export type RingBufferDecl = z.infer<typeof RingBufferDecl>;

export const RingBufferDeclInput = z.strictObject({
  kind: z.literal('acme:ring-buffer'),
  capacity: z.int().min(1).max(32),
  initial: z.array(ElementInput).max(32).default([]),
  label: z.string().max(LIMITS.textLength).optional(),
  place: Place.optional(),
});
export type RingBufferDeclInput = z.infer<typeof RingBufferDeclInput>;

export const RingBufferAction = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('enqueue'), element: Element }),
  z.strictObject({ type: z.literal('dequeue') }),
  z.strictObject({
    type: z.literal('highlight'),
    ids: z.array(ElementId).max(32),
  }),
]);
export type RingBufferAction = z.infer<typeof RingBufferAction>;

export const RingBufferActionInput = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('enqueue'), element: ElementInput }),
  z.strictObject({ type: z.literal('dequeue') }),
  z.strictObject({
    type: z.literal('highlight'),
    ids: z.array(ElementId).max(32),
  }),
]);
export type RingBufferActionInput = z.infer<typeof RingBufferActionInput>;

export interface RingBufferTypes extends CustomKindTypes {
  readonly decl: RingBufferDecl;
  readonly declInput: RingBufferDeclInput;
  readonly action: RingBufferAction;
  readonly actionInput: RingBufferActionInput;
}

export interface RingBufferData {
  readonly capacity: number;
  readonly slots: readonly (ElementValue | null)[];
  readonly head: number;
  readonly count: number;
}

export interface RingBufferMarks {
  readonly highlight: readonly string[];
}

export type RingBufferState = StructureState<RingBufferData, RingBufferMarks>;

export interface RingBufferMetrics {
  readonly maxValueEm: number;
  readonly maxPointerEm: number;
  readonly maxPointerRows: number;
}

export const ringBufferSpec: CustomKindSpec<RingBufferTypes> = {
  kind: 'acme:ring-buffer',
  decl: RingBufferDecl,
  declInput: RingBufferDeclInput,
  action: RingBufferAction,
  actionInput: RingBufferActionInput,
  actionTypes: typesOf(RingBufferAction),
  linkLocators: ['id', 'index'],
  normalizeDecl(input) {
    let n = 0;
    const used = new Set(input.initial.filter(isElement).map((el) => el.id));
    const initial = input.initial.map((item) => {
      if (isElement(item)) return item;
      while (used.has(`r${n}`)) n += 1;
      const id = `r${n}`;
      used.add(id);
      return { id, value: item };
    });
    return {
      kind: input.kind,
      capacity: input.capacity,
      initial,
      ...(input.label === undefined ? {} : { label: input.label }),
      ...(input.place === undefined ? {} : { place: input.place }),
    };
  },
  declIds: (decl) =>
    decl.initial.map((el, i) => ({ id: el.id, path: ['initial', i, 'id'] })),
  validateDecl(decl) {
    return decl.initial.length > decl.capacity
      ? [
          {
            path: ['initial'],
            message: `Ring buffer initial length ${decl.initial.length} exceeds capacity ${decl.capacity}`,
            hint: 'Increase capacity or supply fewer initial items.',
          },
        ]
      : [];
  },
  normalizeAction(input, ctx) {
    if (input.type === 'enqueue' && !isElement(input.element)) {
      return {
        type: 'enqueue',
        element: { id: ctx.allocateId('r'), value: input.element },
      };
    }
    return input as RingBufferAction;
  },
  introducedIds: (action) =>
    action.type === 'enqueue'
      ? [{ id: action.element.id, path: ['element', 'id'] }]
      : noIds(),
};

function pointersOf(data: RingBufferData): readonly [string, number][] {
  const tail = (data.head + data.count) % data.capacity;
  return [
    ['head', data.head],
    ['tail', tail],
  ];
}

function validateLinkEndpoint(
  endpoint: LinkEndpoint,
  state: RingBufferState,
  path: readonly PropertyKey[],
): ReduceError | undefined {
  if ('index' in endpoint) {
    if (endpoint.index < 0 || endpoint.index >= state.data.capacity) {
      return {
        code: 'OUT_OF_RANGE',
        path: [...path, 'index'],
        message: `Slot ${endpoint.index} is outside [0, ${state.data.capacity - 1}]`,
      };
    }
    return undefined;
  }
  if ('id' in endpoint) {
    const exists = state.data.slots.some((s) => s?.id === endpoint.id);
    return exists
      ? undefined
      : {
          code: 'NOT_FOUND',
          path: [...path, 'id'],
          message: `No element "${endpoint.id}" in ring buffer "${endpoint.structure}"`,
        };
  }
  return {
    code: 'INVALID_OPERATION',
    path: [...path],
    message: 'acme:ring-buffer supports only id or index endpoints',
  };
}

function layoutRingBuffer({
  name,
  title,
  state,
  metrics,
  origin,
  options: o,
}: LayoutInput<RingBufferDecl, RingBufferState, RingBufferMetrics>): Block {
  const cellW = cellWidthFor(metrics.maxValueEm, o);
  const overhang = badgeOverhang(metrics.maxPointerEm, cellW, o);
  const items: SceneItem[] = [...titleItems(name, title, origin, o)];
  const indexY = origin.y + titleRowHeight(o);
  const rowTop = indexY + indexRowHeight(o);
  const rowStart = origin.x + overhang;
  const highlighted = new Set(state.marks.highlight);

  for (let i = 0; i < state.data.capacity; i++) {
    const x = rowStart + i * (cellW + o.cellGap);
    const slot = state.data.slots[i] ?? null;
    if (o.showIndices) {
      items.push({
        type: 'text',
        key: `${name}/index/${i}`,
        x: x + cellW / 2,
        y: indexY + indexRowHeight(o) / 2,
        anchor: 'middle',
        role: 'index',
        text: String(i),
        fontSize: o.indexFontSize,
      });
    }
    items.push({
      type: 'box',
      key: slot === null ? `${name}/slot/${i}` : `${name}/element/${slot.id}`,
      x,
      y: rowTop,
      width: cellW,
      height: o.cellHeight,
      role:
        slot !== null && highlighted.has(slot.id)
          ? 'highlight'
          : slot === null
            ? 'visited'
            : 'default',
      text: slot === null ? '' : formatScalar(slot.value),
      fontSize: o.valueFontSize,
    });
  }

  const bySlot = groupPointers(pointersOf(state.data));
  const rowBottom = rowTop + o.cellHeight;
  items.push(
    ...pointerItems(
      name,
      bySlot,
      (slot) => rowStart + slot * (cellW + o.cellGap) + cellW / 2,
      rowBottom,
      o,
    ),
  );

  const rowWidth =
    state.data.capacity * cellW +
    Math.max(0, state.data.capacity - 1) * o.cellGap;
  const minBadge = badgeWidthFor(metrics.maxPointerEm, o);
  const width = Math.max(
    rowWidth + 2 * overhang,
    titleWidth(title, o),
    minBadge,
  );
  const height =
    rowBottom - origin.y + pointerAreaHeight(metrics.maxPointerRows, o);
  return { items, width, height };
}

/** Reference `acme:ring-buffer` third-party structure kind plugin. */
export const ringBufferPlugin = defineStructureKindPlugin({
  kind: 'acme:ring-buffer',
  spec: ringBufferSpec,
  runtime: {
    init(decl) {
      const slots: (ElementValue | null)[] = Array.from(
        { length: decl.capacity },
        (_, i) => decl.initial[i] ?? null,
      );
      return {
        data: {
          capacity: decl.capacity,
          slots,
          head: 0,
          count: decl.initial.length,
        },
        marks: { highlight: [] },
      };
    },
    beginStep(state) {
      return state.marks.highlight.length === 0
        ? state
        : { ...state, marks: { highlight: [] } };
    },
    reduce(state, action) {
      const { capacity, slots, head, count } = state.data;
      switch (action.type) {
        case 'enqueue': {
          if (count >= capacity) {
            return err({
              code: 'LIMIT_EXCEEDED',
              message: `Ring buffer is full (capacity ${capacity})`,
            });
          }
          const tail = (head + count) % capacity;
          const nextSlots = [...slots];
          nextSlots[tail] = action.element;
          return ok({
            data: { capacity, slots: nextSlots, head, count: count + 1 },
            marks: { highlight: [action.element.id] },
          });
        }
        case 'dequeue': {
          if (count === 0) {
            return err({ code: 'EMPTY', message: 'Ring buffer is empty' });
          }
          const nextSlots = [...slots];
          nextSlots[head] = null;
          return ok({
            data: {
              capacity,
              slots: nextSlots,
              head: (head + 1) % capacity,
              count: count - 1,
            },
            marks: state.marks,
          });
        }
        case 'highlight': {
          for (const [k, id] of action.ids.entries()) {
            if (!slots.some((s) => s?.id === id)) {
              return err({
                code: 'NOT_FOUND',
                path: ['ids', k],
                message: `No element "${id}" in ring buffer`,
              });
            }
          }
          return ok({ ...state, marks: { highlight: action.ids } });
        }
      }
    },
    measure(state, _decl, fonts) {
      const values = state.data.slots
        .filter((s): s is ElementValue => s !== null)
        .map((s) => formatScalar(s.value));
      const ptrs = pointersOf(state.data);
      return {
        maxValueEm: maxWidth(values, fonts.value),
        maxPointerEm: maxWidth(
          ptrs.map(([p]) => p),
          fonts.value,
        ),
        maxPointerRows: pointerRows(ptrs),
      };
    },
    mergeMetrics: (a, b) => ({
      maxValueEm: Math.max(a.maxValueEm, b.maxValueEm),
      maxPointerEm: Math.max(a.maxPointerEm, b.maxPointerEm),
      maxPointerRows: Math.max(a.maxPointerRows, b.maxPointerRows),
    }),
    layout: layoutRingBuffer,
    validateLinkEndpoint,
    resolveLinkAnchor(endpoint, state, items, name) {
      if ('index' in endpoint) {
        const slot = state.data.slots[endpoint.index];
        const key =
          slot === null || slot === undefined
            ? `${name}/slot/${endpoint.index}`
            : `${name}/element/${slot.id}`;
        return items.find((item) => item.key === key);
      }
      if ('id' in endpoint) {
        return items.find(
          (item) => item.key === `${name}/element/${endpoint.id}`,
        );
      }
      return undefined;
    },
  },
});
