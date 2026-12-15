/**
 * Checks of code in recipe listings (ADR 0048), shared by the tests
 * of snippets and of the registry.
 */
import {
  highlightCode,
  hasCode,
  highlightedLanguages,
  type CodeLine,
} from '@algomotion/core';
import type { AnchoredSource } from '@algomotion/spec';

import type { Language } from '../src/snippet.ts';

/**
 * Non-blank lines indented in a way the language would not read as its
 * blocks: Python opens a block after `:`, pseudocode after a procedure's
 * first line and after `if`, `elseif`, `else`, `while`, `for` and `repeat`
 * (a one-line `else x = y` opens none).
 */
export function badIndents(
  code: string,
  language: Language,
  tokens = highlightCode(code, language),
): string[] {
  if (language !== 'pseudocode' && language !== 'python')
    return braceIndents(code, tokens);

  const lines = code.split('\n').filter((l) => l.trim() !== '');
  const indent = (l: string) => l.length - l.trimStart().length;
  const opensBlock = (line: string) =>
    language === 'python'
      ? line.trimEnd().endsWith(':')
      : indent(line) === 0 ||
        /^(if|elseif|while|for|repeat)\b/.test(line.trim()) ||
        line.trim() === 'else';
  return lines.filter((line, k) => {
    const prev = k === 0 ? undefined : lines[k - 1]!;
    const before = prev === undefined ? 0 : indent(prev);
    const opens = prev !== undefined && opensBlock(prev);
    const depth = indent(line);
    return depth % 4 !== 0 || (opens ? depth !== before + 4 : depth > before);
  });
}

interface Delimiter {
  close: string;
  switchHeader: boolean;
  switchBlock: boolean;
  label: boolean;
}

function braceIndents(code: string, lines: readonly CodeLine[]): string[] {
  const stack: Delimiter[] = [];
  const bad: string[] = [];
  const pairs = new Map([
    ['{', '}'],
    ['(', ')'],
    ['[', ']'],
  ]);
  let switchHeaderClosed = false;
  const pop = (c: string, line: string) => {
    const opener = stack.pop();
    if (opener?.close !== c) bad.push(line);
    switchHeaderClosed = c === ')' && opener?.switchHeader === true;
  };
  for (const [k, line] of code.split('\n').entries()) {
    const tokens = lines[k]!;
    if (!hasCode(tokens)) continue;
    const masked = tokens
      .map(({ kind, text }) => {
        if (kind === 'comment') return ' ';
        if (kind !== 'string') return text;
        if (
          text.length < 2 ||
          text.at(-1) !== text[0] ||
          /(?:^|[^\\])(?:\\\\)*\\.$/.test(text)
        )
          bad.push(line);
        return 'x';
      })
      .join('')
      .trim();
    if (masked.startsWith('#')) bad.push(line);
    let start = 0;
    while (start < masked.length && ')]}'.includes(masked[start]!))
      pop(masked[start++]!, line);
    const top = stack.at(-1);
    const label = /^(case\b.*|default)\s*:$/.test(masked);
    if (label) {
      if (top?.switchBlock) top.label = false;
      else bad.push(line);
    }
    let depth = 0;
    for (const d of stack) if (d.close === '}') depth += d.label ? 2 : 1;
    if (top && top.close !== '}') depth++;
    if (
      line.length - line.trimStart().length !== 4 * depth ||
      line.includes('\t')
    )
      bad.push(line);
    if (label && top) top.label = true;
    for (let i = start; i < masked.length; i++) {
      const c = masked[i]!;
      const close = pairs.get(c);
      if (close)
        stack.push({
          close,
          switchHeader: c === '(' && /^switch\s*$/.test(masked.slice(0, i)),
          switchBlock: c === '{' && switchHeaderClosed,
          label: false,
        });
      else if (')]}'.includes(c)) {
        pop(c, line);
        continue;
      }
      if (c.trim()) switchHeaderClosed = false;
    }
  }
  if (stack.length) bad.push('Unclosed delimiter');
  return bad;
}

/** Problems with one source: anchors, highlighting and indentation. */
export function sourceProblems(
  source: AnchoredSource,
  highlighted = highlightCode(source.code, source.language),
): string[] {
  const { language, code, anchors } = source;
  const lines = code.split('\n');
  const problems: string[] = [];
  if (!highlightedLanguages.includes(language))
    problems.push('Unknown tokenizer: ' + language);
  if (code && !highlighted.some((line) => line.some((t) => t.kind !== 'plain')))
    problems.push('No classified tokens: ' + language);
  if (lines.some((l) => l.length > 120))
    problems.push('Line exceeds 120 characters: ' + language);
  if (/[\t\r]/.test(code)) problems.push('Use spaces and LF: ' + language);
  for (const [anchor, line] of Object.entries(anchors))
    if (!hasCode(highlighted[line - 1]))
      problems.push(`${language} anchor @${anchor} is not on a line of code`);

  if (highlighted.map((l) => l.map((t) => t.text).join('')).join('\n') !== code)
    problems.push(`${language} tokens do not join back into the code`);
  for (const line of badIndents(code, language as Language, highlighted))
    problems.push(`${language} line is badly indented: ${line.trim()}`);
  // Every procedure in pseudocode is named in capitals.
  if (language === 'pseudocode')
    for (const header of code.split('\n\n').map((p) => p.split('\n')[0]!))
      if (highlightCode(header, language)[0]![0]?.kind !== 'function')
        problems.push(
          `pseudocode procedure does not start with a name: ${header}`,
        );
  return problems;
}

/** Narrations name values and ideas, not the syntax of either language. */
export const CODE_SYNTAX =
  /None|NIL|len\(|\.size|append|==|\bdef\b|\/\/|#|\.length|std::|->|\+\+|System\.out/;
