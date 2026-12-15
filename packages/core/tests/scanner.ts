import fc from 'fast-check';
import { it, expect } from 'vitest';
import { highlightCode, type Tokenizer } from '../src/index.ts';
import { RUNS } from './properties/random.ts';
export const marked = (code: string, language: string) =>
  highlightCode(code, language)
    .flat()
    .filter((t) => t.kind !== 'plain')
    .map((t) => t.kind + ':' + t.text);
export function checkScanner(language: string, scan: Tokenizer, alias: string) {
  it('preserves escapes and stops at comment and string boundaries', () => {
    const code =
      "if (f ('\\'')) /* a\r\nb */ return \"//\"; // end\n'open\n/* eof";
    expect(marked(code, language)).toEqual([
      'keyword:if',
      'function:f',
      "string:'\\''",
      'comment:/* a',
      'comment:b */',
      'keyword:return',
      'string:"//"',
      'comment:// end',
      "string:'open",
      'comment:/* eof',
    ]);
    expect(highlightCode(code, alias)).toEqual(highlightCode(code, language));
    expect(marked('return x.class; x.return();', language)).toEqual([
      'keyword:return',
      'function:return',
    ]);
    expect(marked(code, 'typescript')).toEqual([]);
  });
  it('consumes long adversarial runs', () => {
    for (const s of [
      '/*' + '*'.repeat(100000),
      'a '.repeat(20000),
      '"' + '\\'.repeat(99999),
      '1e+'.repeat(20000),
    ])
      expect(
        scan(s)
          .map((t) => t.text)
          .join(''),
      ).toBe(s);
  });
  it('is deterministic and lossless even for malformed input', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.string({ unit: 'binary' }),
          fc
            .array(
              fc.constantFrom(
                '/*',
                '*/',
                '\r\n',
                '\n',
                '\\',
                '"',
                "'",
                '`',
                '0x',
                '1',
                'e',
                '//',
                'if',
              ),
            )
            .map((a) => a.join('')),
        ),
        (s) => {
          const tokens = scan(s);
          expect(tokens.every((t) => t.text.length > 0)).toBe(true);
          expect(tokens.map((t) => t.text).join('')).toBe(s);
          expect(
            highlightCode(s, language)
              .map((l) => l.map((t) => t.text).join(''))
              .join('\n'),
          ).toBe(s.replaceAll('\r\n', '\n'));
          expect(scan(s)).toEqual(tokens);
        },
      ),
      { numRuns: RUNS },
    );
  });
}
