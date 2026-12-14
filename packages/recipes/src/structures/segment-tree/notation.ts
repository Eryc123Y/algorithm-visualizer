/**
 * Bounded safe-integer list parsing, checked safe-integer arithmetic, and Zod
 * array guards shared by segment-tree and fenwick-tree inputs: enforces raw
 * text length (`MAX_TEXT`), element count (`1..MAX_SIZE`), safe-integer bounds,
 * and O(1) rejection of oversized arrays before iterating elements.
 */
import { z } from 'zod';

import { NotationError, parseIn, quoted } from '../../notation/error.ts';
import { numberAt, tokenAt } from '../../notation/list.ts';
import { MAX_SIZE } from '../../structure.ts';

export const LIST_FORM =
  'integers separated by commas or spaces, optionally in brackets, e.g. "2 5 1 4 9 3" or "[2, 5, 1, 4, 9, 3]"';

export const MAX_TEXT = 4096;

/** Safe integer schema (`Number.MIN_SAFE_INTEGER..Number.MAX_SAFE_INTEGER`). */
export const SafeInt = z.int();

/** Asserts that `value` is a safe integer, throwing `RangeError` otherwise. */
export function assertSafeInt(value: number, label = 'Value'): number {
  if (!Number.isSafeInteger(value))
    throw new RangeError(`${label} must be a safe integer, not ${value}`);
  return value;
}

/** Exact safe-integer addition; throws `RangeError` on unsafe inputs or overflow. */
export function checkedAdd(a: number, b: number): number {
  assertSafeInt(a, 'Operand');
  assertSafeInt(b, 'Operand');
  const sum = a + b;
  if (!Number.isSafeInteger(sum))
    throw new RangeError(
      `Sum exceeds safe integer range (${Number.MIN_SAFE_INTEGER} to ${Number.MAX_SAFE_INTEGER})`,
    );
  return sum;
}

/** Exact safe-integer subtraction; throws `RangeError` on unsafe inputs or overflow. */
export function checkedSub(a: number, b: number): number {
  assertSafeInt(a, 'Operand');
  assertSafeInt(b, 'Operand');
  const diff = a - b;
  if (!Number.isSafeInteger(diff))
    throw new RangeError(
      `Difference exceeds safe integer range (${Number.MIN_SAFE_INTEGER} to ${Number.MAX_SAFE_INTEGER})`,
    );
  return diff;
}

const SPACE = /\s/;
const SEPARATOR = /[\s,]/;
const TOKEN_END = /[\s,[\]]/;

function safeIntAt(token: string, at: number): number {
  const n = numberAt(token, at, 'an integer');
  if (token.includes('.') || !Number.isInteger(n))
    throw new NotationError(`Expected an integer, not ${quoted(token)}`, at);
  if (!Number.isSafeInteger(n))
    throw new NotationError(
      `Integer ${quoted(token)} is outside the safe integer range`,
      at,
    );
  return n === 0 ? 0 : n;
}

/**
 * Parses a bounded list of safe integers, enforcing raw length (`MAX_TEXT`)
 * and element count (`1..maxSize`) while scanning so oversized strings reject
 * immediately without scanning trailing tokens.
 */
export function parseBoundedNumbers(
  text: string,
  structureLabel: string,
  maxSize = MAX_SIZE,
): number[] {
  if (text.length > MAX_TEXT)
    throw new NotationError(
      `List notation must be at most ${MAX_TEXT} characters`,
      MAX_TEXT,
    );
  const n = text.length;
  let i = 0;
  while (i < n && SPACE.test(text[i]!)) i++;
  const bracketed = text[i] === '[';
  if (bracketed) i++;
  const items: number[] = [];
  for (;;) {
    while (i < n && SEPARATOR.test(text[i]!)) i++;
    if (i >= n) {
      if (bracketed) throw new NotationError('Expected "]" to end the list', n);
      break;
    }
    if (text[i] === ']') {
      if (!bracketed)
        throw new NotationError('Unexpected "]": the list has no "["', i);
      let k = i + 1;
      while (k < n && SPACE.test(text[k]!)) k++;
      if (k < n)
        throw new NotationError(
          `Expected the end of the list after "]", not ${quoted(tokenAt(text, k))}`,
          k,
        );
      break;
    }
    if (text[i] === '[')
      throw new NotationError('Unexpected "[": items cannot be lists', i);
    const start = i;
    if (items.length >= maxSize)
      throw new NotationError(
        `${structureLabel} holds at most ${maxSize} values`,
        start,
      );
    while (i < n && !TOKEN_END.test(text[i]!)) i++;
    const token = text.slice(start, i);
    items.push(safeIntAt(token, start));
  }
  if (items.length === 0)
    throw new NotationError(`${structureLabel} needs at least 1 value`, 0);
  return items;
}

/**
 * Wraps a bounded `z.array(SafeInt).min(1).max(maxSize)` schema with an
 * O(1) length pre-check in `_zod.run` so oversized arrays reject immediately
 * without reading any element, while preserving full Draft 2020-12 JSON Schema
 * `items`, `minItems`, and `maxItems`.
 */
export function guardBoundedNumberArray<T extends z.ZodType>(
  schema: z.ZodArray<T>,
  structureLabel: string,
  maxSize = MAX_SIZE,
): z.ZodArray<T> {
  const originalRun = schema._zod.run.bind(schema._zod);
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
    if (value.length > maxSize) {
      payload.issues.push({
        code: 'custom',
        input: value,
        path: [],
        message: `${structureLabel} holds at most ${maxSize} values`,
      });
      return payload;
    }
    if (value.length < 1) {
      payload.issues.push({
        code: 'custom',
        input: value,
        path: [],
        message: `${structureLabel} needs at least 1 value`,
      });
      return payload;
    }
    return originalRun(payload, ctx);
  };
  return schema;
}

/**
 * Guards a bounded `z.string().max(MAX_TEXT)` so non-string union candidates
 * (such as oversized arrays) fail with only `invalid_type` instead of also
 * running `.max()` against `.length`, while preserving `maxLength` in JSON
 * Schema.
 */
function guardBoundedString(schema: z.ZodString): z.ZodString {
  const originalRun = schema._zod.run.bind(schema._zod);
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
    return originalRun(payload, ctx);
  };
  return schema;
}

/**
 * Schema accepting either a bounded list notation string or a bounded JSON
 * array of `1..maxSize` safe integers.
 */
export function boundedNumberListSchema(
  structureLabel: string,
  arrayDescription: string,
  maxSize = MAX_SIZE,
): z.ZodType<readonly number[], unknown> {
  const arraySchema = guardBoundedNumberArray(
    z
      .array(SafeInt)
      .min(1, `${structureLabel} needs at least 1 value`)
      .max(maxSize, `${structureLabel} holds at most ${maxSize} values`)
      .describe(arrayDescription),
    structureLabel,
    maxSize,
  );
  const textSchema = guardBoundedString(
    z
      .string()
      .max(MAX_TEXT, `List notation must be at most ${MAX_TEXT} characters`),
  )
    .transform((s, ctx) =>
      parseIn(
        s,
        ctx,
        (t) => parseBoundedNumbers(t, structureLabel, maxSize),
        `Write ${LIST_FORM}.`,
      ),
    )
    .describe(`The list as text: ${LIST_FORM}.`);
  return z.union([textSchema, arraySchema]);
}
