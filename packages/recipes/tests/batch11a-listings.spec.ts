import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Script } from 'node:vm';
import { it, expect } from 'vitest';
import { algorithms } from '../src/index.ts';

type Target = 'cpp' | 'java' | 'javascript';

// Supply the surrounding data types, as a reader would in a standalone program.
function examples(target: Target) {
  const cpp = target === 'cpp';
  const js = target === 'javascript';
  const choose = (c: string, j: string, s: string) => (cpp ? c : js ? s : j);
  const nil = choose('nullptr', 'null', 'null');
  const missing = cpp ? 'nullopt' : 'null';
  const ptr = cpp ? '->' : '.';
  const numbers = (xs: number[]) =>
    choose(
      'vector<double>{' + xs.join(',') + '}',
      'new double[]{' + xs.join(',') + '}',
      '[' + xs.join(',') + ']',
    );
  const rejects = (call: string) =>
    choose(
      '{ bool failed=false; try { ' +
        call +
        '; } catch (const exception&) { failed=true; } check(failed); }',
      '{ boolean failed=false; try { ' +
        call +
        '; } catch (RuntimeException e) { failed=true; } check(failed); }',
      '{ let failed=false; try { ' +
        call +
        '; } catch { failed=true; } check(failed); }',
    );
  const nodes = (word: boolean) =>
    choose(
      'struct Node { ' +
        (word ? 'string' : 'double') +
        ' key; Node *next=nullptr, *prev=nullptr; }; struct List { Node* head=nullptr; };',
      'static class Node { ' +
        (word ? 'String' : 'double') +
        ' key; Node next,prev; Node(' +
        (word ? 'String' : 'double') +
        ' k){key=k;} } static class List { Node head; }',
      'class Node { next=null; prev=null; constructor(k){this.key=k;} } class List { head=null; }',
    );
  const pair = (keys: string) =>
    choose(
      'List L; Node a{' +
        keys.split(',')[0] +
        '}, b{' +
        keys.split(',')[1] +
        '}; Node *x=&a, *y=&b;',
      'List L=new List(); Node x=new Node(' +
        keys.split(',')[0] +
        '), y=new Node(' +
        keys.split(',')[1] +
        ');',
      'const L=new List(), x=new Node(' +
        keys.split(',')[0] +
        '), y=new Node(' +
        keys.split(',')[1] +
        ');',
    );
  const cases = [
    {
      id: 'binary-search',
      types: '',
      test: `
      check(binarySearch(${numbers([])}, 1) == ${missing});
      check(binarySearch(${numbers([2])}, 2) == 0);
      check(binarySearch(${numbers([-3, 1, 1, 2])}, 1) == 1);
      check(binarySearch(${numbers([-3, 1, 1, 2])}, 3) == ${missing});
      check(binarySearch(${numbers([-3, 1, 1, 2])}, -3) == 0);`,
    },
    ...['select', 'randomized-select'].map((id) => {
      const fn = id === 'select' ? 'select' : 'randomizedSelect';
      const samples = [
        [3],
        [1, 1, 1, 1, 1, 1],
        Array.from({ length: 29 }, (_, i) => ((i * 7) % 13) - 2.5),
      ];
      return {
        id,
        types: '',
        test: samples
          .map(
            (xs) => `
      {
        ${choose('vector<double>', 'double[]', 'const')} a=${numbers(xs)};
        ${xs
          .toSorted((a, b) => a - b)
          .map(
            (v, i) =>
              'check(' +
              fn +
              '(a,0,' +
              (xs.length - 1) +
              ',' +
              (i + 1) +
              ') == ' +
              v +
              ');',
          )
          .join('\n')}
        ${rejects(fn + '(a,0,' + (xs.length - 1) + ',0)')}
        ${rejects(fn + '(a,0,' + (xs.length - 1) + ',' + (xs.length + 1) + ')')}
      }`,
          )
          .join('\n'),
      };
    }),
    {
      id: 'balanced-brackets',
      types: '',
      test: `
      check(balanced("") && balanced("{a[()]}"));
      check(!balanced(")") && !balanced("([)]") && !balanced("["));`,
    },
    {
      id: 'reverse-linked-list',
      types: nodes(false),
      test: `
      ${pair('1,2')}
      check(reverseList(${nil}) == ${nil});
      check(reverseList(x) == x);
      x${ptr}next=y;
      check(reverseList(x)==y && y${ptr}next==x && x${ptr}next==${nil});`,
    },
    {
      id: 'move-to-front',
      types: nodes(true),
      test: `
      ${pair('"a","2"')}
      L.head=x; x${ptr}next=y;
      check(moveToFront(L,${choose('{"2","2"}', 'new String[]{"2","2"}', '[2,"2"]')})==4);
      check(L.head==y && y${ptr}next==x && x${ptr}next==${nil});`,
    },
    {
      id: 'linked-list',
      types: nodes(false),
      test: `
      ${pair('1,2')}
      check(listSearch(L,1)==${nil});
      listPrepend(L,x); listPrepend(L,y);
      check(x${ptr}prev==y && listSearch(L,1)==x);
      listDelete(L,findForDelete(L,2));
      check(L.head==x && x${ptr}prev==${nil});
      listInsert(y,findForInsert(L,1));
      check(y${ptr}prev==x && x${ptr}next==y);
      listDelete(L,y); check(x${ptr}next==${nil});`,
    },
    {
      id: 'stack',
      types: choose(
        'struct Stack { vector<double> cells={0}; int top=-1; };',
        'static class Stack { double[] cells=new double[1]; int top=-1; }',
        '',
      ),
      test: `
      ${choose('Stack s;', 'Stack s=new Stack();', 'const s={cells:[0],top:-1};')}
      ${rejects('pop(s)')}
      push(s,1.5); ${rejects('push(s,2)')}
      check(pop(s)==1.5 && s.top==-1);`,
    },
    {
      id: 'queue',
      types: choose(
        'struct Queue { vector<double> cells={0,0,0}; int head=0,tail=0; };',
        'static class Queue { double[] cells=new double[3]; int head,tail; }',
        '',
      ),
      test: `
      ${choose('Queue q;', 'Queue q=new Queue();', 'const q={cells:[0,0,0],head:0,tail:0};')}
      ${rejects('dequeue(q)')}
      enqueue(q,1); enqueue(q,2); ${rejects('enqueue(q,3)')}
      check(dequeue(q)==1); enqueue(q,3);
      check(dequeue(q)==2 && dequeue(q)==3 && q.head==q.tail);`,
    },
    {
      id: 'binary-counter',
      types: '',
      test: `
      ${choose('vector<int> a={0,0};', 'int[] a={0,0};', 'const a=[0,0];')}
      for (${js ? 'let' : 'int'} i=1; i<=4; i++) {
        increment(a); check(a[0]+2*a[1]==i%4);
      }`,
    },
    {
      id: 'dynamic-table',
      types: '',
      test: `
      ${choose('Table t;', 'Table t=new Table();', 'const t=new Table();')}
      tableInsert(t,0.5); tableInsert(t,2); tableInsert(t,3);
      check(t.num==3 && t.slots.${cpp ? 'size()' : 'length'}==4);
      check(t.slots[0]==0.5 && t.slots[1]==2 && t.slots[2]==3);`,
    },
    {
      id: 'lru-cache',
      types: choose(
        `struct Node { long long key,val; Node *prev=nullptr,*next=nullptr;
        Node(long long k,long long v):key(k),val(v){} };
      struct Cache { int capacity=0; unordered_map<long long,Node*> map; Node *head=nullptr,*tail=nullptr; };`,
        `static class Node { long key,val; Node prev,next; Node(long k,long v){key=k;val=v;} }
      static class Cache { int capacity; Map<Long,Node> map=new HashMap<>(); Node head,tail; }`,
        '',
      ),
      test: `
      ${choose('Cache c;', 'Cache c=new Cache();', 'const c={capacity:0,map:new Map(),head:null,tail:null};')}
      ${rejects('lruGet(c,1)')} ${rejects('lruPut(c,1,2)')}
      c.capacity=1; lruPut(c,1,2); lruPut(c,2,3);
      check(lruGet(c,1)==${missing} && c.head==c.tail);
      c.capacity=2; lruPut(c,3,4);
      check(lruGet(c,2)==3 && c.tail${ptr}key==3);
      lruPut(c,3,5); lruPut(c,4,6);
      check(lruGet(c,2)==${missing} && lruGet(c,3)==5);
      check(c.head${ptr}next==c.tail && c.tail${ptr}prev==c.head);
      ${cpp ? 'delete c.head; delete c.tail;' : ''}`,
    },
    {
      id: 'skip-list',
      types: choose(
        `struct Node { long long key; vector<Node*> forward; Node(long long k,int n):key(k),forward(n){} };
      struct SkipList { Node* head=new Node(0,3); int level=0,maxLevel=3; };`,
        `static class Node { long key; Node[] forward; Node(long k,int n){key=k; forward=new Node[n];} }
      static class SkipList { Node head=new Node(0,3); int level=0,maxLevel=3; }`,
        '',
      ),
      test: `
      ${choose('SkipList L;', 'SkipList L=new SkipList();', 'const L={head:{forward:[null,null,null]},level:0,maxLevel:3};')}
      check(!skipListSearch(L,1)); skipListDelete(L,1);
      skipListInsert(L,2,3); skipListInsert(L,1,1); skipListInsert(L,2,2);
      check(L.level==2 && skipListSearch(L,2) && !skipListSearch(L,3));
      skipListDelete(L,2);
      check(L.level==0 && !skipListSearch(L,2) && skipListSearch(L,1));
      skipListInsert(L,3); check(skipListSearch(L,3));
      skipListDelete(L,1); skipListDelete(L,3);
      ${cpp ? 'delete L.head;' : ''}`,
    },
  ];
  return cases.map(({ id, types, test }) => {
    const code = algorithms.find((a) => a.id === id)!.code[target]!.code;
    return { id, source: types + '\n' + code + '\n', test };
  });
}

it.each(examples('javascript'))(
  'executes JavaScript for $id',
  ({ source, test }) => {
    new Script(source + test).runInNewContext(
      { check: (ok: boolean) => expect(ok).toBe(true) },
      { timeout: 2000 },
    );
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
#include <random>
#include <stack>
#include <stdexcept>
#include <string>
#include <unordered_map>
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
  'compiles and runs the %s batch11a listings',
  { timeout: 60000 },
  (target) => {
    const cwd = mkdtempSync(join(tmpdir(), 'batch11a-'));
    const compile = { cwd, timeout: 30_000 };
    try {
      if (target === 'cpp') {
        writeFileSync(join(cwd, 'batch.cpp'), program(target));
        execFileSync(
          'c++',
          ['-std=c++17', 'batch.cpp', '-o', 'batch'],
          compile,
        );
        execFileSync(join(cwd, 'batch'), [], { cwd, timeout: 5000 });
      } else {
        writeFileSync(join(cwd, 'Batch.java'), program(target));
        execFileSync('javac', ['--release', '11', 'Batch.java'], compile);
        execFileSync('java', ['Batch'], { cwd, timeout: 5000 });
      }
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  },
);
