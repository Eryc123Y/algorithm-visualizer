/**
 * Input notation and Zod schemas for `skip-list` (ADR 0047):
 * - keys as `[30, 10, 50]` or `"30 10 50"`
 * - towers as `[[10, 2], [30, 1]]` or `"10:2 30:1"`
 * - object `{ maxLevel?, keys?, towers? }` with at most one of `keys` and `towers`
 *
 * All arrays are guarded in O(1) before reading any element (`guardArray`),
 * and all text is bounded to `MAX_TEXT` (4096) characters (`textOf`).
 */
import { z } from 'zod';

import { NotationError, parseIn, quoted } from '../../notation/error.ts';
import { numberAt, tokenAt } from '../../notation/list.ts';
import { MAX_SIZE } from '../../structure.ts';
import {
  guardArray,
  MAX_TEXT,
  SafeKey,
  textOf,
} from '../b-plus-tree/notation.ts';
import { DEFAULT_MAX_LEVEL, MAX_LEVEL } from './model.ts';

export { MAX_TEXT as SKIP_LIST_MAX_TEXT };

export const KEYS_FORM =
  'integers separated by spaces or commas, optionally in brackets, e.g. "30 10 50" or "[30, 10, 50]"';

export const TOWERS_FORM =
  'key:height pairs separated by spaces or commas, optionally in brackets, e.g. "10:2 30:1"';

const SPACE = /\s/;
const SEPARATOR = /[\s,]/;
const TOKEN_END = /[\s,[\]]/;

function integerAt(token: string, at: number, what: string): number {
  const n = numberAt(token, at, what);
  if (token.includes('.') || !Number.isInteger(n))
    throw new NotationError(`Expected ${what}, not ${quoted(token)}`, at);
  if (!Number.isSafeInteger(n))
    throw new NotationError(
      `The integer ${quoted(token)} is outside the safe integer range, ${Number.MIN_SAFE_INTEGER} to ${Number.MAX_SAFE_INTEGER}`,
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

/** Splits an optional bracketed whitespace/comma-separated token list. */
function tokenizeList(
  text: string,
  what: string,
): { readonly token: string; readonly at: number }[] {
  checkLength(text, what);
  const n = text.length;
  let i = 0;
  while (i < n && SPACE.test(text[i]!)) i++;
  const bracketed = text[i] === '[';
  if (bracketed) i++;
  const tokens: { readonly token: string; readonly at: number }[] = [];
  for (;;) {
    while (i < n && SEPARATOR.test(text[i]!)) i++;
    if (i >= n) {
      if (bracketed) throw new NotationError('A bracket is not closed', n);
      return tokens;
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
      return tokens;
    }
    if (tokens.length >= MAX_SIZE)
      throw new NotationError(`A skip list holds at most ${MAX_SIZE} keys`, i);
    const start = i;
    while (i < n && !TOKEN_END.test(text[i]!)) i++;
    if (i === start)
      throw new NotationError(`Unexpected ${quoted(text[i]!)}`, start);
    tokens.push({ token: text.slice(start, i), at: start });
  }
}

/** Parses a key list in text, at most `MAX_SIZE` keys. */
export function parseSkipListKeys(text: string): number[] {
  return tokenizeList(text, 'A key list').map(({ token, at }) =>
    integerAt(token, at, 'an integer key'),
  );
}

/** Parses `key:height` pairs in text, at most `MAX_SIZE` pairs. */
export function parseTowers(text: string): [number, number][] {
  return tokenizeList(text, 'A tower list').map(({ token, at }) => {
    const colon = token.indexOf(':');
    if (
      colon <= 0 ||
      colon !== token.lastIndexOf(':') ||
      colon === token.length - 1
    )
      throw new NotationError(
        `Expected a key:height pair, not ${quoted(token)}`,
        at,
      );
    const key = integerAt(token.slice(0, colon), at, 'an integer key');
    const height = integerAt(
      token.slice(colon + 1),
      at + colon + 1,
      'a tower height',
    );
    return [key, height];
  });
}

/** A described starting skip list. */
export interface SkipListDescribed {
  readonly maxLevel: number;
  readonly keys?: readonly number[];
  readonly towers?: readonly (readonly [number, number])[];
}

/** Any accepted `from` input for `skip-list`. */
export type SkipListFrom =
  | readonly number[]
  | readonly (readonly [number, number])[]
  | string
  | SkipListDescribed;

const TOO_MANY = `A skip list holds at most ${MAX_SIZE} keys`;

const TowerHeight = z
  .int()
  .min(1)
  .max(MAX_LEVEL)
  .describe(`Tower height, an integer from 1 to ${MAX_LEVEL}.`);

const TowerPair = z
  .tuple([SafeKey, TowerHeight])
  .describe('A [key, height] pair.');

const makeKeyArray = () =>
  guardArray(
    z
      .array(SafeKey)
      .max(MAX_SIZE, TOO_MANY)
      .describe(`Distinct safe integer keys, at most ${MAX_SIZE}.`),
    TOO_MANY,
  ).transform((ks) => ks.map((k) => (k === 0 ? 0 : k)));

const makeTowerArray = () =>
  guardArray(
    z
      .array(TowerPair)
      .max(MAX_SIZE, TOO_MANY)
      .describe(`Distinct [key, height] pairs, at most ${MAX_SIZE}.`),
    TOO_MANY,
  ).transform((ts) =>
    ts.map(([k, h]): [number, number] => [k === 0 ? 0 : k, h]),
  );

const KeysField = z.union([
  textOf('A key list')
    .transform((s, ctx) =>
      parseIn(s, ctx, parseSkipListKeys, `Write ${KEYS_FORM}.`),
    )
    .describe(`Keys as text: ${KEYS_FORM}.`),
  makeKeyArray(),
]);

const TowersField = z.union([
  textOf('A tower list')
    .transform((s, ctx) =>
      parseIn(s, ctx, parseTowers, `Write ${TOWERS_FORM}.`),
    )
    .describe(`Towers as text: ${TOWERS_FORM}.`),
  makeTowerArray(),
]);

export const SkipListFromSchema = z
  .union([
    textOf('A skip list')
      .transform((s, ctx): SkipListFrom => {
        if (s.includes(':'))
          return {
            maxLevel: DEFAULT_MAX_LEVEL,
            towers: parseIn(s, ctx, parseTowers, `Write ${TOWERS_FORM}.`),
          };
        return {
          maxLevel: DEFAULT_MAX_LEVEL,
          keys: parseIn(s, ctx, parseSkipListKeys, `Write ${KEYS_FORM}.`),
        };
      })
      .describe(`Keys as text (${KEYS_FORM}) or towers (${TOWERS_FORM}).`),
    makeKeyArray().transform((keys): SkipListFrom => ({
      maxLevel: DEFAULT_MAX_LEVEL,
      keys,
    })),
    makeTowerArray().transform((towers): SkipListFrom => ({
      maxLevel: DEFAULT_MAX_LEVEL,
      towers,
    })),
    z.strictObject({
      maxLevel: z
        .int()
        .min(1)
        .max(MAX_LEVEL)
        .default(DEFAULT_MAX_LEVEL)
        .describe(
          `Maximum number of levels, from 1 to ${MAX_LEVEL} (default ${DEFAULT_MAX_LEVEL}).`,
        ),
      keys: KeysField.optional().describe(
        `Keys inserted with default heights: ${KEYS_FORM}.`,
      ),
      towers: TowersField.optional().describe(
        `Explicit [key, height] towers: ${TOWERS_FORM}.`,
      ),
    }),
  ])
  .describe(
    `The starting skip list: distinct safe integer keys (${KEYS_FORM}), towers (${TOWERS_FORM}), or { "maxLevel"?, "keys"? | "towers"? }. \`after\` is { "maxLevel", "towers" }.`,
  ) as unknown as z.ZodType<SkipListFrom, unknown>;

/** Normalizes any `SkipListFrom` into `{ maxLevel, keys?, towers? }`. */
export function described(from: SkipListFrom): SkipListDescribed {
  if (typeof from === 'string')
    return from.includes(':')
      ? { maxLevel: DEFAULT_MAX_LEVEL, towers: parseTowers(from) }
      : { maxLevel: DEFAULT_MAX_LEVEL, keys: parseSkipListKeys(from) };
  if (Array.isArray(from)) {
    if (from.length > 0 && Array.isArray(from[0]))
      return {
        maxLevel: DEFAULT_MAX_LEVEL,
        towers: from as readonly (readonly [number, number])[],
      };
    return {
      maxLevel: DEFAULT_MAX_LEVEL,
      keys: from as readonly number[],
    };
  }
  const obj = from as Partial<SkipListDescribed>;
  return {
    maxLevel: obj.maxLevel ?? DEFAULT_MAX_LEVEL,
    ...(obj.keys === undefined ? {} : { keys: obj.keys }),
    ...(obj.towers === undefined ? {} : { towers: obj.towers }),
  };
}
