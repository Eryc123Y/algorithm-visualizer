import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Script } from 'node:vm';
import { it, expect } from 'vitest';
import { algorithms } from '../src/index.ts';

const sorts = algorithms.filter((a) => a.topic === 'sorting');
type Target = 'cpp' | 'java' | 'javascript';

function cases(id: string) {
  const equal = [0, 0, 0, 0];
  if (id === 'counting-sort') return [[99, 0, 4, 4, 1], [0], equal];
  if (id === 'radix-sort') return [[9999, 101, 20, 1, 101, 0, 999], [0], equal];
  if (id === 'bucket-sort')
    return [
      [0.79, 0.71, 0.71, 0, 0.999, 0.72, 1 - Number.EPSILON / 2],
      [0.5],
      equal,
    ];
  return [
    [2.5, -1, 4, -1, 0, 3, 9007199254740991],
    equal,
    [1],
    [4, 3, 2, 1],
    [1, 2, 3],
  ];
}

function call(id: string, n: number, target: Target) {
  const name = id.replace(/-([a-z])/g, (_, letter: string) =>
    letter.toUpperCase(),
  );
  const args = ['a'];
  if (id === 'merge-sort')
    args.push(
      target === 'cpp'
        ? 'aux'
        : target === 'java'
          ? 'new double[a.length]'
          : 'new Array(a.length)',
    );
  if (id === 'merge-sort' || id.endsWith('quicksort'))
    args.push('0', String(n - 1));
  if (id === 'counting-sort') args.push('99');
  if (id === 'radix-sort') args.push('4');
  const returns = ['bucket-sort', 'radix-sort', 'counting-sort'].includes(id);
  return (returns ? 'a = ' : '') + name + '(' + args.join(', ') + ');';
}

it.each(sorts)('executes JavaScript for $id', ({ id, code }) => {
  for (const values of cases(id)) {
    const script = new Script(
      code.javascript!.code +
        '\n' +
        call(id, values.length, 'javascript') +
        '\na',
    );
    expect(
      script.runInNewContext({ a: [...values] }, { timeout: 2000 }),
    ).toEqual(values.toSorted((a, b) => a - b));
  }
});

function example(id: string, values: number[], target: 'cpp' | 'java') {
  const cpp = target === 'cpp';
  const type = id === 'counting-sort' || id === 'radix-sort' ? 'int' : 'double';
  const array = cpp ? 'vector<' + type + '>' : type + '[]';
  const literal = (xs: number[]) =>
    '{' +
    xs
      .map((x) =>
        type === 'double' && Number.isInteger(x) ? x + '.0' : String(x),
      )
      .join(',') +
    '}';
  const expected = literal(values.toSorted((a, b) => a - b));
  return [
    '{',
    array + ' a = ' + literal(values) + ';',
    cpp && id === 'merge-sort' ? 'vector<double> aux(a.size());' : '',
    call(id, values.length, target),
    array + ' expected = ' + expected + ';',
    cpp
      ? 'assert(a == expected);'
      : 'if (!Arrays.equals(a, expected)) throw new AssertionError("' +
        id +
        '");',
    '}',
  ].join('\n');
}

function program(target: 'cpp' | 'java') {
  const cpp = target === 'cpp';
  const header = cpp
    ? '#include <algorithm>\n#include <vector>\n#include <random>\n#include <cassert>\nusing namespace std;'
    : 'import java.util.*;\nclass Sorts {';
  const blocks = sorts.map(({ id, code }, i) =>
    [
      (cpp ? 'namespace' : 'static class') + ' S' + i + ' {',
      code[target]!.code,
      cpp ? 'void check() {' : 'static void check() {',
      ...cases(id).map((xs) => example(id, xs, target)),
      '}',
      '}',
    ].join('\n'),
  );
  return [
    header,
    ...blocks,
    cpp ? 'int main() {' : 'public static void main(String[] args) {',
    ...sorts.map((_, i) => 'S' + i + (cpp ? '::' : '.') + 'check();'),
    cpp ? '}' : '} }',
  ].join('\n');
}

it.each(['cpp', 'java'] as const)(
  'compiles and runs the %s sorting listings',
  { timeout: 60000 },
  (target) => {
    const cwd = mkdtempSync(join(tmpdir(), 'sorting-'));
    const compile = { cwd, timeout: 30_000 };
    try {
      if (target === 'cpp') {
        writeFileSync(join(cwd, 'sorts.cpp'), program(target));
        execFileSync(
          'c++',
          ['-std=c++17', 'sorts.cpp', '-o', 'sorts'],
          compile,
        );
        execFileSync(join(cwd, 'sorts'), [], { cwd, timeout: 5000 });
      } else {
        writeFileSync(join(cwd, 'Sorts.java'), program(target));
        execFileSync('javac', ['--release', '11', 'Sorts.java'], compile);
        execFileSync('java', ['Sorts'], { cwd, timeout: 5000 });
      }
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  },
);
