import { describe, expect, it } from 'vitest';

import {
  joinListings,
  LANGUAGES,
  listing,
  snippet,
  snippetOf,
} from '../src/snippet.ts';
import { badIndents, CODE_SYNTAX, sourceProblems } from './code-checks.ts';

describe('snippet', () => {
  it('strips # @name markers in Python and remembers their lines', () => {
    const s = snippet(
      'python',
      `
      def f(x):
          if x:  # @check
              return 1  # @one
          return 0
    `,
    );
    expect(s.code).toBe('def f(x):\n    if x:\n        return 1\n    return 0');
    expect(s.line('check')).toBe(2);
    expect(s.line('one')).toBe(3);
    expect([...s.anchors.keys()]).toEqual(['check', 'one']);
  });

  it('strips // @name markers in pseudocode, keeping other comments', () => {
    const s = snippet(
      'pseudocode',
      `
      F(x)
          if x // the test  // @check
              return 1 //@one
          return 0 // # @not-a-marker
    `,
    );
    expect(s.code).toBe(
      'F(x)\n    if x // the test\n        return 1\n    return 0 // # @not-a-marker',
    );
    expect(s.line('check')).toBe(2);
    expect(s.line('one')).toBe(3);
  });

  it('does not read the other language’s markers', () => {
    expect(snippet('python', 'x = 1  // @a').anchors.size).toBe(0);
    expect(snippet('pseudocode', 'x = 1  # @a').anchors.size).toBe(0);
  });

  it('rejects unknown and repeated markers', () => {
    expect(() => snippet('python', 'x = 1  # @a').line('b')).toThrow(/@b/);
    expect(() => snippet('python', 'x = 1  # @a\ny = 2  # @a')).toThrow(
      /twice/,
    );
  });

  it('rejects markers too long to name a step', () => {
    expect(() => snippet('python', `x = 1  # @${'a'.repeat(41)}`)).toThrow(
      /longer than 40 characters/,
    );
  });
});

describe('listing', () => {
  const one = {
    javascript: 'return 1; // @one',
    java: 'return 1; // @one',
    cpp: 'return 1; // @one',
    pseudocode: 'F()\n    return 1 // @one',
    python: 'def f():\n    return 1  # @one',
  };

  it('holds the code in every language', () => {
    const l = listing('f', one);
    expect(l.name).toBe('f');
    expect(LANGUAGES.map((language) => l.code[language].language)).toEqual(
      LANGUAGES,
    );
  });

  it('rejects an anchor missing from a language', () => {
    expect(() =>
      listing('f', {
        ...one,
        pseudocode: 'F()\n    return 1',
      }),
    ).toThrow(/@one.*pseudocode/);
    expect(() =>
      listing('f', {
        ...one,
        pseudocode: 'F()\n    return 1 // @one\n    return 2 // @two',
      }),
    ).toThrow(/@two.*python/);
  });

  it('rejects a name that cannot prefix an anchor', () => {
    expect(() => listing('Delete', one)).toThrow(/kebab-case/);
  });
});

describe('snippetOf', () => {
  it('reads an anchored source back into a snippet', () => {
    const s = snippetOf({
      language: 'python',
      code: 'def f():\n    return 1',
      anchors: { one: 2 },
    });
    expect(s.line('one')).toBe(2);
    expect(s.language).toBe('python');
    expect(() => snippetOf({ language: 'c', code: 'x', anchors: {} })).toThrow(
      /not a language/,
    );
  });
});

describe('joinListings', () => {
  const a = listing('a', {
    pseudocode: 'A()\n    skip // @p',
    python: 'def a():\n    pass  # @p',
    cpp: 'return; // @p',
    java: 'return; // @p',
    javascript: 'return; // @p',
  });
  const b = listing('b', {
    pseudocode: 'B()\n    x = 1\n    return // @r',
    python: 'def b():\n    return  # @r',
    cpp: 'int x = 1;\nreturn; // @r',
    java: 'int x = 1;\nreturn; // @r',
    javascript: 'const x = 1;\nreturn; // @r',
  });

  it('keeps marker names when there is one listing', () => {
    const joined = joinListings([a, a]);
    expect(joined.sources).toEqual([
      { language: 'pseudocode', code: 'A()\n    skip', anchors: { p: 2 } },
      { language: 'python', code: 'def a():\n    pass', anchors: { p: 2 } },
      { language: 'cpp', code: 'return;', anchors: { p: 1 } },
      { language: 'java', code: 'return;', anchors: { p: 1 } },
      { language: 'javascript', code: 'return;', anchors: { p: 1 } },
    ]);
    expect(joined.anchor(a, 'p')).toBe('p');
  });

  it('joins each language with a blank line, prefixing anchors with the listing name', () => {
    const joined = joinListings([a, b, a]);
    expect(joined.sources).toEqual([
      {
        language: 'pseudocode',
        code: 'A()\n    skip\n\nB()\n    x = 1\n    return',
        anchors: { 'a-p': 2, 'b-r': 6 },
      },
      {
        language: 'python',
        code: 'def a():\n    pass\n\ndef b():\n    return',
        anchors: { 'a-p': 2, 'b-r': 5 },
      },
      {
        language: 'cpp',
        code: 'return;\n\nint x = 1;\nreturn;',
        anchors: { 'a-p': 1, 'b-r': 4 },
      },
      {
        language: 'java',
        code: 'return;\n\nint x = 1;\nreturn;',
        anchors: { 'a-p': 1, 'b-r': 4 },
      },
      {
        language: 'javascript',
        code: 'return;\n\nconst x = 1;\nreturn;',
        anchors: { 'a-p': 1, 'b-r': 4 },
      },
    ]);
    expect(joined.anchor(a, 'p')).toBe('a-p');
    expect(joined.anchor(b, 'r')).toBe('b-r');
  });

  it('rejects listings it has not joined, unknown markers and clashing names', () => {
    const joined = joinListings([a]);
    expect(() => joined.anchor(b, 'r')).toThrow(/not joined/);
    expect(() => joined.anchor(a, 'q')).toThrow(/@q/);
    const other = listing('a', {
      pseudocode: 'C() // @p',
      python: 'def c(): pass  # @p',
      cpp: 'c(); // @p',
      java: 'c(); // @p',
      javascript: 'c(); // @p',
    });
    expect(() => joinListings([a, other])).toThrow(/"a"/);
  });
});

describe('badIndents', () => {
  it('finds badly indented lines', () => {
    expect(badIndents('def f():\n    x = 1\n  y = 2', 'python')).toEqual([
      '  y = 2',
    ]);
    expect(badIndents('def f():\nx = 1', 'python')).toEqual(['x = 1']);
    expect(badIndents('F()\n    if x\n    y', 'pseudocode')).toEqual(['    y']);
    expect(
      badIndents(
        'F()\n    if x\n        y\n    else z = 1\n    w',
        'pseudocode',
      ),
    ).toEqual([]);
  });
});

const full = {
  javascript: 'f(); // @go',
  pseudocode: 'F() // @go',
  java: 'f(); // @go',
  python: 'f() # @go',
  cpp: 'f(); // @go',
};

it('orders languages canonically and rejects invalid or missing keys', () => {
  expect(Object.keys(listing('f', full).code)).toEqual(LANGUAGES);
  for (const language of LANGUAGES) {
    const missing = Object.fromEntries(
      Object.entries(full).filter(([k]) => k !== language),
    );
    expect(() => listing('f', missing as typeof full)).toThrow(
      new RegExp(`Missing language: ${language}`),
    );
  }
  for (const invalid of [
    { ...full, js: 'f();' },
    { ...full, cpp: undefined },
  ]) {
    expect(() => listing('f', invalid as unknown as typeof full)).toThrow(
      /Invalid language or code/,
    );
  }
});
it('joins five listings in canonical order', () => {
  const a = listing('a', full),
    b = listing('b', full);
  const sources = joinListings([a, b, a]).sources;
  expect(sources.map((s) => s.language)).toEqual(LANGUAGES);
  for (const s of sources) expect(s.anchors).toEqual({ 'a-go': 1, 'b-go': 3 });
});
describe.each(['cpp', 'java', 'javascript'] as const)(
  '%s recipe style',
  (language) => {
    it('leaves marker-like text in block comments intact', () => {
      const shown = 'return 1; /* // @fake\n// @inside\n*/ return 2;';
      const result = snippet(language, shown + ' // @real');
      expect(result.code).toBe(shown);
      expect([...result.anchors]).toEqual([['real', 3]]);
    });
    it('requires the same marker set even for unused markers', () => {
      for (const text of ['x # @go', 'x // @extra', 'x // @go\ny // @extra'])
        expect(() => listing('f', { ...full, [language]: text })).toThrow(
          /Marker/,
        );
    });
    it('checks labels, callbacks, leading closers and one continuation level', () => {
      for (const code of [
        'if (x) {\n    f();\n} else if (y) {\n    g();\n}',
        'switch (\n    f(x)\n) {\n    case 1:\n        f();\n    default:\n        g();\n}',
        'switch (x) {\n    case 1:\n    case 2:\n        f();\n    default:\n        g();\n}',
        'f(() => {\n    run();\n});',
        'f(a[g(\n    x\n)]);',
        'f() {\n/* {\n ] */\n    print("}"); // (\n}',
      ]) {
        expect(badIndents(code, language)).toEqual([]);
        for (const [k, line] of code.split('\n').entries()) {
          if (line.includes('/*') || line.includes('*/')) continue;
          const lines = code.split('\n');
          lines[k] = ' ' + line;
          expect(badIndents(lines.join('\n'), language)).toContain(lines[k]);
        }
      }
      for (const bad of [
        '([)]',
        '}',
        'g(',
        'f();\n    x;',
        '#define X 1',
        '"a\\\nb"',
        'f(() => {\n        x();\n});',
        'switch (x) {\n    case 1:\n    f();\n}',
      ])
        expect(badIndents(bad, language)).not.toEqual([]);
    });
    it('checks width, classified tokens and comments in context', () => {
      expect(
        sourceProblems({ language, code: '/*\nx\n*/', anchors: { go: 2 } }),
      ).toContain(language + ' anchor @go is not on a line of code');
      expect(
        sourceProblems({ language, code: 'x'.repeat(121), anchors: {} }),
      ).toHaveLength(2);
    });
  },
);
it('recognises syntax without banning ordinary prose', () => {
  for (const s of ['a.length', 'std::sort', 'node->key', 'i++', 'System.out'])
    expect(s).toMatch(CODE_SYNTAX);
  for (const s of ['A new class begins.', '创建一个新类。'])
    expect(s).not.toMatch(CODE_SYNTAX);
});
