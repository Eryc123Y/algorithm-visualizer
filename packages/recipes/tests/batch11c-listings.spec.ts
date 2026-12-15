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
  function add(id: string, test: string, types = '', listing = code(id)) {
    cases.push({ id, source: types + '\n' + listing, test });
  }
  const tree = choose('Tree T;', 'Tree T=new Tree();', 'const T=new Tree();');
  const types = (treap: boolean) => {
    const parent = treap ? 'parent' : 'p';
    const priority = treap ? 'double q,' : '';
    return choose(
      `struct Node {
        double key${treap ? ',p' : ''}; Node *left=nullptr,*right=nullptr,*${parent};
        Node(double k,${priority}Node* a):key(k),${parent}(a){${treap ? 'p=q;' : ''}}
      };
      struct Tree { Node* root=nullptr; };`,
      `static class Node {
        double key${treap ? ',p' : ''}; Node left,right,${parent};
        Node(double k,${priority}Node a){key=k;${parent}=a;${treap ? 'p=q;' : ''}}
      }
      static class Tree { Node root; }`,
      `class Node {
        left=null;right=null;
        constructor(key,${treap ? 'p,' : ''}${parent}){this.key=key; this.${parent}=${parent};${treap ? 'this.p=p;' : ''}}
      }
      class Tree { root=null; }`,
    );
  };
  // Exercise reordered, joined sources as displayed by a sequence.
  const joined = (id: string) =>
    runOk(id, {
      from: [],
      ops: [
        { op: 'delete', key: 1 },
        { op: 'insert', key: 1, ...(id === 'treap' ? { priority: 1 } : {}) },
        { op: 'search', key: 1 },
      ],
    }).document.sources!.find((s) => s.language === target)!.code;
  add(
    'treap',
    `
    ${tree}
    check(!treapDelete(T,1) && search(T.root,1)==${nil});
    insert(T,4,4); insert(T,2,2); insert(T,6,2);
    check(T.root${p}key==2 && T.root${p}right${p}key==6);
    check(insert(T,4,0)==${nil} && search(T.root,4)${p}p==4);
    check(treapDelete(T,4)); insert(T,4,1);
    check(T.root${p}key==4 && T.root${p}parent==${nil});
    check(treapDelete(T,4) && T.root${p}key==2);
    check(T.root${p}right${p}parent==T.root);
    check(treapDelete(T,2) && treapDelete(T,6) && T.root==${nil});
    insert(T,4,1);insert(T,2,3);insert(T,6,2);
    check(treapDelete(T,4) && T.root${p}key==6);
    check(T.root${p}left${p}parent==T.root);
  `,
    types(true),
    joined('treap'),
  );
  add(
    'splay-tree',
    `
    ${tree}
    check(search(T,1)==${nil} && !splayDelete(T,1));
    insert(T,4);insert(T,2);insert(T,1);
    check(search(T,4)${p}key==4 && T.root${p}left${p}key==2);
    insert(T,3);insert(T,6);insert(T,5);
    check(insert(T,4)${p}key==4 && T.root${p}key==4);
    check(splayDelete(T,4) && T.root${p}key==3);
    check(T.root${p}p==${nil} && T.root${p}right${p}p==T.root);
    check(!splayDelete(T,9) && T.root${p}key==6);
    check(splayDelete(T,6) && T.root${p}p==${nil});
    check(search(T,0)==${nil} && T.root${p}key==1);
    check(splayDelete(T,1) && T.root${p}p==${nil});
    check(splayDelete(T,2) && splayDelete(T,3) && splayDelete(T,5) && T.root==${nil});
  `,
    types(false),
    joined('splay-tree'),
  );
  const arrays = choose(
    'vector<long long> a(3), t(12);',
    'long[] a=new long[3], t=new long[12];',
    'const a=[0,0,0], t=Array(12).fill(0);',
  );
  const big = js ? '5000000000' : '5000000000L';
  add(
    'segment-tree',
    `
    ${arrays}
    update(t,a,1,0,2,0,${big});update(t,a,1,0,2,1,-7);update(t,a,1,0,2,2,9);
    check(query(t,1,0,2,0,2)==${big}+2);
    check(query(t,1,0,2,1,2)==2 && query(t,1,0,2,0,0)==${big});
    update(t,a,1,0,2,1,1);
    check(a[1]==1 && t[1]==${big}+10 && query(t,1,0,2,1,1)==1);
  `,
  );
  add(
    'fenwick-tree',
    `
    ${arrays}
    try { update(t,a,3,0,1); check(false); } catch (${choose('const invalid_argument&', 'IllegalArgumentException e', 'e')}) {}
    update(t,a,3,1,${big});update(t,a,3,2,-7);update(t,a,3,3,9);
    check(prefixSum(t,0)==0 && prefixSum(t,3)==${big}+2);
    check(rangeSum(t,2,3)==2 && rangeSum(t,1,1)==${big});
    update(t,a,3,2,8);
    check(a[1]==1 && t[0]==0 && rangeSum(t,1,3)==${big}+10);
  `,
  );
  for (const order of ['inorder', 'preorder', 'postorder']) {
    add(
      order + '-tree-walk',
      `
      ${order}(${nil});
      ${node} r=new Node(2,${nil});
      ${order}(r);
      r${p}left=new Node(1,r);r${p}right=new Node(3,r);
      ${order}(r);
    `,
      types(false),
    );
  }
  const u = cpp ? 'U' : '';
  add(
    'trie',
    `
    ${node} r=new Node();
    check(!search(r,${u}"tea"));
    insert(r,${u}"tea");insert(r,${u}"ten");insert(r,${u}"tea");
    check(!search(r,${u}"te") && !search(r,${u}"team") && search(r,${u}"tea"));
    insert(r,${u}"te");insert(r,${u}"树");
    check(search(r,${u}"te") && search(r,${u}"ten") && search(r,${u}"树"));
  `,
    choose(
      'struct Node {map<char32_t,Node*> children; bool isWord=false;};',
      'static class Node {Map<Integer,Node> children=new HashMap<>(); boolean isWord;}',
      'class Node {children=new Map(); isWord=false;}',
    ),
  );
  add(
    'disjoint-set',
    `
    check(findSet(0)==0);
    unite(0,1); unite(2,3); unite(1,3);
    check(parent[0]==1 && ranks[3]==2);
    check(findSet(0)==3 && parent[0]==3);
    unite(3,4); unite(4,0);
    check(parent[4]==3 && ranks[3]==2);
  `,
    choose(
      'int parent[]={0,1,2,3,4}, ranks[5]={};',
      'static int[] parent={0,1,2,3,4}, ranks=new int[5];',
      'const parent=[0,1,2,3,4], ranks=[0,0,0,0,0];',
    ),
  );

  add(
    'activity-selection',
    choose(
      'check(selectActivities({0},{1})==vector<int>{0}); check(selectActivities({0,1,2,2},{2,3,4,4})==vector<int>({0,2}));',
      'check(selectActivities(new int[]{0},new int[]{1}).equals(List.of(0))); check(selectActivities(new int[]{0,1,2,2},new int[]{2,3,4,4}).equals(List.of(0,2)));',
      'check(selectActivities([0],[1]).join()=="0"); check(selectActivities([0,1,2,2],[2,3,4,4]).join()=="0,2");',
    ),
  );
  const arr = (values: string) =>
    choose(
      '{' + values + '}',
      'new String[]{' + values + '}',
      '[' + values + ']',
    );
  const cache = choose('{"a","b"}', 'List.of("a","b")', '["a","b"]');
  add(
    'offline-caching',
    `
    check(furthestInFuture(${arr('"a","b","c","a","b"')},2)==4);
    check(furthestInFuture(${arr('"a","a","b"')},1)==2);
    check(victim(${arr('"c"')},0,${cache})==0);
    check(victim(${arr('"c","a","b"')},0,${cache})==1);
  `,
  );
  add(
    'greedy-set-cover',
    choose(
      'check(greedySetCover({"a","b","c"},{{"Z",{"a","b"}},{"A",{"b","c"}}})==vector<string>({"Z","A"}));',
      'check(greedySetCover(Set.of("a","b","c"),List.of(new Subset("Z","a","b"),new Subset("A","b","c"))).equals(List.of("Z","A")));',
      'check(greedySetCover(["a","b","c"],[{name:"Z",members:new Set(["a","b"])},{name:"A",members:new Set(["b","c"])}]).join()=="Z,A");',
    ),
    choose(
      'struct Subset {string name; set<string> members;};',
      'static class Subset {String name; Set<String> members; Subset(String n,String... m){name=n;members=Set.of(m);}}',
      '',
    ),
  );
  // The two older leaves merge first. The third leaf wins its tie with their parent.
  add(
    'huffman',
    choose(
      `
    Node a(0.5,"z"),b(0.5,"a"),c(1,"c");
    map<string,string> out; codewords(huffman({&a,&b,&c}),"",out);
    check(out["c"]=="0" && out["z"]=="10" && out["a"]=="11");`,
      `
    Map<String,String> out=new HashMap<>();
    codewords(huffman(List.of(new Node(0.5,"z"),new Node(0.5,"a"),new Node(1,"c"))),"",out);
    check(out.equals(Map.of("c","0","z","10","a","11")));`,
      `
    const out=new Map();
    codewords(huffman([new Node(0.5,"z"),new Node(0.5,"a"),new Node(1,"c")]),"",out);
    check(out.get("c")==="0" && out.get("z")==="10" && out.get("a")==="11");`,
    ),
    choose(
      `
    struct Node {
      double freq; int age; string symbol; Node *left=nullptr,*right=nullptr;
      Node(double f,string s):freq(f),symbol(s){}
      Node(double f,Node* l,Node* r):freq(f),left(l),right(r){}
    };`,
      `
    static class Node {
      double freq; int age; String symbol; Node left,right;
      Node(double f,String s){freq=f;symbol=s;}
      Node(double f,Node l,Node r){freq=f;left=l;right=r;}
    }`,
      `
    class Node {
      constructor(freq,l,r=null){this.freq=freq;this.symbol=l;this.left=r?l:null;this.right=r;}
    }`,
    ),
  );
  return cases;
}

const walks = [2, 1, 2, 3, 2, 2, 1, 3, 2, 1, 3, 2];

it('executes JavaScript listings in isolated contexts', () => {
  const output: number[] = [];
  for (const { id, source, test } of examples('javascript')) {
    new Script(source + '\n' + test, { filename: id }).runInNewContext(
      {
        check: (ok: boolean) => expect(ok, id).toBe(true),
        console: { log: (key: number) => output.push(key) },
      },
      { timeout: 2000 },
    );
  }
  expect(output).toEqual(walks);
});

function program(target: 'cpp' | 'java') {
  const cpp = target === 'cpp';
  const cases = examples(target);
  return [
    cpp
      ? `#include <algorithm>
#include <cassert>
#include <iostream>
#include <map>
#include <queue>
#include <set>
#include <stdexcept>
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
  'compiles and runs the %s batch11c listings',
  { timeout: 65_000 },
  (target) => {
    const cwd = mkdtempSync(join(tmpdir(), 'batch11c-'));
    const compile = { cwd, timeout: 30_000 };
    let output: Buffer;
    try {
      if (target === 'cpp') {
        writeFileSync(join(cwd, 'batch.cpp'), program(target));
        execFileSync(
          'c++',
          ['-std=c++17', 'batch.cpp', '-o', 'batch'],
          compile,
        );
        output = execFileSync(join(cwd, 'batch'), [], { cwd, timeout: 30_000 });
      } else {
        writeFileSync(join(cwd, 'Batch.java'), program(target));
        execFileSync('javac', ['--release', '11', 'Batch.java'], compile);
        output = execFileSync('java', ['Batch'], { cwd, timeout: 30_000 });
      }
      expect(output.toString().trim().split(/\s+/).map(Number)).toEqual(walks);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  },
);
