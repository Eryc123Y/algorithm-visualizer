import { expect, it } from 'vitest';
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
