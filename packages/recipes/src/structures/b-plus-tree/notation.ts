/**
 * Input of `b-plus-tree` (ADR 0046): the minimum degree `t`, and keys
 * inserted one by one (`[10, 20, 30]` or `"10 20 30"`) or a tree in the
 * notation `[30] ([10 20] [30 40])`. Keys are distinct safe integers, and
 * `-0` is read as `0`. Text is at most `MAX_TEXT` characters and arrays at
 * most `MAX_SIZE` keys, checked before any element is read.
 */
import { z } from 'zod';

import { NotationError, parseIn, quoted } from '../../notation/error.ts';
import { numberAt, tokenAt } from '../../notation/list.ts';
import { MAX_SIZE } from '../../structure.ts';
import type { NodeShape } from './model.ts';

/** Most characters a key list or tree in text may have. */
export const MAX_TEXT = 4096;

export const KEYS_FORM =
  'integers separated by spaces or commas, optionally in brackets, e.g. "10 20 30" or "[10, 20, 30]"';

export const TREE_FORM =
  'nodes as integer keys in brackets, each followed by its children in parentheses, e.g. "[30] ([10 20] [30 40])"';

/** A safe integer key, from `Number.MIN_SAFE_INTEGER` to `Number.MAX_SAFE_INTEGER`. */
export const SafeKey = z.int();

/** A safe integer with `-0` read as `0`; throws a RangeError naming it. */
export function safeKey(value: number, label = 'A key'): number {
  if (!Number.isSafeInteger(value))
    throw new RangeError(
      `${label} must be a safe integer, from ${Number.MIN_SAFE_INTEGER} to ${Number.MAX_SAFE_INTEGER}, not ${value}`,
    );
  return value === 0 ? 0 : value;
}

/** A token as a safe integer, or a NotationError at it. */
function integerAt(token: string, at: number): number {
  const n = numberAt(token, at, 'an integer key');
  if (token.includes('.') || !Number.isInteger(n))
    throw new NotationError(
      `Expected an integer key, not ${quoted(token)}`,
      at,
    );
  if (!Number.isSafeInteger(n))
    throw new NotationError(
      `The key ${quoted(token)} is outside the safe integer range, ${Number.MIN_SAFE_INTEGER} to ${Number.MAX_SAFE_INTEGER}`,
      at,
    );
  return n === 0 ? 0 : n;
}

function checkLength(text: string, what: string): void {
  if (text.length > MAX_TEXT)
    throw new NotationError(
      `${what} must be at most ${MAX_TEXT} characters`,
      MAX_TEXT,
    );
}

const SPACE = /\s/;
const SEPARATOR = /[\s,]/;
const TOKEN_END = /[\s,[\]()]/;

/** The keys `text` lists, at most `MAX_SIZE`; throws a NotationError. */
export function parseKeys(text: string): number[] {
  checkLength(text, 'A key list');
  const n = text.length;
  let i = 0;
  while (i < n && SPACE.test(text[i]!)) i++;
  const bracketed = text[i] === '[';
  if (bracketed) i++;
  const keys: number[] = [];
  for (;;) {
    while (i < n && SEPARATOR.test(text[i]!)) i++;
    if (i >= n) {
      if (bracketed) throw new NotationError('A bracket is not closed', n);
      return keys;
    }
    if (text[i] === ']') {
      if (!bracketed)
        throw new NotationError('Unexpected "]": the list has no "["', i);
      let k = i + 1;
      while (k < n && SPACE.test(text[k]!)) k++;
      if (k < n)
        throw new NotationError(
          `Unexpected ${quoted(tokenAt(text, k))} after the list`,
          k,
        );
      return keys;
    }
    if (keys.length >= MAX_SIZE)
      throw new NotationError(`A tree holds at most ${MAX_SIZE} keys`, i);
    const start = i;
    while (i < n && !TOKEN_END.test(text[i]!)) i++;
    if (i === start)
      throw new NotationError(`Unexpected ${quoted(text[i]!)}`, start);
    keys.push(integerAt(text.slice(start, i), start));
  }
}

/** The tree `text` writes; throws a NotationError at a bad token. */
export function parseTree(text: string): NodeShape {
  checkLength(text, 'A tree');
  let at = 0;
  let count = 0;
  const skip = () => {
    while (at < text.length && SEPARATOR.test(text[at]!)) at++;
  };
  const node = (depth: number): NodeShape => {
    if (depth > 32) throw new NotationError('Brackets nest too deep', at);
    skip();
    if (text[at] !== '[')
      throw new NotationError(
        at >= text.length
          ? 'Expected a node in brackets'
          : `Expected a node in brackets, not ${quoted(text[at]!)}`,
        at,
      );
    const close = text.indexOf(']', at);
    if (close < 0) throw new NotationError('A bracket is not closed', at);
    const keys: number[] = [];
    for (const m of text.slice(at + 1, close).matchAll(/[^\s,]+/g)) {
      const where = at + 1 + m.index;
      if (/[[()]/.test(m[0]))
        throw new NotationError(`Unexpected ${quoted(m[0])} in a node`, where);
      if (++count > 2 * MAX_SIZE)
        throw new NotationError(`A tree holds at most ${MAX_SIZE} keys`, where);
      keys.push(integerAt(m[0], where));
    }
    at = close + 1;
    skip();
    const children: NodeShape[] = [];
    if (text[at] === '(') {
      at++;
      for (skip(); text[at] !== ')'; skip()) {
        if (at >= text.length)
          throw new NotationError('A parenthesis is not closed', at);
        children.push(node(depth + 1));
      }
      at++;
    }
    return children.length === 0 ? { keys } : { keys, children };
  };
  const tree = node(0);
  skip();
  if (at < text.length)
    throw new NotationError(`Unexpected ${quoted(text.slice(at, at + 8))}`, at);
  return tree;
}

/**
 * Wraps an array schema with an O(1) length check, so an oversized array
 * is refused before any element is read; JSON Schema keeps `items` and
 * `maxItems`.
 */
export function guardArray<T extends z.ZodType>(
  schema: z.ZodArray<T>,
  message: string,
): z.ZodArray<T> {
  const run = schema._zod.run.bind(schema._zod);
  schema._zod.run = (payload, ctx) => {
    const value: unknown = payload.value;
    if (!Array.isArray(value)) {
      payload.issues.push({
        code: 'invalid_type',
        expected: 'array',
        input: value,
        path: [],
      });
      return payload;
    }
    if (value.length > MAX_SIZE) {
      payload.issues.push({ code: 'custom', input: value, path: [], message });
      return payload;
    }
    return run(payload, ctx);
  };
  return schema;
}

/**
 * Wraps a string schema so a value of another type fails with one
 * `invalid_type` issue, without its length being read; JSON Schema keeps
 * `maxLength`.
 */
export function guardString(schema: z.ZodString): z.ZodString {
  const run = schema._zod.run.bind(schema._zod);
  schema._zod.run = (payload, ctx) => {
    if (typeof payload.value !== 'string') {
      payload.issues.push({
        code: 'invalid_type',
        expected: 'string',
        input: payload.value,
        path: [],
      });
      return payload;
    }
    return run(payload, ctx);
  };
  return schema;
}

const TOO_MANY = `A tree holds at most ${MAX_SIZE} keys`;

/** A string of at most `MAX_TEXT` characters, saying so when longer. */
export const textOf = (what: string): z.ZodString =>
  guardString(
    z.string().max(MAX_TEXT, `${what} must be at most ${MAX_TEXT} characters`),
  );

/** Keys as an array: at most `MAX_SIZE` safe integers, `-0` read as `0`. */
export const KeyArray = guardArray(
  z
    .array(SafeKey)
    .max(MAX_SIZE, TOO_MANY)
    .describe(`Distinct safe integer keys, at most ${MAX_SIZE}.`),
  TOO_MANY,
).transform((ks) => ks.map((k) => (k === 0 ? 0 : k)));

/** Keys inserted one by one, as an array or as text. */
export const Keys = z.union([
  textOf('A key list')
    .transform((s, ctx) => parseIn(s, ctx, parseKeys, `Write ${KEYS_FORM}.`))
    .describe(`Keys as text: ${KEYS_FORM}.`),
  KeyArray,
]);

/** A tree in the notation, checked as text here and as a B+ tree at start. */
export const TreeText = textOf('A tree')
  .superRefine((s, ctx) => {
    parseIn(s, ctx, parseTree, `Write ${TREE_FORM}.`);
  })
  .describe(`A B+ tree: ${TREE_FORM}.`);
