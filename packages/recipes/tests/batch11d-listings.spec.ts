import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Script } from 'node:vm';
import { it, expect } from 'vitest';
import { algorithms } from '../src/index.ts';
import { runOk } from './helpers.ts';

type Target = 'cpp' | 'java' | 'javascript';

function examples(target: Target) {
  const cpp = target === 'cpp';
  const js = target === 'javascript';
  const choose = (c: string, j: string, s: string) => (cpp ? c : js ? s : j);
  const nil = cpp ? 'nullptr' : 'null';
  const p = cpp ? '->' : '.';
  const code = (id: string) =>
    algorithms.find((a) => a.id === id)!.code[target]!.code;
  const node = choose('Node*', 'Node', 'let');
  const cases: { id: string; source: string; test: string }[] = [];
  function add(id: string, test: string, types = '') {
    cases.push({ id, source: types + '\n' + code(id), test });
  }
  for (const min of [true, false]) {
    const order = min ? 'min' : 'max';
    const keys = min ? [0, 1, 2, 3, 4, 5] : [9, 6, 5, 4, 3, 2];
    add(
      order + '-heap',
      `
      ${choose('vector<double> h;', 'List<Double> h=new ArrayList<>();', 'const h=[];')}
      try { pop(h); check(false); } catch (${choose('const invalid_argument&', 'IllegalArgumentException e', 'e')}) {
        ${js ? 'check(e instanceof RangeError);' : ''}
      }
      push(h,4); check(pop(h)==4);
      push(h,4); push(h,2); push(h,6); push(h,1); push(h,3); push(h,5);
      ${min ? 'decrease' : 'increase'}Key(h,${min ? 5 : 3},${keys[0]});
      ${keys.map((k) => 'check(pop(h)==' + k + ');').join('\n')}
      check(${js ? 'h.length' : 'h.size()'}==0);
    `,
    );
  }
  const types = choose(
    `struct Node {
      double key; int degree=0; bool mark=false;
      Node *child=nullptr,*p=nullptr,*prev=nullptr,*sibling=nullptr,*left=this,*right=this;
      Node(double k):key(k){}
    };
    struct Heap { Node *min=nullptr,*head=nullptr,*root=nullptr; int n=0; };`,
    `static class Node {
      double key; int degree; boolean mark;
      Node child,p,prev,sibling,left=this,right=this;
      Node(double k){key=k;}
    }
    static class Heap { Node min,head,root; int n; }`,
    `class Node {
      child=null;p=null;prev=null;sibling=null;left=this;right=this;degree=0;mark=false;
      constructor(key){this.key=key;}
    }
    class Heap { min=null;head=null;root=null;n=0; }`,
  );
  const heaps = choose(
    'Heap H,B;',
    'Heap H=new Heap(), B=new Heap();',
    'const H=new Heap(), B=new Heap();',
  );
  const drain = (values: number[]) =>
    values.map((k) => `check(extractMin(H)${p}key==${k});`).join('\n') +
    `check(extractMin(H)==${nil});`;
  add(
    'pairing-heap',
    `
    ${heaps}
    check(extractMin(H)==${nil});
    insert(B,1); pairUnion(H,B); check(B.root==${nil});
    insert(H,2); insert(H,3); insert(H,4); insert(H,5); insert(H,6); insert(H,7); insert(H,8);
    check(extractMin(H)${p}key==1);
    ${node} left=H.root${p}child;
    ${node} mid=left${p}sibling;
    ${node} right=mid${p}sibling;
    check(left${p}key==7 && mid${p}key==5 && right${p}key==3);
    decreaseKey(H,mid,0);
    check(H.root==mid && mid${p}child${p}sibling${p}key==6);
    check(left${p}sibling==right && right${p}prev==left);
    ${drain([0, 2, 3, 4, 6, 7, 8])}
  `,
    types,
  );
  add(
    'binomial-heap',
    `
    ${heaps}
    binomUnion(H,B); check(extractMin(H)==${nil});
    insert(H,3); insert(B,3);
    ${node} first=H.head;
    binomUnion(H,B);
    check(H.head==first && first${p}child${p}p==first);
    ${drain([3, 3])}
    insert(H,4); insert(H,1); insert(H,7);
    insert(B,2); insert(B,6); insert(B,8);
    binomUnion(H,B); check(B.head==${nil});
    check(H.head${p}degree==1 && H.head${p}key==7 && H.head${p}sibling${p}key==1);
    ${node} z=extractMin(H);
    check(z${p}degree==0 && z${p}child==${nil} && z${p}sibling==${nil});
    check(H.head${p}p==${nil} && H.head${p}sibling${p}p==${nil});
    decreaseKey(H,H.head${p}sibling${p}child${p}child,0);
    check(H.head${p}sibling${p}key==0);
    binomDelete(H,H.head);
    ${drain([0, 2, 6, 7])}
  `,
    types,
  );
  // A two-node forest [a, b] is built by inserting a just left of b.
  // The second case puts B.min at the tail. In the third, consolidation
  // leaves H.min behind the first root, so cutting must preserve H.head.
  for (const [key, a, b] of [
    [2, 3, 4],
    [2, 4, 3],
    [6, 3, 4],
  ] as const) {
    const ops = [
      { op: 'insert', key },
      { op: 'union', with: [a, b] },
      { op: 'extract-min' },
      { op: 'decrease-key', key: 4, to: 0 },
    ];
    const run = (count: number) =>
      runOk('fibonacci-heap', { from: [1], ops: ops.slice(0, count) });
    const joined = [key, 1, a, b];
    const cutRoots = key < 3 ? [0, key, 3] : [key, 0, 3];
    expect(run(2).after).toBe(joined.join(' '));
    expect(run(3).after).toBe(`${key} 3(4)`);
    const final = run(4);
    const steps = final.document.steps;
    expect(
      steps
        .filter((s) => s.meta?.at === 'extract-min-root')
        .map((s) => s.meta?.narration),
    ).toEqual([a, b, key].map((k) => `Next root: ${k}, of degree 0.`));
    expect(steps.filter((s) => s.meta?.at === 'decrease-key-cut')).toHaveLength(
      1,
    );
    expect(final.after).toBe(cutRoots.join(' '));
    const ring = (keys: number[]) =>
      keys
        .map(
          (k) => `
        check(cur!=${nil} && cur${p}key==${k} && cur${p}p==${nil});
        check(cur${p}right${p}left==cur);
        cur=cur${p}right;
      `,
        )
        .join('') + 'check(cur==H.head);';
    add(
      'fibonacci-heap',
      `
      ${heaps}
      insert(H,1); insert(H,${key});
      insert(B,${b}); insert(B,${a});
      check(B.head!=${nil} && B.head${p}key==${a} && B.min${p}key==3);
      fibUnion(H,B);
      check(B.head==${nil} && B.min==${nil} && B.n==0);
      ${node} cur=H.head;
      ${ring(joined)}
      check(H.min${p}key==1 && H.min${p}right${p}key==${a});
      check(extractMin(H)${p}key==1);
      cur=H.head;
      ${ring([key, 3])}
      ${node} parent=H.head${p}right;
      ${node} x=parent${p}child;
      check(parent${p}degree==1 && x${p}key==4 && x${p}p==parent);
      decreaseKey(H,x,0);
      check(parent${p}degree==0 && parent${p}child==${nil});
      check(H.min==x && x${p}p==${nil} && !x${p}mark);
      cur=H.head;
      ${ring(cutRoots)}
      ${drain([0, Math.min(key, 3), Math.max(key, 3)])}
      check(H.head==${nil} && H.min==${nil} && H.n==0);
    `,
      types,
    );
  }
  add(
    'fibonacci-heap',
    `
    ${heaps}
    fibUnion(H,B); check(extractMin(H)==${nil});
    insert(H,0); insert(H,1); insert(H,2); insert(H,3); insert(H,4);
    insert(B,6); insert(B,5); insert(B,7); insert(B,8);
    fibUnion(H,B); check(H.n==9 && H.min${p}left${p}key==4 && H.head${p}left${p}key==6);
    check(extractMin(H)${p}key==0 && H.min${p}degree==3 && H.min${p}right==H.min);
    ${node} y=H.min${p}child${p}left;
    check(y${p}key==5 && y${p}degree==2);
    decreaseKey(H,y${p}child,-1);
    check(y${p}mark && y${p}degree==1 && y${p}child${p}right==y${p}child);
    decreaseKey(H,y${p}child,-2);
    check(!y${p}mark && y${p}p==${nil} && y${p}degree==0 && y${p}child==${nil});
    check(y${p}right${p}left==y && y${p}left${p}right==y);
    fibDelete(H,y);
    ${drain([-2, -1, 1, 2, 3, 4, 8])}
    check(H.n==0 && H.head==${nil});
    insert(B,1); insert(B,2); fibUnion(H,B);
    check(H.head${p}key==2 && H.min${p}key==1);
    ${drain([1, 2])}
  `,
    types,
  );
  const matrix = (m: number[][]) =>
    js
      ? JSON.stringify(m)
      : (cpp ? '' : 'new double[][]') +
        JSON.stringify(m).replaceAll('[', '{').replaceAll(']', '}');
  for (const n of [1, 2, 4]) {
    const make = (f: (i: number, j: number) => number) =>
      Array.from({ length: n }, (_, i) =>
        Array.from({ length: n }, (_, j) => f(i, j)),
      );
    const a = make((i, j) => i * j + j - 2),
      b = make((i, j) => 2 * i - j + 1);
    const product = make((i, j) =>
      a[i]!.reduce((s, x, k) => s + x * b[k]![j]!, 0),
    );
    add(
      'strassen',
      `
      ${choose('auto', 'double[][]', 'const')} c=strassen(${matrix(a)},${matrix(b)});
      ${product.flatMap((row, i) => row.map((x, j) => `check(c[${i}][${j}]==${x});`)).join('\n')}
    `,
    );
  }
  const square = choose('[](int x){return x*x;}', 'x -> x*x', 'x => x*x');
  add(
    'recursion-tree',
    `
    check(treeCost(1,3,2,${square})==1);
    check(treeCost(8,3,2,${square})==64+3*16+9*4+27);
    check(treeCost(9,2,3,${square})==81+2*9+4);
  `,
  );
  const array = choose('vector<double>', 'double[]', 'const');
  const draw = choose('[&](int lo,int hi)', '(lo,hi) ->', '(lo,hi) =>');
  for (const n of [0, 1, 4]) {
    const a = [1, 2, 3, 4].slice(0, n);
    add(
      'random-permutation',
      `
      ${array} a=${js ? JSON.stringify(a) : '{' + a.join(',') + '}'};
      ${choose('int calls[]={0};', 'int[] calls={0};', 'const calls=[0];')}
      randomlyPermute(a,${draw}{check(lo==calls[0]++ && hi==${n - 1}); return lo%2==0?hi:lo;});
      check(calls[0]==${n});
      ${(n === 4 ? [4, 2, 1, 3] : a).map((x, i) => `check(a[${i}]==${x});`).join('\n')}
    `,
    );
  }
  return cases;
}

it('executes JavaScript listings in isolated contexts', () => {
  for (const { id, source, test } of examples('javascript')) {
    new Script(source + '\n' + test, { filename: id }).runInNewContext(
      {
        check: (ok: boolean) => expect(ok, id).toBe(true),
      },
      { timeout: 2000 },
    );
  }
});

function program(target: 'cpp' | 'java') {
  const cpp = target === 'cpp';
  const cases = examples(target);
  return [
    cpp
      ? `#include <algorithm>
#include <cmath>
#include <functional>
#include <cassert>
#include <stdexcept>
#include <limits>
#include <vector>
using namespace std;
void check(bool ok){ assert(ok); }`
      : 'import java.util.*; class Batch { static void check(boolean ok){ if(!ok) throw new AssertionError(); }',
    ...cases.map(({ source, test }, i) =>
      [
        (cpp ? 'namespace' : 'static class') + ' S' + i + ' {',
        source,
        'static void run(){',
        test,
        '} }',
      ].join('\n'),
    ),
    cpp ? 'int main(){' : 'public static void main(String[] args){',
    ...cases.map((_, i) => 'S' + i + (cpp ? '::' : '.') + 'run();'),
    cpp ? '}' : '} }',
  ].join('\n');
}

it.each(['cpp', 'java'] as const)(
  'compiles and runs the %s batch11d listings',
  { timeout: 65_000 },
  (target) => {
    const cwd = mkdtempSync(join(tmpdir(), 'batch11d-'));
    const compile = { cwd, timeout: 30_000 };
    try {
      if (target === 'cpp') {
        writeFileSync(join(cwd, 'batch.cpp'), program(target));
        execFileSync(
          'c++',
          ['-std=c++17', 'batch.cpp', '-o', 'batch'],
          compile,
        );
        execFileSync(join(cwd, 'batch'), [], { cwd, timeout: 30_000 });
      } else {
        writeFileSync(join(cwd, 'Batch.java'), program(target));
        execFileSync('javac', ['--release', '11', 'Batch.java'], compile);
        execFileSync('java', ['Batch'], { cwd, timeout: 30_000 });
      }
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  },
);
