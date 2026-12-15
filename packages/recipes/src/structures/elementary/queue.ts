/**
 * A queue in an array, as in CLRS: Q[0 : n − 1] holds the keys from
 * Q[head] on, wrapping around from the last cell to the first, and tail is
 * the cell the next key goes into. The queue is empty when head = tail and
 * full when head = tail + 1 (mod n), so it holds at most n − 1 keys.
 * ENQUEUE stores a key at the tail, DEQUEUE takes the key at the head.
 *
 * The array is drawn with `head` and `tail` pointers. A dequeued key's cell
 * is shown empty: CLRS leaves the value there, but it is no longer in the
 * queue.
 */
import { z } from 'zod';

import type { Handle } from '../../recorder.ts';
import { listing } from '../../snippet.ts';
import {
  defineStructure,
  operationsOf,
  type Applied,
} from '../../structure.ts';
import type { Trace } from '../../trace.ts';
import { Key, MAX_CELLS } from './stack.ts';
import { listField } from '../../notation/schema.ts';

export interface QueueFrom {
  readonly size: number;
  /** The cell of the first key; 0 by default. */
  readonly head?: number | undefined;
  readonly keys: readonly number[];
}

interface QueueState {
  readonly size: number;
  readonly head: number;
  readonly keys: readonly number[];
}

type On = Handle<'array'>;

const ENQUEUE = listing('enqueue', {
  pseudocode: `
    ENQUEUE(Q, x)
        if Q.head == (Q.tail + 1) mod Q.size
            error "overflow"
        Q[Q.tail] = x  // @enqueue
        Q.tail = (Q.tail + 1) mod Q.size
  `,
  python: `
    def enqueue(q, x):
        n = len(q.cells)
        if q.head == (q.tail + 1) % n:
            raise OverflowError('queue overflow')
        q.cells[q.tail] = x  # @enqueue
        q.tail = (q.tail + 1) % n
  `,
  cpp: `
    void enqueue(Queue& q, double x) {
        int n = int(q.cells.size());
        if (q.head == (q.tail + 1) % n) {
            throw overflow_error("queue overflow");
        }
        q.cells[q.tail] = x; // @enqueue
        q.tail = (q.tail + 1) % n;
    }
  `,
  java: `
    static void enqueue(Queue q, double x) {
        int n = q.cells.length;
        if (q.head == (q.tail + 1) % n) {
            throw new IllegalStateException("queue overflow");
        }
        q.cells[q.tail] = x; // @enqueue
        q.tail = (q.tail + 1) % n;
    }
  `,
  javascript: `
    function enqueue(q, x) {
        const n = q.cells.length;
        if (q.head === (q.tail + 1) % n) {
            throw new RangeError("queue overflow");
        }
        q.cells[q.tail] = x; // @enqueue
        q.tail = (q.tail + 1) % n;
    }
  `,
});

const DEQUEUE = listing('dequeue', {
  pseudocode: `
    DEQUEUE(Q)
        if Q.head == Q.tail
            error "underflow"
        x = Q[Q.head]  // @dequeue
        Q.head = (Q.head + 1) mod Q.size
        return x
  `,
  python: `
    def dequeue(q):
        if q.head == q.tail:
            raise IndexError('queue underflow')
        x = q.cells[q.head]  # @dequeue
        q.head = (q.head + 1) % len(q.cells)
        return x
  `,
  cpp: `
    double dequeue(Queue& q) {
        if (q.head == q.tail) {
            throw underflow_error("queue underflow");
        }
        double x = q.cells[q.head]; // @dequeue
        q.head = (q.head + 1) % int(q.cells.size());
        return x;
    }
  `,
  java: `
    static double dequeue(Queue q) {
        if (q.head == q.tail) {
            throw new IllegalStateException("queue underflow");
        }
        double x = q.cells[q.head]; // @dequeue
        q.head = (q.head + 1) % q.cells.length;
        return x;
    }
  `,
  javascript: `
    function dequeue(q) {
        if (q.head === q.tail) {
            throw new RangeError("queue underflow");
        }
        const x = q.cells[q.head]; // @dequeue
        q.head = (q.head + 1) % q.cells.length;
        return x;
    }
  `,
});

const tailOf = (s: QueueState) => (s.head + s.keys.length) % s.size;

function enqueue(
  s: QueueState,
  key: number,
  trace: Trace,
  on: On,
): Applied<QueueState> {
  if (s.keys.length >= s.size - 1)
    throw new RangeError(
      `The queue is full: it holds ${s.keys.length} keys, the most ${s.size} cells can, so enqueuing ${key} overflows`,
    );
  const tail = tailOf(s);
  const next = (tail + 1) % s.size;
  trace.step(
    'enqueue',
    {
      en: `Store ${key} at the tail, Q[${tail}]; tail moves to ${next}${next === 0 ? ', wrapping around' : ''}.`,
      zh: `把 ${key} 存到队尾 Q[${tail}]；tail 移到 ${next}${next === 0 ? '，绕回开头' : ''}。`,
    },
    { vars: { x: key, tail: next } },
  );
  on.set({ index: tail, value: key })
    .highlight({ indices: [tail] })
    .pointer({ name: 'head', index: s.head })
    .pointer({ name: 'tail', index: next });
  return { state: { ...s, keys: [...s.keys, key] }, result: null };
}

function dequeue(s: QueueState, trace: Trace, on: On): Applied<QueueState> {
  if (s.keys.length === 0)
    throw new RangeError('The queue is empty: dequeuing underflows');
  const key = s.keys[0]!;
  const next = (s.head + 1) % s.size;
  trace.step(
    'dequeue',
    s.keys.length === 1
      ? {
          en: `Take ${key} from the head, Q[${s.head}]; head moves to ${next}, where tail is: the queue is empty.`,
          zh: `从队头 Q[${s.head}] 取出 ${key}；head 移到 ${next}，与 tail 重合：队列空了。`,
        }
      : {
          en: `Take ${key} from the head, Q[${s.head}]; head moves to ${next}${next === 0 ? ', wrapping around' : ''}.`,
          zh: `从队头 Q[${s.head}] 取出 ${key}；head 移到 ${next}${next === 0 ? '，绕回开头' : ''}。`,
        },
    { vars: { x: key, head: next } },
  );
  on.highlight({ indices: [s.head] })
    .set({ index: s.head, value: '' })
    .pointer({ name: 'head', index: next })
    .pointer({ name: 'tail', index: tailOf(s) });
  return {
    state: { ...s, head: next, keys: s.keys.slice(1) },
    result: key,
  };
}

const op = operationsOf<QueueState, QueueFrom, 'array'>();
const sample: QueueFrom = { size: 8, head: 5, keys: [15, 6, 9] };

const From = z
  .strictObject({
    size: z
      .int()
      .min(2)
      .max(MAX_CELLS)
      .describe(`The number of cells n, from 2 to ${MAX_CELLS}.`),
    head: z
      .int()
      .min(0)
      .max(MAX_CELLS - 1)
      .optional()
      .describe('The cell of the first key, from 0 to n − 1; 0 by default.'),
    keys: listField(
      z
        .array(Key)
        .max(MAX_CELLS - 1)
        .describe('The keys from the head to the tail, e.g. [15, 6, 9].'),
      'number',
    ),
  })
  .describe(
    'The starting queue: its size, the cell of its head, and its keys.',
  );

/** A queue kept in an array that wraps around, as in CLRS. */
export const queue = defineStructure<QueueState, QueueFrom, 'array'>({
  id: 'queue',
  title: { en: 'Queue', zh: '队列' },
  topic: 'lists',
  summary: {
    en: 'Enqueues keys at the tail and dequeues them from the head of a queue kept in an array that wraps around, first in, first out.',
    zh: '在用循环数组存放的队列中，从队尾入队、从队头出队，先进先出。',
  },
  name: 'Q',
  kind: 'array',
  from: From,
  examples: [
    {
      from: sample,
      ops: [
        { op: 'enqueue', key: 17 },
        { op: 'enqueue', key: 3 },
        { op: 'enqueue', key: 5 },
        { op: 'dequeue' },
        { op: 'dequeue' },
      ],
    },
  ],
  start(from) {
    const head = from.head ?? 0;
    if (head >= from.size)
      throw new RangeError(
        `head is ${head}, but the cells are 0 to ${from.size - 1}`,
      );
    if (from.keys.length > from.size - 1)
      throw new RangeError(
        `A queue of ${from.size} cells holds at most ${from.size - 1} keys, not ${from.keys.length}`,
      );
    return { size: from.size, head, keys: [...from.keys] };
  },
  describe: (s) => ({ size: s.size, head: s.head, keys: [...s.keys] }),
  declare: (s) => ({
    kind: 'array',
    initial: Array.from({ length: s.size }, (_, q) => {
      const k = (q - s.head + s.size) % s.size;
      return { id: `c${q}`, value: k < s.keys.length ? s.keys[k]! : '' };
    }),
  }),
  clear() {
    // head and tail are part of the drawing, and stay.
  },
  operations: [
    op({
      name: 'enqueue',
      title: { en: 'enqueue', zh: '入队' },
      summary: {
        en: 'Stores a key at the tail of the queue, and moves the tail one cell on, wrapping around.',
        zh: '把一个关键字存到队尾，tail 向后移一格，到末尾时绕回开头。',
      },
      args: { key: Key.describe('The key to enqueue.') },
      examples: [{ from: sample, key: 17 }],
      code: ENQUEUE,
      titleOf: ({ key }) => ({ en: `enqueue ${key}`, zh: `入队 ${key}` }),
      apply: (s, { key }, trace, on) => enqueue(s, key, trace, on),
    }),
    op({
      name: 'dequeue',
      title: { en: 'dequeue', zh: '出队' },
      summary: {
        en: 'Takes the key at the head of the queue, and moves the head one cell on, wrapping around.',
        zh: '取出队头的关键字，head 向后移一格，到末尾时绕回开头。',
      },
      args: {},
      examples: [{ from: sample }],
      code: DEQUEUE,
      titleOf: () => ({ en: 'dequeue', zh: '出队' }),
      apply: (s, _, trace, on) => dequeue(s, trace, on),
    }),
  ],
});
