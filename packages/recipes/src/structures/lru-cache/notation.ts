/**
 * Input schemas and bounded notation parsing for `lru-cache`: enforces safe
 * integers for capacity, keys, and values, O(1) rejection of oversized entry
 * arrays before reading elements, raw string length limits (`MAX_TEXT`), and
 * full Draft 2020-12 JSON Schema fidelity.
 */
import { z } from 'zod';

import { NotationError, parseIn, quoted } from '../../notation/error.ts';
import { numberAt, tokenAt } from '../../notation/list.ts';
import { MAX_SIZE } from '../../structure.ts';

/** Maximum cache capacity supported by `lru-cache`. */
export const MAX_CAPACITY = MAX_SIZE;

/** Maximum raw character length accepted for text entry-list notation. */
export const MAX_TEXT = 4096;

export const ENTRIES_FORM =
  'key:value pairs separated by commas or spaces, optionally in brackets, e.g. "3:30, 2:20, 1:10" or "[3:30, 2:20]"';

/** Safe integer schema (`Number.MIN_SAFE_INTEGER..Number.MAX_SAFE_INTEGER`). */
export const SafeInt = z.int();

/** Asserts that `value` is a safe integer, throwing `RangeError` otherwise. */
export function assertSafeInt(value: number, label = 'Value'): number {
  if (!Number.isSafeInteger(value))
    throw new RangeError(`${label} must be a safe integer, not ${value}`);
  return value === 0 ? 0 : value;
}

export interface CacheEntry {
  readonly key: number;
  readonly value: number;
}

export interface LruCacheFrom {
  readonly capacity: number;
  readonly entries: readonly CacheEntry[];
}

export const EntrySchema = z
  .strictObject({
    key: SafeInt.describe('Safe integer key.'),
    value: SafeInt.describe('Safe integer value.'),
  })
  .describe('A cached key-value pair.');

const SPACE = /\s/;
const SEPARATOR = /[\s,]/;
const TOKEN_END = /[\s,[\]]/;

function safeIntPart(token: string, at: number, role: string): number {
  const n = numberAt(token, at, `a ${role} integer`);
  if (token.includes('.') || !Number.isInteger(n))
    throw new NotationError(
      `Expected an integer for ${role}, not ${quoted(token)}`,
      at,
    );
  if (!Number.isSafeInteger(n))
    throw new NotationError(
      `Integer ${quoted(token)} for ${role} is outside the safe integer range`,
      at,
    );
  return n === 0 ? 0 : n;
}

/**
 * Parses a bounded text list of `key:value` integer pairs, enforcing raw
 * character length (`MAX_TEXT`) and entry count (`0..maxEntries`) during
 * scanning so oversized inputs reject immediately.
 */
export function parseCacheEntries(
  text: string,
  maxEntries = MAX_CAPACITY,
): CacheEntry[] {
  if (text.length > MAX_TEXT)
    throw new NotationError(
      `Entry list notation must be at most ${MAX_TEXT} characters`,
      MAX_TEXT,
    );
  const n = text.length;
  let i = 0;
  while (i < n && SPACE.test(text[i]!)) i++;
  const bracketed = text[i] === '[';
  if (bracketed) i++;
  const items: CacheEntry[] = [];
  for (;;) {
    while (i < n && SEPARATOR.test(text[i]!)) i++;
    if (i >= n) {
      if (bracketed)
        throw new NotationError('Expected "]" to end the entry list', n);
      break;
    }
    if (text[i] === ']') {
      if (!bracketed)
        throw new NotationError('Unexpected "]": the entry list has no "["', i);
      let k = i + 1;
      while (k < n && SPACE.test(text[k]!)) k++;
      if (k < n)
        throw new NotationError(
          `Expected the end of the entry list after "]", not ${quoted(tokenAt(text, k))}`,
          k,
        );
      break;
    }
    if (text[i] === '[')
      throw new NotationError('Unexpected "[": entries cannot be lists', i);
    const start = i;
    if (items.length >= maxEntries)
      throw new NotationError(
        `An LRU cache holds at most ${maxEntries} entries`,
        start,
      );
    while (i < n && !TOKEN_END.test(text[i]!)) i++;
    const token = text.slice(start, i);
    const colon = token.indexOf(':');
    if (colon <= 0 || colon === token.length - 1)
      throw new NotationError(
        `Expected a key:value pair, not ${quoted(token)}`,
        start,
      );
    if (token.indexOf(':', colon + 1) >= 0)
      throw new NotationError(
        `Expected a single ":" in key:value pair, not ${quoted(token)}`,
        start + token.indexOf(':', colon + 1),
      );
    const key = safeIntPart(token.slice(0, colon), start, 'key');
    const value = safeIntPart(
      token.slice(colon + 1),
      start + colon + 1,
      'value',
    );
    items.push({ key, value });
  }
  return items;
}

/**
 * Wraps a bounded `z.array(EntrySchema).max(maxSize)` with an O(1) length
 * pre-check in `_zod.run` so oversized arrays reject immediately without
 * reading any element, while preserving Draft 2020-12 JSON Schema `items` and
 * `maxItems`.
 */
export function guardBoundedEntryArray<T extends z.ZodType>(
  schema: z.ZodArray<T>,
  maxSize = MAX_CAPACITY,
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
        message: `An LRU cache holds at most ${maxSize} entries`,
      });
      return payload;
    }
    return originalRun(payload, ctx);
  };
  return schema;
}

/**
 * Guards a bounded `z.string().max(MAX_TEXT)` so non-string union candidates
 * (such as oversized arrays) fail with only `invalid_type` instead of checking
 * `.length`, while preserving `maxLength` in JSON Schema.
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

const entriesArraySchema = guardBoundedEntryArray(
  z
    .array(EntrySchema)
    .max(MAX_CAPACITY, `An LRU cache holds at most ${MAX_CAPACITY} entries`)
    .describe(
      `Initial entries ordered from most to least recently used, at most ${MAX_CAPACITY}, e.g. [{ key: 3, value: 30 }, { key: 2, value: 20 }].`,
    ),
  MAX_CAPACITY,
);

const entriesTextSchema = guardBoundedString(
  z
    .string()
    .max(
      MAX_TEXT,
      `Entry list notation must be at most ${MAX_TEXT} characters`,
    ),
)
  .transform((s, ctx) =>
    parseIn(
      s,
      ctx,
      (t) => parseCacheEntries(t, MAX_CAPACITY),
      `Write ${ENTRIES_FORM}.`,
    ),
  )
  .describe(`Initial entries as text: ${ENTRIES_FORM}.`);

const EntriesField = z.union([entriesTextSchema, entriesArraySchema]);

/**
 * Starting state schema for `lru-cache`: positive bounded capacity and unique
 * initial entries ordered from most recently used (front) to least recently
 * used (back).
 */
export const LruCacheFromSchema: z.ZodType<LruCacheFrom, unknown> = z
  .strictObject({
    capacity: z
      .int()
      .min(1, 'Cache capacity must be at least 1')
      .max(MAX_CAPACITY, `Cache capacity must be at most ${MAX_CAPACITY}`)
      .describe(
        `Maximum number of entries the cache holds, from 1 to ${MAX_CAPACITY}.`,
      ),
    entries: EntriesField.optional()
      .transform((v): readonly CacheEntry[] => v ?? [])
      .describe(
        `Initial entries ordered from most to least recently used (at most capacity), as [{ key, value }, ...] or ${ENTRIES_FORM}.`,
      ),
  })
  .superRefine(({ capacity, entries }, ctx) => {
    if (entries.length > capacity) {
      ctx.addIssue({
        code: 'custom',
        path: ['entries'],
        message: `Initial entries (${entries.length}) exceed cache capacity (${capacity})`,
      });
    }
    const seen = new Set<number>();
    for (let i = 0; i < entries.length; i++) {
      const k = entries[i]!.key;
      if (seen.has(k)) {
        ctx.addIssue({
          code: 'custom',
          path: ['entries', i, 'key'],
          message: `Duplicate key ${k} in initial entries; keys in an LRU cache must be unique`,
        });
        break;
      }
      seen.add(k);
    }
  })
  .describe(
    'The starting LRU cache: its capacity and initial entries ordered from most to least recently used.',
  );
