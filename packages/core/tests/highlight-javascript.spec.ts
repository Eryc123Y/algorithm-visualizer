import { expect, it } from 'vitest';
import { tokenizeJavaScript } from '../src/highlight/javascript.ts';
import { checkScanner, marked } from './scanner.ts';
checkScanner('javascript', tokenizeJavaScript, 'js');
it('keeps interpolation opaque and recognises whole names', () => {
  expect(
    marked(
      'const $let = `a\\`\n${x}//`; cache.delete(key) / $f (undefined); 1_000n 0b11n 0o7 0xffn .3e+2',
      'javascript',
    ),
  ).toEqual([
    'keyword:const',
    'string:`a\\`',
    'string:${x}//`',
    'function:delete',
    'function:$f',
    'builtin:undefined',
    'number:1_000n',
    'number:0b11n',
    'number:0o7',
    'number:0xffn',
    'number:.3e+2',
  ]);
});
