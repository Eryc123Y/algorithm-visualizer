/**
 * Deterministic serialization helpers for A2UI v1.0 streams (ADR 0051).
 *
 * Guarantees byte-for-byte reproducible JSON, JSONL, and UTF-8 SVG data URIs
 * across JavaScript runtimes (browsers, Node.js, Cloudflare Workers, QuickJS)
 * without using `Buffer`, `btoa`, or `Intl`.
 */
import type { A2uiMessage } from './protocol.ts';

/** Code-unit comparator avoiding `Intl` for QuickJS portability. */
const compareCodeUnits = (a: string, b: string): number =>
  a < b ? -1 : a > b ? 1 : 0;

/**
 * Recursively converts `value` into a canonical JSON-safe tree with plain
 * object keys sorted in code-unit order and `undefined` properties omitted.
 * Rejects non-finite numbers and cyclic references with `RangeError`.
 */
function canonicalize(value: unknown, seen: Set<object>): unknown {
  if (value === null || typeof value === 'boolean' || typeof value === 'string')
    return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value))
      throw new RangeError(
        `Cannot canonically serialize non-finite number ${String(value)}`,
      );
    // Normalize -0 to 0 for byte-identical serialization.
    return Object.is(value, -0) ? 0 : value;
  }
  if (typeof value !== 'object') {
    throw new TypeError(
      `Cannot canonically serialize value of type "${typeof value}"`,
    );
  }
  if (seen.has(value))
    throw new RangeError('Cannot canonically serialize cyclic object');
  seen.add(value);
  try {
    if (Array.isArray(value))
      return value.map((item) =>
        item === undefined ? null : canonicalize(item, seen),
      );
    const proto: unknown = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      throw new TypeError(
        'Cannot canonically serialize non-plain object instance',
      );
    }
    const out: Record<string, unknown> = Object.create(null) as Record<
      string,
      unknown
    >;
    const keys = Object.keys(value).sort(compareCodeUnits);
    for (const key of keys) {
      const entry = (value as Record<string, unknown>)[key];
      if (entry === undefined) continue;
      out[key] = canonicalize(entry, seen);
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

/** Serializes a value as deterministic canonical JSON with sorted object keys. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(canonicalize(value, new Set()));
}

/**
 * Serializes A2UI v1.0 messages as newline-delimited canonical JSON (JSONL).
 * Empty input returns an empty string.
 */
export function serializeA2uiJsonl(messages: readonly A2uiMessage[]): string {
  return messages.map((msg) => canonicalJson(msg)).join('\n');
}

/**
 * Encodes an SVG string as a deterministic UTF-8 percent-encoded data URI
 * (`data:image/svg+xml;charset=utf-8,...`) safe across all JS runtimes.
 * Replaces unpaired UTF-16 surrogates with U+FFFD (WHATWG USVString semantics)
 * while preserving valid surrogate pairs, avoiding `URIError` on arbitrary text.
 */
export function encodeSvgDataUri(svg: string): string {
  const wellFormed = svg.replace(
    /([\uD800-\uDBFF][\uDC00-\uDFFF])|[\uD800-\uDFFF]/g,
    (_match, pair: string | undefined) => pair ?? '\uFFFD',
  );
  // Encode RFC 3986 sub-delimiters that can confuse strict URI parsers too.
  const encoded = encodeURIComponent(wellFormed).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `data:image/svg+xml;charset=utf-8,${encoded}`;
}
