import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { algorithms, runAlgorithm } from '@algomotion/recipes';
import { exportFigures } from '@algomotion/svg';

import { createEngine, respond, type Response } from '../src/engine.ts';

const dijkstra = algorithms.find((a) => a.id === 'dijkstra')!.examples[0];
const bst = { from: [8, 3, 10, 1, 6], key: 3 };

/** What `algomotion export` draws for an algorithm and its input. */
function exported(
  id: string,
  input: unknown,
  options: Parameters<typeof exportFigures>[1] = {},
) {
  const run = runAlgorithm(id, input);
  if (!run.ok) throw new Error(JSON.stringify(run.error));
  const series = exportFigures(run.value.document, options);
  if (!series.ok) throw new Error(JSON.stringify(series.error));
  return series.value;
}

function figures(response: Response) {
  if (!response.ok) throw new Error(JSON.stringify(response.diagnostics));
  return response.figures;
}

function codes(response: Response) {
  return response.ok ? [] : response.diagnostics.map((d) => [d.code, d.path]);
}

describe('createEngine', () => {
  it('draws every frame of an algorithm run, as algomotion export does', () => {
    const response = createEngine().render({
      algorithm: 'dijkstra',
      input: dijkstra,
    });
    const series = exported('dijkstra', dijkstra);
    expect(response).toEqual({ ok: true, ...series });
  });

  it('draws the frames that steps select, in a theme', () => {
    const response = createEngine().render({
      algorithm: 'bst.delete',
      input: bst,
      steps: [-1, 0],
      theme: 'dark',
    });
    expect(response).toEqual({
      ok: true,
      ...exported('bst.delete', bst, { steps: [0, -1], theme: 'dark' }),
    });
  });

  it('draws the one frame that step names', () => {
    const series = exported('dijkstra', dijkstra, { steps: ['relax#3'] });
    expect(
      createEngine().render({
        algorithm: 'dijkstra',
        input: dijkstra,
        step: 'relax#3',
      }),
    ).toEqual({ ok: true, ...series });
  });

  it('draws a document', () => {
    const run = runAlgorithm('bst.delete', bst);
    if (!run.ok) throw new Error('run');
    const response = createEngine().render({
      document: run.value.document,
      step: 2,
    });
    expect(figures(response)).toEqual(
      exported('bst.delete', bst, { steps: [2] }).figures,
    );
  });

  it("gives each figure its step's narration", () => {
    const [first, second] = figures(
      createEngine().render({ algorithm: 'bst.delete', input: bst }),
    );
    expect(first!.narration).toBeUndefined();
    expect(second!.narration).toEqual(expect.any(String));
  });

  it('draws the same figures from its cache as when cold', () => {
    const warm = createEngine();
    const requests = [
      { algorithm: 'dijkstra', input: dijkstra, step: 'relax#3' },
      { algorithm: 'bst.delete', input: bst, steps: [1, 2] },
      { algorithm: 'dijkstra', input: dijkstra, steps: ['relax#1', -1] },
      { algorithm: 'dijkstra', input: dijkstra, step: 'relax#3' },
      { algorithm: 'dijkstra', input: dijkstra, step: 0, theme: 'print' },
    ];
    for (const request of requests)
      expect(warm.render(request)).toEqual(createEngine().render(request));
  });

  it('keeps at most its cache size of documents, the most recent', () => {
    const engine = createEngine(2);
    const keys = (key: number) => ({
      algorithm: 'bst.delete',
      input: { ...bst, key },
    });
    engine.render(keys(3));
    engine.render(keys(8));
    expect(engine.cached).toBe(2);
    engine.render(keys(3)); // 3 is now the most recent
    engine.render(keys(10)); // evicts 8
    expect(engine.cached).toBe(2);
    expect(engine.render(keys(8))).toEqual(createEngine().render(keys(8)));
  });

  it('caches by source and theme, not by the steps asked for', () => {
    const engine = createEngine();
    engine.render({ algorithm: 'bst.delete', input: bst, step: 1 });
    engine.render({ algorithm: 'bst.delete', input: bst, steps: [2, 3] });
    engine.render({ algorithm: 'bst.delete', input: bst, theme: 'light' });
    expect(engine.cached).toBe(1);
    engine.render({ algorithm: 'bst.delete', input: bst, theme: 'dark' });
    expect(engine.cached).toBe(2);
  });

  it('draws in a layout, wide by default, and caches each layout apart', () => {
    // A stack in the side panel (ADR 0029).
    const document = {
      version: '1.0',
      structures: {
        a: { kind: 'array', initial: [3, 1, 2] },
        calls: { kind: 'stack', initial: ['sort'], place: 'side' },
      },
      steps: [],
    };
    const engine = createEngine();
    const wide = figures(engine.render({ document }));
    expect(figures(engine.render({ document, layout: 'wide' }))).toEqual(wide);
    expect(engine.cached).toBe(1);
    const narrow = figures(engine.render({ document, layout: 'narrow' }));
    expect(engine.cached).toBe(2);
    const series = exportFigures(document, { layout: 'narrow' });
    if (!series.ok) throw new Error(JSON.stringify(series.error));
    expect(narrow).toEqual(series.value.figures);
    expect(wide[0]!.width).toBeGreaterThan(narrow[0]!.width);
  });

  it('does not cache failures', () => {
    const engine = createEngine();
    engine.render({ algorithm: 'bst.delete', input: { from: 'x' } });
    engine.render({ algorithm: 'bst.delete', input: bst, theme: 'neon' });
    expect(engine.cached).toBe(0);
  });
});

describe('errors', () => {
  const render = (request: unknown) => codes(createEngine().render(request));

  it('reports the engine diagnostics', () => {
    expect(render({ algorithm: 'dijkstr', input: {} })).toEqual([
      ['UNKNOWN_ALGORITHM', '$.id'],
    ]);
    expect(
      render({ algorithm: 'bst.delete', input: { from: [1], key: 'a' } }),
    ).toEqual([['INVALID_SHAPE', '$.input.key']]);
    expect(
      render({ algorithm: 'bst.delete', input: bst, theme: 'neon' }),
    ).toEqual([['UNKNOWN_THEME', '$.theme']]);
    expect(
      render({ algorithm: 'bst.delete', input: bst, layout: 'square' }),
    ).toEqual([['UNKNOWN_LAYOUT', '$.layout']]);
    expect(render({ document: { version: '1.0' } })[0]).toEqual([
      'INVALID_SHAPE',
      '$.structures',
    ]);
  });

  it('reports selectors that name nothing, or several frames for one', () => {
    const response = createEngine().render({
      algorithm: 'dijkstra',
      input: dijkstra,
      step: 'relax#99',
    });
    expect(response).toMatchObject({
      ok: false,
      diagnostics: [{ code: 'NO_MATCH', path: '$' }],
    });
    if (!response.ok) expect(response.diagnostics[0]!.hint).toContain('relax');
    expect(
      render({ algorithm: 'dijkstra', input: dijkstra, step: '1..3' }),
    ).toEqual([['INVALID_SELECTOR', '$']]);
    expect(
      render({ algorithm: 'dijkstra', input: dijkstra, steps: [99] }),
    ).toEqual([['OUT_OF_RANGE', '$']]);
  });

  it('reports a malformed request', () => {
    expect(render({ input: bst })).toEqual([['INVALID_REQUEST', '$']]);
    expect(render({ algorithm: 'bst.delete', document: {} })).toEqual([
      ['INVALID_REQUEST', '$'],
    ]);
    expect(render({ document: {}, input: {} })).toEqual([
      ['INVALID_REQUEST', '$.input'],
    ]);
    expect(render({ algorithm: 'bst.delete', step: 1, steps: [1] })).toEqual([
      ['INVALID_REQUEST', '$'],
    ]);
    expect(render({ algorithm: 'bst.delete', step: 1.5 })).toEqual([
      ['INVALID_REQUEST', '$.step'],
    ]);
    expect(render({ algorithm: 'bst.delete', theme: 3 })).toEqual([
      ['INVALID_REQUEST', '$.theme'],
    ]);
    expect(render({ algorithm: 'bst.delete', stpe: 1 })).toEqual([
      ['INVALID_REQUEST', '$'],
    ]);
    expect(render([])).toEqual([['INVALID_REQUEST', '$']]);
  });
});

describe('respond', () => {
  it('answers JSON text with JSON text', () => {
    const engine = createEngine();
    const request = { algorithm: 'bst.delete', input: bst, step: 1 };
    expect(JSON.parse(respond(engine, JSON.stringify(request)))).toEqual(
      engine.render(request),
    );
  });

  it('reports an exception inside the engine as a diagnostic', () => {
    const broken = {
      cached: 0,
      render(): never {
        throw new RangeError('Maximum call stack size exceeded');
      },
    };
    expect(JSON.parse(respond(broken, '{}'))).toMatchObject({
      ok: false,
      diagnostics: [
        {
          code: 'ENGINE_ERROR',
          path: '$',
          message: 'Maximum call stack size exceeded',
        },
      ],
    });
  });

  it('reports text that is not JSON', () => {
    expect(JSON.parse(respond(createEngine(), '{'))).toMatchObject({
      ok: false,
      diagnostics: [{ code: 'INVALID_JSON', path: '$' }],
    });
  });
});

describe('the package', () => {
  it('carries the licences of every face whose outlines the engine draws', () => {
    const read = (path: string) =>
      readFileSync(new URL(path, import.meta.url), 'utf8');
    expect(read('../package/OFL.txt')).toBe(read('../../fonts/OFL.txt'));
  });
});

describe('the engine in a language (ADR 0045)', () => {
  const CJK = /[\u{4e00}-\u{9fff}]/u;
  const narrationOf = (response: Response) =>
    response.ok ? (response.figures[0]?.narration ?? '') : '';

  it('runs an algorithm in the language Typst names, English otherwise', () => {
    const engine = createEngine();
    const request = { algorithm: 'dijkstra', input: 'A-B 4, B-C 1', step: 1 };
    expect(narrationOf(engine.render({ ...request, lang: 'zh' }))).toMatch(CJK);
    // Typst's text.lang is any language; those we lack are English.
    for (const lang of [undefined, 'en', 'de'])
      expect(
        narrationOf(
          engine.render(lang === undefined ? request : { ...request, lang }),
        ),
      ).not.toMatch(CJK);
  });

  it('keeps each language’s figures apart in its cache', () => {
    const engine = createEngine();
    const request = { algorithm: 'dijkstra', input: 'A-B 4, B-C 1', step: 1 };
    engine.render({ ...request, lang: 'zh' });
    expect(narrationOf(engine.render(request))).not.toMatch(CJK);
    expect(engine.cached).toBe(2);
  });

  it('draws the layout’s own words in the language', () => {
    const response = createEngine().render({
      algorithm: 'dijkstra',
      input: 'A-B 4, B-C 1',
      step: 0,
      lang: 'zh',
    });
    expect(response.ok && response.figures[0]!.svg).toContain('（空）');
  });

  it('renders protocol 1.3 cross-structure links for custom documents and lru-cache', () => {
    const engine = createEngine();
    const res = engine.render({
      algorithm: 'lru-cache.get',
      input: {
        from: {
          capacity: 2,
          entries: [
            { key: 1, value: 10 },
            { key: 2, value: 20 },
          ],
        },
        key: 2,
      },
      step: 'hit',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.figures[0]!.svg).toContain('data-link="cross-structure"');
  });
});
