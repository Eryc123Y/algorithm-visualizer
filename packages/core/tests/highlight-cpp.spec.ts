import { expect, it } from 'vitest';
import { hasCode, highlightCode } from '../src/index.ts';
import { tokenizeCpp } from '../src/highlight/cpp.ts';
import { checkScanner, marked } from './scanner.ts';
checkScanner('cpp', tokenizeCpp, 'c++');
it('handles directives, continuations, separators and member calls', () => {
  expect(
    marked(
      '  #include <vector>\r\n#define X \\\r\n #x\nint f(size_t i) { a->delete(i); }',
      'cpp',
    ),
  ).toEqual([
    'keyword:#include',
    'string:<vector>',
    'keyword:#define',
    'keyword:int',
    'function:f',
    'builtin:size_t',
    'function:delete',
  ]);
  expect(
    marked(
      "0b1'0u 07LL 0xffULL 0x1.fp+2 1'000.2e-3f 1'x' R\"tag(a\"b)tag\"",
      'cpp',
    ),
  ).toEqual([
    "number:0b1'0u",
    'number:07LL',
    'number:0xffULL',
    'number:0x1.fp+2',
    "number:1'000.2e-3f",
    'number:1',
    "string:'x'",
    'string:R"tag(a"b)tag"',
  ]);
});

it('keeps invalid radix separators out of numbers and splices comment lines', () => {
  expect(marked("0b1'2' 07'8' 0xf'g' // one\\\r\ntwo\nint", 'cpp')).toEqual([
    'number:0b1',
    "string:'2'",
    'number:07',
    "string:'8'",
    'number:0xf',
    "string:'g'",
    'comment:// one\\',
    'comment:two',
    'keyword:int',
  ]);
});

it.each(["07'8.5", "0'9e2", "00'9E-2", "07'8e+3", '0755', "07'55"])(
  'keeps %s whole before a block comment',
  (literal) => {
    const source = 'double v = ' + literal + '; /*\nnote\n*/ int x = 1;';
    const tokens = tokenizeCpp(source);
    expect(tokens.map((t) => t.text).join('')).toBe(source);
    expect(
      tokens.filter((t) => t.kind === 'number').map((t) => t.text),
    ).toEqual([literal, '1']);
    expect(highlightCode(source, 'cpp').map(hasCode)).toEqual([
      true,
      false,
      true,
    ]);
  },
);
it('does not treat incomplete exponents as floating point', () => {
  expect(marked("07'8e+'", 'cpp')).toEqual(['number:07', "string:'8e+'"]);
});

it('consumes a long ambiguous integer run without rescanning suffixes', () => {
  const source = "07'8'".repeat(20000);
  const tokens = tokenizeCpp(source);
  expect(tokens.map((t) => t.text).join('')).toBe(source);
  expect(tokens).toHaveLength(40000);
});
