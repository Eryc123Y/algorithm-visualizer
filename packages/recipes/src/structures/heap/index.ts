/**
 * Binary heap operations (ADR 0018, 0019): push, pop and, on a min-heap,
 * decrease-key or, on a max-heap, increase-key, each from a heap given as
 * values to push or as an array that already is a heap, and a sequence of
 * them. A min-heap and a max-heap are two structures, `min-heap` and
 * `max-heap`. The heap is an array, drawn as a tree with the row under it
 * (ADR 0029).
 * The code is in five languages with indices from 0 (ADR 0048).
 */
import { z } from 'zod';

import type { Handle } from '../../recorder.ts';
import { listing } from '../../snippet.ts';
import {
  defineStructure,
  MAX_SIZE,
  operationsOf,
  type Applied,
  type Structure,
} from '../../structure.ts';
import { silentHandle, silentTrace, type Trace } from '../../trace.ts';
import { listField } from '../../notation/schema.ts';

export type HeapOrder = 'min' | 'max';

/** Values to push one by one, or an array that already is a heap. */
export type HeapFrom =
  readonly number[] | { readonly array: readonly number[] };

interface Item {
  readonly id: string;
  readonly value: number;
}

export interface HeapState {
  readonly items: readonly Item[];
  /** Number for the next element id. */
  readonly next: number;
}

type On = Handle<'array'>;

const parentOf = (i: number) => (i - 1) >> 1;

/** The words and comparisons of one order. */
function orderOf(order: HeapOrder) {
  const min = order === 'min';
  return {
    order,
    /** Whether `a` belongs above `b`. */
    above: (a: number, b: number) => (min ? a < b : a > b),
    /** `a above b`, `a not above b`, and the reverse, in narration. */
    less: min ? '<' : '>',
    notLess: min ? '≥' : '≤',
    more: min ? '>' : '<',
    notMore: min ? '≤' : '≥',
    /** `a not below b` in Python and in pseudocode. */
    lessEq: min ? '<=' : '>=',
    notAbove: min ? '≤' : '≥',
    /**
     * `x wrongWay h[i]`: a key change in the direction this heap does not
     * allow, larger in a min-heap and smaller in a max-heap.
     */
    wrongWay: min ? '>' : '<',
    extreme: min ? 'minimum' : 'maximum',
    child: min ? 'smaller' : 'larger',
    change: min ? ('decrease-key' as const) : ('increase-key' as const),
  };
}
type Order = ReturnType<typeof orderOf>;

const swapItems = (items: readonly Item[], i: number, j: number) =>
  items.map((x, k) => (k === i ? items[j]! : k === j ? items[i]! : x));

function swapStep(
  trace: Trace,
  on: On,
  items: readonly Item[],
  i: number,
  j: number,
) {
  trace.step('swap', {
    en: `Swap ${items[i]!.value} and ${items[j]!.value}.`,
    zh: `交换 ${items[i]!.value} 和 ${items[j]!.value}。`,
  });
  on.swap({ i, j });
  return swapItems(items, i, j);
}

function siftUp(
  items: readonly Item[],
  i: number,
  o: Order,
  trace: Trace,
  on: On,
) {
  let h = items;
  while (i > 0) {
    const p = parentOf(i);
    const [x, y] = [h[i]!.value, h[p]!.value];
    const up = o.above(x, y);
    trace.step('compare', {
      en: `${x} ${up ? o.less : o.notLess} ${y}, its parent: ${up ? 'swap up' : 'stop'}.`,
      zh: `${x} ${up ? o.less : o.notLess} ${y}，${y} 是它的父节点：${up ? '向上交换' : '停止'}。`,
    });
    on.compare({ i, j: p });
    if (!up) break;
    h = swapStep(trace, on, h, i, p);
    i = p;
  }
  return h;
}

function siftDown(items: readonly Item[], o: Order, trace: Trace, on: On) {
  let h = items;
  for (let i = 0; 2 * i + 1 < h.length;) {
    let c = 2 * i + 1;
    if (c + 1 < h.length && o.above(h[c + 1]!.value, h[c]!.value)) c += 1;
    const [x, y] = [h[i]!.value, h[c]!.value];
    const down = o.above(y, x);
    trace.step('compare', {
      en: `${x} ${down ? o.more : o.notMore} ${y}, the ${o.child} child: ${down ? 'swap down' : 'stop'}.`,
      zh: `${x} ${down ? o.more : o.notMore} ${y}，${y} 是${o.order === 'min' ? '较小' : '较大'}的孩子：${down ? '向下交换' : '停止'}。`,
    });
    on.compare({ i, j: c });
    if (!down) break;
    h = swapStep(trace, on, h, i, c);
    i = c;
  }
  return h;
}

// Sifting up, indented as the body of the functions it ends.
const SIFT_UP = {
  pseudocode: (o: Order) => `
            while i > 0
                p = ⌊(i - 1) / 2⌋  // the parent of i, counting from 0
                if h[p] ${o.notAbove} h[i]  // @compare
                    return
                exchange h[i] with h[p]  // @swap
                i = p`,
  python: (o: Order) => `
            while i > 0:
                p = (i - 1) // 2
                if h[p] ${o.lessEq} h[i]:  # @compare
                    break
                h[i], h[p] = h[p], h[i]  # @swap
                i = p`,
  cpp: (o: Order) => `
            while (i > 0) {
                int p = (i - 1) / 2;
                if (h[p] ${o.lessEq} h[i]) {  // @compare
                    break;
                }
                std::swap(h[i], h[p]);  // @swap
                i = p;
            }`,
  java: (o: Order) => `
            while (i > 0) {
                int p = (i - 1) / 2;
                if (h.get(p) ${o.lessEq} h.get(i)) {  // @compare
                    break;
                }
                Collections.swap(h, i, p);  // @swap
                i = p;
            }`,
  javascript: (o: Order) => `
            while (i > 0) {
                const p = Math.floor((i - 1) / 2);
                if (h[p] ${o.lessEq} h[i]) {  // @compare
                    break;
                }
                [h[i], h[p]] = [h[p], h[i]];  // @swap
                i = p;
            }`,
};

const codes = (o: Order) => {
  const change = o.order === 'min' ? 'decrease' : 'increase';
  const way = o.order === 'min' ? 'larger' : 'smaller';
  return {
    push: listing('push', {
      pseudocode: `
        HEAP-PUSH(h, x)
            h.size = h.size + 1
            h[h.size - 1] = x  // @append
            i = h.size - 1${SIFT_UP.pseudocode(o)}
      `,
      python: `
        def push(h, x):
            h.append(x)  # @append
            i = len(h) - 1${SIFT_UP.python(o)}
      `,
      cpp: `
        void push(std::vector<double>& h, double x) {
            h.push_back(x);  // @append
            int i = static_cast<int>(h.size()) - 1;${SIFT_UP.cpp(o)}
        }
      `,
      java: `
        static void push(List<Double> h, double x) {
            h.add(x);  // @append
            int i = h.size() - 1;${SIFT_UP.java(o)}
        }
      `,
      javascript: `
        function push(h, x) {
            h.push(x);  // @append
            let i = h.length - 1;${SIFT_UP.javascript(o)}
        }
      `,
    }),
    pop: listing('pop', {
      pseudocode: `
        HEAP-POP(h)
            exchange h[0] with h[h.size - 1]  // @swap-last
            top = h[h.size - 1]
            h.size = h.size - 1  // @remove
            i = 0
            while 2i + 1 < h.size
                c = 2i + 1  // the left child of i, counting from 0
                if c + 1 < h.size and h[c + 1] ${o.less} h[c]
                    c = c + 1
                if h[i] ${o.notAbove} h[c]  // @compare
                    return top
                exchange h[i] with h[c]  // @swap
                i = c
            return top
      `,
      python: `
        def pop(h):
            h[0], h[-1] = h[-1], h[0]  # @swap-last
            top = h.pop()  # @remove
            i = 0
            while 2 * i + 1 < len(h):
                c = 2 * i + 1
                if c + 1 < len(h) and h[c + 1] ${o.less} h[c]:
                    c += 1
                if h[i] ${o.lessEq} h[c]:  # @compare
                    break
                h[i], h[c] = h[c], h[i]  # @swap
                i = c
            return top
      `,
      cpp: `
        double pop(std::vector<double>& h) {
            if (static_cast<int>(h.size()) == 0) {
                throw std::invalid_argument("empty heap");
            }
            std::swap(h[0], h[h.size() - 1]);  // @swap-last
            double top = h.back();
            h.pop_back();  // @remove
            int i = 0;
            while (2 * i + 1 < static_cast<int>(h.size())) {
                int c = 2 * i + 1;
                if (c + 1 < static_cast<int>(h.size()) && h[c + 1] ${o.less} h[c]) {
                    c++;
                }
                if (h[i] ${o.lessEq} h[c]) {  // @compare
                    break;
                }
                std::swap(h[i], h[c]);  // @swap
                i = c;
            }
            return top;
        }
      `,
      java: `
        static double pop(List<Double> h) {
            if (h.size() == 0) {
                throw new IllegalArgumentException("empty heap");
            }
            Collections.swap(h, 0, h.size() - 1);  // @swap-last
            double top = h.remove(h.size() - 1);  // @remove
            int i = 0;
            while (2 * i + 1 < h.size()) {
                int c = 2 * i + 1;
                if (c + 1 < h.size() && h.get(c + 1) ${o.less} h.get(c)) {
                    c++;
                }
                if (h.get(i) ${o.lessEq} h.get(c)) {  // @compare
                    break;
                }
                Collections.swap(h, i, c);  // @swap
                i = c;
            }
            return top;
        }
      `,
      javascript: `
        function pop(h) {
            if (h.length === 0) {
                throw new RangeError("empty heap");
            }
            [h[0], h[h.length - 1]] = [h[h.length - 1], h[0]];  // @swap-last
            const top = h.pop();  // @remove
            let i = 0;
            while (2 * i + 1 < h.length) {
                let c = 2 * i + 1;
                if (c + 1 < h.length && h[c + 1] ${o.less} h[c]) {
                    c++;
                }
                if (h[i] ${o.lessEq} h[c]) {  // @compare
                    break;
                }
                [h[i], h[c]] = [h[c], h[i]];  // @swap
                i = c;
            }
            return top;
        }
      `,
    }),
    change: listing(`${change}-key`, {
      pseudocode: `
        HEAP-${change.toUpperCase()}-KEY(h, i, x)
            if x ${o.wrongWay} h[i]
                error "x is ${way} than h[i]"
            h[i] = x  // @set${SIFT_UP.pseudocode(o)}
      `,
      python: `
        def ${change}_key(h, i, x):
            if x ${o.wrongWay} h[i]:
                raise ValueError("x is ${way} than h[i]")
            h[i] = x  # @set${SIFT_UP.python(o)}
      `,
      cpp: `
        void ${change}Key(std::vector<double>& h, int i, double x) {
            if (x ${o.wrongWay} h[i]) {
                throw std::invalid_argument("x is ${way} than h[i]");
            }
            h[i] = x;  // @set${SIFT_UP.cpp(o)}
        }
      `,
      java: `
        static void ${change}Key(List<Double> h, int i, double x) {
            if (x ${o.wrongWay} h.get(i)) {
                throw new IllegalArgumentException("x is ${way} than h.get(i)");
            }
            h.set(i, x);  // @set${SIFT_UP.java(o)}
        }
      `,
      javascript: `
        function ${change}Key(h, i, x) {
            if (x ${o.wrongWay} h[i]) {
                throw new RangeError("x is ${way} than h[i]");
            }
            h[i] = x;  // @set${SIFT_UP.javascript(o)}
        }
      `,
    }),
  };
};

function push(
  s: HeapState,
  value: number,
  o: Order,
  trace: Trace,
  on: On,
): Applied<HeapState> {
  if (s.items.length >= MAX_SIZE)
    throw new RangeError(
      `The heap is full: it holds at most ${MAX_SIZE} values`,
    );
  const item = { id: `h${s.next}`, value };
  trace.step('append', {
    en: `Put ${value} at the end.`,
    zh: `把 ${value} 放到末尾。`,
  });
  on.insert({ index: s.items.length, element: item });
  const items = siftUp([...s.items, item], s.items.length, o, trace, on);
  return { state: { items, next: s.next + 1 }, result: null };
}

function pop(s: HeapState, o: Order, trace: Trace, on: On): Applied<HeapState> {
  if (s.items.length === 0)
    throw new RangeError('The heap is empty: there is nothing to pop');
  const last = s.items.length - 1;
  const top = s.items[0]!.value;
  if (last > 0) {
    trace.step('swap-last', {
      en: `Move the last value ${s.items[last]!.value} to the root, and ${top} to the end.`,
      zh: `把最后一个值 ${s.items[last]!.value} 移到根，把 ${top} 移到末尾。`,
    });
    on.swap({ i: 0, j: last });
  }
  trace.step('remove', {
    en: `Remove ${top}: it is the ${o.extreme}.`,
    zh: `删去 ${top}：它是${o.order === 'min' ? '最小值' : '最大值'}。`,
  });
  on.remove({ index: last });
  const items = siftDown(
    swapItems(s.items, 0, last).slice(0, last),
    o,
    trace,
    on,
  );
  return { state: { ...s, items }, result: top };
}

function changeKey(
  s: HeapState,
  index: number,
  value: number,
  o: Order,
  trace: Trace,
  on: On,
): Applied<HeapState> {
  const n = s.items.length;
  if (index >= n)
    throw new RangeError(
      `index ${index} is past the end of the heap (${n} values)`,
    );
  const old = s.items[index]!.value;
  if (o.above(old, value))
    throw new RangeError(
      `${o.change} must not ${o.order === 'min' ? 'increase' : 'decrease'} h[${index}] (${old}) to ${value}`,
    );
  const verb = o.order === 'min' ? 'Decrease' : 'Increase';
  trace.step('set', {
    en: `${verb} h[${index}] from ${old} to ${value}.`,
    zh: `把 h[${index}] 从 ${old} ${o.order === 'min' ? '减小' : '增大'}到 ${value}。`,
  });
  on.set({ index, value });
  const changed = s.items.map((x, k) => (k === index ? { ...x, value } : x));
  return {
    state: { ...s, items: siftUp(changed, index, o, trace, on) },
    result: null,
  };
}

/** Checks that `array` is a heap, naming the first parent and child that break it. */
function checkHeap(array: readonly number[], o: Order): void {
  array.forEach((value, i) => {
    const p = parentOf(i);
    if (i > 0 && o.above(value, array[p]!))
      throw new RangeError(
        `Not a ${o.order}-heap: ${array[p]} at index ${p} comes after its child ${value} at index ${i}`,
      );
  });
}

/** The values `from` lists, and whether they already form a heap. */
function valuesOf(from: HeapFrom): {
  readonly values: readonly number[];
  readonly given: boolean;
} {
  return Array.isArray(from)
    ? { values: from, given: false }
    : {
        values: (from as { readonly array: readonly number[] }).array,
        given: true,
      };
}

function start(from: HeapFrom, o: Order): HeapState {
  const { values, given } = valuesOf(from);
  if (!given) {
    const trace = silentTrace();
    const on = silentHandle('array');
    const empty: HeapState = { items: [], next: 0 };
    return values.reduce((s, v) => push(s, v, o, trace, on).state, empty);
  }
  checkHeap(values, o);
  return {
    items: values.map((value, k) => ({ id: `h${k}`, value })),
    next: values.length,
  };
}

const Values = z.array(z.number()).max(MAX_SIZE);
/** Values, also in the list notation, described as `description`. */
const values = (description: string) =>
  listField(Values.describe(description), 'number');
const From = z
  .union(
    [
      values('Values pushed one by one to build the heap.'),
      z.strictObject({
        array: values('An array that already is a heap.'),
      }),
    ],
    {
      // A union reports only that no form matched; say what the forms are.
      error: (issue) =>
        issue.code === 'invalid_union'
          ? `from must be up to ${MAX_SIZE} numbers to push, or { array } of up to ${MAX_SIZE} numbers that already is a heap`
          : undefined,
    },
  )
  .describe(
    'The starting heap: values to push, or { array } that already is a heap.',
  );
const Value = z.number();
const Index = z
  .int()
  .min(0)
  .max(MAX_SIZE - 1)
  .describe('Position in the heap array, from 0.');

const sample = [5, 3, 8, 1, 9, 2];

/** The modules of a min-heap or a max-heap. */
function heapStructure(order: HeapOrder): Structure {
  const o = orderOf(order);
  const code = codes(o);
  const op = operationsOf<HeapState, HeapFrom, 'array'>();
  const [change, way] =
    order === 'min' ? ['decrease', 'smaller'] : ['increase', 'larger'];
  // The same in Chinese (ADR 0045).
  const changeZh = order === 'min' ? '减小' : '增大';
  const extremeZh = order === 'min' ? '最小值' : '最大值';
  return defineStructure<HeapState, HeapFrom, 'array'>({
    id: `${order}-heap`,
    title: {
      en: `Binary ${order}-heap`,
      zh: `二叉${order === 'min' ? '最小' : '最大'}堆`,
    },
    topic: 'heaps',
    summary: {
      en: `Pushes, pops and ${change}s keys one after another in a binary ${order}-heap stored as an array.`,
      zh: `在用数组存放的二叉${order === 'min' ? '最小' : '最大'}堆中，依次插入、弹出和${changeZh}关键字。`,
    },
    name: 'heap',
    heading: { en: 'heap', zh: '堆' },
    kind: 'array',
    from: From,
    examples: [
      {
        from: sample,
        ops: [
          { op: 'push', value: order === 'min' ? 0 : 10 },
          { op: 'pop' },
          { op: `${change}-key`, index: 4, value: order === 'min' ? 2 : 7 },
        ],
      },
      {
        // A whole life: push four values, then pop them all in order.
        from: [],
        ops: [
          ...[5, 3, 8, 1].map((value) => ({ op: 'push', value })),
          ...[1, 2, 3, 4].map(() => ({ op: 'pop' })),
        ],
      },
    ],
    start: (from) => start(from, o),
    describe: (s) => ({ array: s.items.map((x) => x.value) }),
    declare: (s) => ({ kind: 'array', view: 'heap', initial: [...s.items] }),
    clear: () => undefined,
    operations: [
      op({
        name: 'push',
        title: { en: 'push', zh: '插入' },
        summary: {
          en: `Puts a value at the end of a binary ${order}-heap and sifts it up.`,
          zh: `把一个值放到二叉${order === 'min' ? '最小' : '最大'}堆的末尾，再让它上浮。`,
        },
        args: { value: Value.describe('The value to push.') },
        examples: [{ from: sample, value: order === 'min' ? 0 : 10 }],
        code: code.push,
        titleOf: ({ value }) => ({ en: `push ${value}`, zh: `插入 ${value}` }),
        apply: (s, { value }, trace, on) => push(s, value, o, trace, on),
      }),
      op({
        name: 'pop',
        title: { en: 'pop', zh: `弹出${extremeZh}` },
        summary: {
          en: `Removes the ${o.extreme} of a binary ${order}-heap: the last value moves to the root and sifts down.`,
          zh: `删去二叉${order === 'min' ? '最小' : '最大'}堆的${extremeZh}：最后一个值移到根，再让它下沉。`,
        },
        args: {},
        examples: [{ from: sample }],
        code: code.pop,
        titleOf: () => ({ en: 'pop', zh: `弹出${extremeZh}` }),
        apply: (s, _, trace, on) => pop(s, o, trace, on),
      }),
      op({
        name: `${change}-key`,
        title: { en: `${change} key`, zh: `${changeZh}关键字` },
        summary: {
          en: `Makes the value at an index of a binary ${order}-heap ${way} and sifts it up.`,
          zh: `把二叉${order === 'min' ? '最小' : '最大'}堆中某个位置的值${changeZh}，再让它上浮。`,
        },
        args: {
          index: Index,
          value: Value.describe(
            `The new value, no ${order === 'min' ? 'larger' : 'smaller'} than the old one.`,
          ),
        },
        examples: [{ from: sample, index: 4, value: order === 'min' ? 0 : 10 }],
        code: code.change,
        titleOf: ({ index, value }) => ({
          en: `${change} key at ${index} to ${value}`,
          zh: `把位置 ${index} 的关键字${changeZh}为 ${value}`,
        }),
        apply: (s, { index, value }, trace, on) =>
          changeKey(s, index, value, o, trace, on),
      }),
    ],
  });
}

/** Operations on a binary min-heap. */
export const minHeap = heapStructure('min');

/** Operations on a binary max-heap. */
export const maxHeap = heapStructure('max');
