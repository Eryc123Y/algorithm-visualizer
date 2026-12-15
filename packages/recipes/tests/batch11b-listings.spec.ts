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
  const tree = choose('Tree T;', 'Tree T=new Tree();', 'const T=new Tree();');
  const int = js ? 'let' : 'int';
  const binary = choose(
    'struct Node { double key; int h=1; Node *left=nullptr,*right=nullptr; Node(double k):key(k){} };',
    'static class Node { double key; int h=1; Node left,right; Node(double k){key=k;} }',
    'class Node { h=1; left=null; right=null; constructor(k){this.key=k;} }',
  );
  const bst = runOk('bst', {
    from: [],
    ops: [
      { op: 'insert', key: 1 },
      { op: 'search', key: 1 },
      { op: 'delete', key: 1 },
      { op: 'delete', key: 1, replaceWith: 'predecessor' },
    ],
  }).document.sources!.find((s) => s.language === target)!.code;
  const cases = [
    {
      id: 'bst',
      source: binary + '\n' + bst,
      test: `
    ${node} r=${nil};
    check(search(r,1)==${nil});
    r=insert(r,4); check(search(r,4)==r);
    r=insert(r,2); r=insert(r,6); r=insert(r,5); r=insert(r,3);
    r=bstDelete(r,4); check(r${p}key==5);
    r=bstDeletePred(r,5); check(r${p}key==3);
    r=insert(r,3); r=bstDelete(r,3); check(search(r,3)!=${nil});
    r=bstDelete(r,3); r=bstDelete(r,6); r=bstDelete(r,2);
    check(bstDelete(r,1)==${nil});`,
    },
    {
      id: 'avl',
      source: binary + '\n' + code('avl'),
      test: [
        [3, 2, 1],
        [1, 2, 3],
        [3, 1, 2],
        [1, 3, 2],
      ]
        .map(
          ([a, b, c]) => `{
      ${node} r=insert(${nil},${a});
      check(r${p}h==1);
      r=insert(r,${b}); r=insert(r,${c}); r=insert(r,2);
      check(r${p}key==2 && r${p}h==2);
      check(r${p}left${p}key==1 && r${p}right${p}key==3);
      check(r${p}left${p}h==1 && r${p}right${p}h==1);
    }`,
        )
        .join('\n'),
    },
  ];
  // Reuse the actual unaugmented helper procedures, supplying the
  // rotation from the respective augmented listing to both fixups.
  const rb = code('red-black-tree');
  const helpers = rb
    .split('\n\n')
    .filter((block) =>
      / (color|transplant|rbRotate|insertFixup|minimum|deleteFixup)\(/.test(
        block.split('\n').find((line) => !line.startsWith('//')) ?? '',
      ),
    )
    .join('\n\n');
  for (const id of [
    'red-black-tree',
    'order-statistic-tree',
    'interval-tree',
  ]) {
    const iv = id === 'interval-tree';
    const os = id === 'order-statistic-tree';
    const key = iv ? 'Interval' : 'double';
    const types = choose(
      `
    constexpr int RED=1, BLACK=0;
    struct Interval { double low,high; };
    struct Node {
        Node *left=nullptr,*right=nullptr,*p;
        int color,size=1; double max=0;
        ${key} ${iv ? 'iv' : 'key'};
        Node(${key} k,int c,Node* parent):p(parent),color(c),${iv ? 'iv' : 'key'}(k){}
    };
    struct Tree { Node* root=nullptr; };
    void rotate(Tree&,Node*,bool);
    `,
      `
    static final int RED=1, BLACK=0;
    static class Interval { double low,high; Interval(double l,double h){low=l; high=h;} }
    static class Node {
        Node left,right,p;
        int color,size=1; double max;
        ${key} ${iv ? 'iv' : 'key'};
        Node(${key} k,int c,Node parent){p=parent;color=c;${iv ? 'iv' : 'key'}=k;}
    }
    static class Tree { Node root; }
    `,
      `
    const RED=1, BLACK=0;
    class Interval { constructor(low,high){this.low=low;this.high=high;} }
    class Node {
        left=null; right=null;
        constructor(k,c,p){this.${iv ? 'iv' : 'key'}=k;this.color=c;this.p=p;}
    }
    class Tree { root=null; }`,
    );
    const verify = `
    ${choose('int verify(Node* x,Node* parent)', 'static int verify(Node x,Node parent)', 'function verify(x,parent)')} {
        if(x==${nil}) return 1;
        check(x${p}p==parent);
        if(x${p}color==RED) check(color(x${p}left)==BLACK && color(x${p}right)==BLACK);
        ${int} h=verify(x${p}left,x);
        check(h==verify(x${p}right,x));
        ${os ? `check(x${p}size==1+size(x${p}left)+size(x${p}right));` : ''}
        ${iv ? `check(x${p}max==${cpp ? 'max' : 'Math.max'}(x${p}iv.high,${cpp ? 'max' : 'Math.max'}(highMax(x${p}left),highMax(x${p}right))));` : ''}
        return h+(x${p}color==BLACK?1:0);
    }`;
    const interval = (a: string, b: string) =>
      cpp ? `Interval{${a},${b}}` : `new Interval(${a},${b})`;
    const value = iv ? interval('k*3.0', 'k*3.0+1') : 'k';
    const invariant = `check(color(T.root)==BLACK); verify(T.root,${nil});`;
    cases.push({
      id,
      source: [types, os || iv ? helpers : '', code(id), verify].join('\n'),
      test: `${tree}
      rbDelete(T,${iv ? interval('1', '1') : '1'});
      for (${int} j=0;j<47;j++){
          ${int} k=(j*17)%47;
          insert(T,${value}); insert(T,${value});
          ${invariant}
      }
      ${
        os
          ? `
        check(osRank(T,48)==${cpp ? 'nullopt' : 'null'});
        for (${int} j=1;j<=47;j++){
            check(select(T.root,j)${p}key==j-1 && osRank(T,j-1)==j);
        }`
          : ''
      }
      ${
        iv
          ? `
        insert(T,${interval('0', '200')});
        check(search(T,${interval('200', '204')})${p}iv.high==200);
        rbDelete(T,${interval('0', '200')});
        check(search(T,${interval('200', '204')})==${nil});
        check(search(T,${interval('4', '4')})${p}iv.low==3);
        check(search(T,${interval('5', '5')})==${nil});`
          : ''
      }
      for (${int} j=0;j<47;j++){
          ${int} k=(j*13)%47;
          rbDelete(T,${value});
          ${invariant}
          ${os ? `check(size(T.root)==46-j); check(osRank(T,k)==${cpp ? 'nullopt' : 'null'});` : ''}
      }
      check(T.root==${nil});`,
    });
  }
  for (const plus of [false, true]) {
    const id = plus ? 'b-plus-tree' : 'b-tree';
    const types = choose(
      `
      using Key=${plus ? 'long long' : 'double'};
      struct Node {vector<Key> keys; vector<Node*> c; Node* next=nullptr;};
      struct Tree {int t=2; Node* root=new Node();};`,
      plus
        ? `
      static class Node {List<Long> keys=new ArrayList<>(); List<Node> c=new ArrayList<>(); Node next;}
      static class Tree {int t=2; Node root=new Node();}
      static class Hit {Node x; int i; Hit(Node n,int j){x=n;i=j;}}`
        : `
      static class Node<K> {List<K> keys=new ArrayList<>(); List<Node<K>> c=new ArrayList<>();}
      static class Tree<K> {int t=2; Node<K> root=new Node<>();}
      static class Hit<K> {Node<K> x; int i; Hit(Node<K> n,int j){x=n;i=j;}}`,
      `
      class Node { keys=[]; c=[]; next=null; }
      class Tree { t=2; root=new Node(); }`,
    );
    const lookup = plus ? 'bplusSearch(T,' : 'search(T.root,';
    const add = plus ? 'bplusInsert' : 'insert';
    const remove = plus ? 'bplusDelete(T,' : 'erase(T,T.root,';
    const range = plus
      ? `
      ${choose('auto', 'var', 'const')} hits=bplusRangeSearch(T,7,35);
      ${int} n=0;
      for (${int} k=7;k<=35;k++){
          if(live[k]){ check(${choose('hits[n]', 'hits.get(n)', 'hits[n]')}==k); n++; }
      }
      check(n==hits.${js ? 'length' : 'size()'});`
      : '';
    const test = `
      for (${int} degree=2;degree<=5;degree++){
          ${!plus && !cpp && !js ? 'Tree<Integer> T=new Tree<>();' : tree}
          T.t=degree;
          ${choose('bool live[47]={};', 'boolean[] live=new boolean[47];', 'const live=Array(47).fill(false);')}
          ${remove}1);
          check(${lookup}1)==${cpp ? 'nullopt' : 'null'});
          for (${int} j=0;j<47;j++){
              ${int} k=(j*17)%47;
              ${add}(T,k); ${add}(T,k);
              live[k]=true;
              check(${lookup}k)!=${cpp ? 'nullopt' : 'null'});
          }
          for (${int} j=0;j<47;j++){
              ${int} v=(j*13)%47;
              ${remove}v);
              live[v]=false;
              for (${int} k=0;k<47;k++){
                  ${choose('auto', 'var', 'const')} hit=${lookup}k);
                  check((hit!=${cpp ? 'nullopt' : 'null'})==live[k]);
                  if(live[k]) check(${choose('hit->first->keys[hit->second]', 'hit.x.keys.get(hit.i)', 'hit[0].keys[hit[1]]')}==k);
              }
              ${range}
          }
          check(T.root${p}keys.${js ? 'length' : 'size()'}==0 && T.root${p}c.${js ? 'length' : 'size()'}==0);
      }`;
    cases.push({ id, source: types + '\n' + code(id), test });
    if (!plus)
      cases.push({
        id: 'b-tree words',
        source:
          types.replace('using Key=double', 'using Key=string') +
          '\n' +
          code(id),
        test: `${choose('Tree T;', 'Tree<String> T=new Tree<>();', 'const T=new Tree();')}
      ${['c', 'a', 'e', 'b', 'd'].map((k) => `insert(T,${cpp ? 'string("' + k + '")' : '"' + k + '"'});`).join('\n')}
      erase(T,T.root,"c");
      check(search(T.root,"c")==${cpp ? 'nullopt' : 'null'} && search(T.root,"b")!=${cpp ? 'nullopt' : 'null'});`,
      });
  }
  return cases;
}
it.each(examples('javascript'))(
  'executes JavaScript for $id',
  ({ id, source, test }) => {
    // Confirm that the permutations exercise each restructuring procedure.
    const expected =
      id === 'b-plus-tree'
        ? [
            'splitLeaf',
            'splitInner',
            'borrowLeaf',
            'borrowInner',
            'mergeLeaves',
            'mergeInner',
          ]
        : id === 'b-tree'
          ? ['splitChild', 'borrow', 'merge']
          : [];
    const calls = new Set<string>();
    const observe = expected
      .map(
        (name) => `
      const original_${name} = ${name};
      ${name} = (...args) => {
          calls.add('${name}');
          return original_${name}(...args);
      };
    `,
      )
      .join('\n');
    new Script(source + observe + test).runInNewContext(
      { calls, check: (ok: boolean) => expect(ok).toBe(true) },
      { timeout: 2000 },
    );
    expect(calls).toEqual(new Set(expected));
  },
);

function program(target: 'cpp' | 'java') {
  const cpp = target === 'cpp';
  const cases = examples(target);
  return [
    cpp
      ? `#include <algorithm>
#include <cassert>
#include <optional>
#include <limits>
#include <string>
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
  'compiles and runs the %s batch11b listings',
  { timeout: 65_000 },
  (target) => {
    const cwd = mkdtempSync(join(tmpdir(), 'batch11b-'));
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
