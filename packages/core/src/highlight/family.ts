import type { CodeToken, Tokenizer, TokenKind } from './index.ts';
import { matchAt, isLineBreak, lineEnd } from './python-strings.ts';

const common =
  'break case catch class const continue default do else false for if new return switch this throw true try void while ';
const typed =
  'abstract boolean byte char double enum extends final float implements import instanceof int interface long native null package private protected public short static super synchronized throws transient volatile ';

export function family(
  language: 'cpp' | 'java' | 'javascript',
  keywords: string,
  builtins: string,
): Tokenizer {
  const cpp = language === 'cpp';
  const js = language === 'javascript';
  const reserved = new Set(
    (common + (language === 'java' ? typed : '') + keywords).split(' '),
  );
  const known = new Set(builtins.split(' '));
  const identifier = cpp
    ? /[\p{ID_Start}_][\p{ID_Continue}_]*/uy
    : /[\p{ID_Start}_$][\p{ID_Continue}_$]*/uy;
  return (code) => {
    const tokens: CodeToken[] = [];
    let i = 0,
      plain = 0,
      first = true,
      member = false,
      include = false;
    // A leading zero only implies octal for integers. Remember the end of
    // a rejected decimal run so malformed inputs like 07'8'07'8'... cannot
    // make us rescan the same suffix for each new integer.
    let integerEnd = 0;
    function legacyOctal() {
      if (!cpp || code[i] !== '0' || !/[0-7']/.test(code.charAt(i + 1)))
        return false;
      if (i < integerEnd) return true;
      const end = i + matchAt(/0(?:'?\d)*/y, code, i)![0].length;
      if (code[end] === '.' || matchAt(/e[+-]?\d/iy, code, end)) return false;
      integerEnd = end;
      return true;
    }
    function take(kind: TokenKind, end: number) {
      if (kind !== 'plain') {
        if (plain < i)
          tokens.push({ kind: 'plain', text: code.slice(plain, i) });
        tokens.push({ kind, text: code.slice(i, end) });
        plain = end;
      }
      i = end;
      first = false;
      if (kind !== 'comment') member = false;
      include = false;
    }
    while (i < code.length) {
      const c = code[i]!;
      if (/\s/.test(c)) {
        if (isLineBreak(c)) {
          first = true;
          include = false;
        }
        i++;
        continue;
      }
      if (cpp && c === '\\' && isLineBreak(code[i + 1])) {
        i += code.startsWith('\\\r\n', i) ? 3 : 2;
        first = false;
        continue;
      }
      if (code.startsWith('//', i)) {
        let end = lineEnd(code, i + 2);
        while (cpp && end < code.length && code[end - 1] === '\\')
          end = lineEnd(code, end + (code.startsWith('\r\n', end) ? 2 : 1));
        take('comment', end);
        continue;
      }
      if (code.startsWith('/*', i)) {
        const end = code.indexOf('*/', i + 2);
        take('comment', end < 0 ? code.length : end + 2);
        continue;
      }
      if (cpp && first && c === '#') {
        const directive = matchAt(/#[ \t]*\w*/y, code, i)![0];
        take('keyword', i + directive.length);
        include = /^#[ \t]*include$/.test(directive);
        continue;
      }
      const raw =
        cpp && matchAt(/(?:u8|[uUL])?R"([^\s()\\]{0,16})\(/y, code, i);
      if (raw) {
        const close = ')' + raw[1]! + '"';
        const end = code.indexOf(close, i + raw[0].length);
        take('string', end < 0 ? code.length : end + close.length);
        continue;
      }
      if (
        c === '"' ||
        c === "'" ||
        (js && c === '`') ||
        (include && c === '<')
      ) {
        take('string', quotedEnd(code, i, c === '<' ? '>' : c));
        continue;
      }
      const annotation = language === 'java' && c === '@';
      const name = matchAt(identifier, code, i + Number(annotation))?.[0];
      if (name) {
        const end = i + name.length + Number(annotation);
        let kind: TokenKind = 'plain';
        if (annotation) kind = 'builtin';
        else if (!member && reserved.has(name)) kind = 'keyword';
        else if (!member && known.has(name)) kind = 'builtin';
        else if (matchAt(/[ \t]*\(/y, code, end)) kind = 'function';
        take(kind, end);
        continue;
      }
      if (/\d/.test(c) || (c === '.' && /\d/.test(code.charAt(i + 1)))) {
        take('number', numberEnd(code, i, cpp, js, legacyOctal()));
        continue;
      }
      if (code.startsWith('...', i)) {
        take('plain', i + 3);
        continue;
      }
      const arrow = cpp && code.startsWith('->', i);
      take('plain', i + (arrow ? 2 : 1));
      member = c === '.' || arrow;
    }
    if (plain < i) tokens.push({ kind: 'plain', text: code.slice(plain) });
    return tokens;
  };
}

function quotedEnd(code: string, start: number, quote: string) {
  let i = start + 1;
  while (i < code.length) {
    const c = code[i]!;
    if (c === quote) return i + 1;
    if (quote !== '`' && isLineBreak(c)) break;
    if (c === '\\') i += code.startsWith('\\\r\n', i) ? 3 : 2;
    else i++;
  }
  return Math.min(i, code.length);
}

function numberEnd(
  code: string,
  i: number,
  cpp: boolean,
  js: boolean,
  legacyOctal: boolean,
) {
  const prefix = code.slice(i, i + 2).toLowerCase();
  const hex = prefix === '0x',
    binary = prefix === '0b',
    octal = js && prefix === '0o';
  const radix = hex
    ? /[0-9a-f]/i
    : binary
      ? /[01]/
      : octal || legacyOctal
        ? /[0-7]/
        : /\d/;
  function digits(valid: RegExp) {
    const start = i;
    while (i < code.length) {
      if (valid.test(code[i]!)) i++;
      else if (
        i > start &&
        (cpp
          ? code[i] === "'" && valid.test(code.charAt(i + 1))
          : code[i] === '_')
      )
        i++;
      else break;
    }
  }
  if (hex || binary || octal) i += 2;
  digits(radix);
  let floating = false;
  if (!binary && !octal && !(js && hex)) {
    if (code[i] === '.') {
      floating = true;
      i++;
      digits(hex ? radix : /\d/);
    }
    if ((hex ? /[pP]/ : /[eE]/).test(code.charAt(i))) {
      const exponent = matchAt(/[ep][+-]?(?=\d)/iy, code, i);
      if (exponent) {
        floating = true;
        i += exponent[0].length;
        digits(/\d/);
      }
    }
  }
  if (js) return i + Number(!floating && code[i] === 'n');
  const suffix = cpp
    ? floating
      ? /[fl]/iy
      : /(?:u(?:ll?|z)?|(?:ll?|z)u?|f)/iy
    : /[lfd]/iy;
  return i + (matchAt(suffix, code, i)?.[0].length ?? 0);
}
