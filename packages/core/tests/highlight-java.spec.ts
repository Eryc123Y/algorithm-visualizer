import { expect, it } from 'vitest';
import { tokenizeJava } from '../src/highlight/java.ts';
import { checkScanner, marked } from './scanner.ts';
checkScanner('java', tokenizeJava, 'java');
it('recognises annotations and Java literals', () => {
  expect(
    marked(
      '@Override final boolean ok = true; long v = 0xFFL; 07 0b10_01 .5d 0x1.ap-2F 2_000e4',
      'java',
    ),
  ).toEqual([
    'builtin:@Override',
    'keyword:final',
    'keyword:boolean',
    'keyword:true',
    'keyword:long',
    'number:0xFFL',
    'number:07',
    'number:0b10_01',
    'number:.5d',
    'number:0x1.ap-2F',
    'number:2_000e4',
  ]);
});
