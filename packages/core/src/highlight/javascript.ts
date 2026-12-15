import { family } from './family.ts';
export const tokenizeJavaScript = family(
  'javascript',
  'async await debugger delete export extends finally function import in instanceof let null of static super typeof var with yield',
  'undefined NaN Infinity Array Map Set Object Math Number String Boolean BigInt console JSON',
);
