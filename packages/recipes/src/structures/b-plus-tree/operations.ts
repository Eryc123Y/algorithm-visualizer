/**
 * B+ tree search, range search, insertion and deletion (ADR 0046),
 * recorded step by step on the `btree` drawing with protocol 1.1's leaf
 * links. Insertion and deletion are one-pass procedures in CLRS's style:
 * insertion splits every full node before entering it, a leaf with `copy`
 * so that its separator is a copy of a key that stays in the leaf, and
 * deletion makes sure every node it enters has at least t keys, borrowing
 * between leaves with `relabel` and merging them with `drop`.
 */
import type { Handle } from '../../recorder.ts';
import { MAX_SIZE } from '../../structure.ts';
import type { Steps } from '../red-black/engine.ts';
import {
  isLeaf,
  nextLeaf,
  nodeOf,
  size,
  withNodes,
  without,
  type BKey,
  type BNode,
  type BPlusTree,
} from './model.ts';

export interface BRun {
  readonly step: Steps;
  readonly on: Handle<'btree'>;
}

const show = (n: BNode) => `[${n.keys.map((k) => String(k.value)).join(' ')}]`;
const listEn = (ks: readonly number[]) => ks.map(String).join(', ');
const listZh = (ks: readonly number[]) => ks.map(String).join('、');

/** The child a search for `k` goes down to: the separators at most `k`. */
function route(n: BNode, k: number): number {
  let i = 0;
  while (i < n.keys.length && k >= n.keys[i]!.value) i++;
  return i;
}

/** Where `k` stands among an inner node's separators, in symbols. */
function placeOf(n: BNode, k: number, i: number): string {
  if (i === 0) return `${k} < ${n.keys[0]!.value}`;
  if (i === n.keys.length) return `${k} ≥ ${n.keys.at(-1)!.value}`;
  return `${n.keys[i - 1]!.value} ≤ ${k} < ${n.keys[i]!.value}`;
}

/** The separators a search for `k` compares in `n`, left to right. */
const compared = (n: BNode, i: number): string[] =>
  n.keys.slice(0, Math.min(i + 1, n.keys.length)).map((s) => s.id);

/** Walks from the root to the leaf where `k` belongs, a step per level. */
function descend(b: BPlusTree, k: number, run: BRun): BNode {
  let n = nodeOf(b, b.root);
  while (!isLeaf(n)) {
    const i = route(n, k);
    const child = nodeOf(b, n.children[i]!);
    run.step('down', {
      en: `${placeOf(n, k, i)}: go down to child ${i}, ${show(child)}.`,
      zh: `${placeOf(n, k, i)}：下到第 ${i} 个孩子 ${show(child)}。`,
    });
    run.on
      .pointer({ name: 'x', node: n.id })
      .highlight({ keys: compared(n, i) });
    n = child;
  }
  return n;
}

/** Search: down the separators to a leaf, then along its keys. */
export function search(b: BPlusTree, k: number, run: BRun): boolean {
  const { on, step } = run;
  const leaf = descend(b, k, run);
  step(
    'leaf',
    leaf.keys.length === 0
      ? {
          en: 'The tree is empty: its root is a leaf with no keys.',
          zh: '树是空的：根是一个没有关键字的叶子。',
        }
      : {
          en: `${show(leaf)} is a leaf: compare ${k} with its keys from left to right.`,
          zh: `${show(leaf)} 是叶子：把 ${k} 和它的关键字从左到右比较。`,
        },
  );
  on.pointer({ name: 'x', node: leaf.id });
  let i = 0;
  while (i < leaf.keys.length && leaf.keys[i]!.value < k) i++;
  const seen = leaf.keys
    .slice(0, Math.min(i + 1, leaf.keys.length))
    .map((key) => key.id);
  if (i < leaf.keys.length && leaf.keys[i]!.value === k) {
    step('found', {
      en: `${k} is in the leaf ${show(leaf)}: found.`,
      zh: `${k} 在叶子 ${show(leaf)} 中：找到了。`,
    });
    on.highlight({ keys: seen }).settle({ key: leaf.keys[i]!.id });
    return true;
  }
  step(
    'missing',
    leaf.keys.length === 0
      ? {
          en: `The tree is empty: ${k} is not in it.`,
          zh: `树是空的：${k} 不在其中。`,
        }
      : {
          en: `${k} is not among the keys of the leaf ${show(leaf)}, so it is not in the tree.`,
          zh: `${k} 不在叶子 ${show(leaf)} 的关键字中，所以不在树中。`,
        },
  );
  if (seen.length > 0) on.highlight({ keys: seen });
  return false;
}

/**
 * Range search: down to the leaf where `lo` belongs, then along the leaf
 * chain, reporting every key from `lo` to `hi`, until a key greater than
 * `hi` or the end of the chain. Gives the keys found, in order.
 */
export function rangeSearch(
  b: BPlusTree,
  lo: number,
  hi: number,
  run: BRun,
): number[] {
  const { on, step } = run;
  let leaf = descend(b, lo, run);
  step(
    'leaf',
    leaf.keys.length === 0
      ? {
          en: 'The tree is empty: its root is a leaf with no keys.',
          zh: '树是空的：根是一个没有关键字的叶子。',
        }
      : {
          en: `${show(leaf)} is the leaf where ${lo} belongs: walk along the leaf chain from here, reporting the keys from ${lo} to ${hi}.`,
          zh: `${show(leaf)} 是 ${lo} 所在的叶子：从这里沿叶子链表往右走，报告 ${lo} 到 ${hi} 之间的关键字。`,
        },
  );
  on.pointer({ name: 'x', node: leaf.id });
  const found: number[] = [];
  const result = (): { en: string; zh: string } =>
    found.length === 0
      ? {
          en: `no key lies between ${lo} and ${hi}.`,
          zh: `${lo} 到 ${hi} 之间没有关键字。`,
        }
      : {
          en: `the keys from ${lo} to ${hi} are ${listEn(found)}.`,
          zh: `${lo} 到 ${hi} 之间的关键字是 ${listZh(found)}。`,
        };
  for (;;) {
    const hits = leaf.keys.filter((key) => key.value >= lo && key.value <= hi);
    if (hits.length > 0) {
      const values = hits.map((key) => key.value);
      step('report', {
        en: `Report ${listEn(values)} from the leaf ${show(leaf)}: ${hits.length === 1 ? 'it lies' : 'they lie'} between ${lo} and ${hi}.`,
        zh: `报告叶子 ${show(leaf)} 中介于 ${lo} 和 ${hi} 之间的 ${listZh(values)}。`,
      });
      on.highlight({ keys: hits.map((key) => key.id) });
      for (const key of hits) on.settle({ key: key.id });
      found.push(...values);
    }
    const beyond = leaf.keys.find((key) => key.value > hi);
    if (beyond !== undefined) {
      const done = result();
      step('done', {
        en: `${beyond.value} > ${hi}: stop, and ${done.en}`,
        zh: `${beyond.value} > ${hi}：停止。${done.zh}`,
      });
      on.highlight({ keys: [beyond.id] });
      return found;
    }
    const next = nextLeaf(b, leaf.id);
    if (next === undefined) {
      const done = result();
      step(
        'done',
        leaf.keys.length === 0
          ? {
              en: `The leaf chain ends here: ${done.en}`,
              zh: `叶子链表到此结束：${done.zh}`,
            }
          : {
              en: `${show(leaf)} is the last leaf, so the chain ends: ${done.en}`,
              zh: `${show(leaf)} 是最后一个叶子，叶子链表到此结束：${done.zh}`,
            },
      );
      return found;
    }
    step('next', {
      en: `Every key of ${show(leaf)} is at most ${hi}: follow its link to the next leaf, ${show(next)}.`,
      zh: `${show(leaf)} 的关键字都不超过 ${hi}：沿它的链接走到下一个叶子 ${show(next)}。`,
    });
    on.highlight({ links: [leaf.id] }).pointer({ name: 'x', node: next.id });
    leaf = next;
  }
}

/**
 * Splits the full leaf, child `i` of `x`, at ⌊k/2⌋: the new leaf takes the
 * keys from there on and comes after it in the chain, and a copy of its
 * first key goes into `x` at `i` as a new separator.
 */
function splitLeaf(
  b: BPlusTree,
  xId: string,
  i: number,
  on: Handle<'btree'>,
): BPlusTree {
  const x = nodeOf(b, xId);
  const y = nodeOf(b, x.children[i]!);
  const m = Math.floor(y.keys.length / 2);
  const z: BNode = {
    id: `n${b.nextNode}`,
    keys: y.keys.slice(m),
    children: [],
  };
  const copy: BKey = { id: `s${b.nextSep}`, value: y.keys[m]!.value };
  on.split({ node: x.id, index: i, newNode: z.id, copy: copy.id });
  return withNodes(
    { ...b, nextNode: b.nextNode + 1, nextSep: b.nextSep + 1 },
    {
      ...x,
      keys: [...x.keys.slice(0, i), copy, ...x.keys.slice(i)],
      children: [
        ...x.children.slice(0, i + 1),
        z.id,
        ...x.children.slice(i + 1),
      ],
    },
    { ...y, keys: y.keys.slice(0, m) },
    z,
  );
}

/**
 * Splits the full inner node, child `i` of `x`, as a B-tree does: its
 * middle separator moves up into `x`, and its upper half goes to a new node.
 */
function splitInner(
  b: BPlusTree,
  xId: string,
  i: number,
  on: Handle<'btree'>,
): BPlusTree {
  const x = nodeOf(b, xId);
  const y = nodeOf(b, x.children[i]!);
  const m = Math.floor((y.keys.length - 1) / 2);
  const z: BNode = {
    id: `n${b.nextNode}`,
    keys: y.keys.slice(m + 1),
    children: y.children.slice(m + 1),
  };
  on.split({ node: x.id, index: i, newNode: z.id });
  return withNodes(
    { ...b, nextNode: b.nextNode + 1 },
    {
      ...x,
      keys: [...x.keys.slice(0, i), y.keys[m]!, ...x.keys.slice(i)],
      children: [
        ...x.children.slice(0, i + 1),
        z.id,
        ...x.children.slice(i + 1),
      ],
    },
    { ...y, keys: y.keys.slice(0, m), children: y.children.slice(0, m + 1) },
    z,
  );
}

/** Insertion, one pass: a key the tree holds changes nothing. */
export function insert(b: BPlusTree, k: number, run: BRun): BPlusTree {
  const { on, step } = run;
  let leaf = nodeOf(b, b.root);
  while (!isLeaf(leaf)) leaf = nodeOf(b, leaf.children[route(leaf, k)]!);
  const here = leaf.keys.find((key) => key.value === k);
  if (here !== undefined) {
    step('present', {
      en: `${k} is already in the leaf ${show(leaf)}: nothing changes.`,
      zh: `${k} 已经在叶子 ${show(leaf)} 中：什么都不变。`,
    });
    on.pointer({ name: 'x', node: leaf.id }).highlight({ keys: [here.id] });
    return b;
  }
  if (size(b) >= MAX_SIZE)
    throw new RangeError(`The tree is full: it holds at most ${MAX_SIZE} keys`);
  let tree = b;
  const t = tree.t;
  const full = (n: BNode) => n.keys.length === 2 * t - 1;
  if (full(nodeOf(tree, tree.root))) {
    const old = nodeOf(tree, tree.root);
    const s: BNode = { id: `n${tree.nextNode}`, keys: [], children: [old.id] };
    step(
      'grow',
      isLeaf(old)
        ? {
            en: `The root ${show(old)} is a full leaf: put a new, empty root above it and split the leaf under it. Every key stays in a leaf, and a copy of ${old.keys[t - 1]!.value} goes up as the first separator, so the tree grows by a level at the top.`,
            zh: `根 ${show(old)} 是满的叶子：在它上面放一个新的空根，再在新根下分裂这个叶子。每个关键字都留在叶子中，${old.keys[t - 1]!.value} 的一个副本作为第一个分隔关键字升上去，这样树在顶部长高一层。`,
          }
        : {
            en: `The root ${show(old)} is full: put a new, empty root above it and split the old root, moving its middle separator ${old.keys[t - 1]!.value} up, so the tree grows by a level at the top.`,
            zh: `根 ${show(old)} 已满：在它上面放一个新的空根，再分裂原来的根，把它中间的分隔关键字 ${old.keys[t - 1]!.value} 移上去，这样树在顶部长高一层。`,
          },
    );
    on.grow({ newRoot: s.id });
    tree = withNodes({ ...tree, nextNode: tree.nextNode + 1, root: s.id }, s);
    tree = isLeaf(old)
      ? splitLeaf(tree, s.id, 0, on)
      : splitInner(tree, s.id, 0, on);
    on.pointer({ name: 'x', node: s.id });
  }
  for (let x = tree.root; ;) {
    let n = nodeOf(tree, x);
    if (isLeaf(n)) {
      let i = 0;
      while (i < n.keys.length && n.keys[i]!.value < k) i++;
      const key: BKey = { id: `k${tree.nextKey}`, value: k };
      step('leaf', {
        en: `${show(n)} is a leaf: insert ${k} at position ${i}.`,
        zh: `${show(n)} 是叶子：把 ${k} 插入到位置 ${i}。`,
      });
      on.pointer({ name: 'x', node: n.id }).insertKey({
        node: n.id,
        index: i,
        key,
      });
      return withNodes(
        { ...tree, nextKey: tree.nextKey + 1 },
        { ...n, keys: [...n.keys.slice(0, i), key, ...n.keys.slice(i)] },
      );
    }
    let i = route(n, k);
    const child = nodeOf(tree, n.children[i]!);
    if (full(child)) {
      const middle = child.keys[t - 1]!.value;
      if (isLeaf(child)) {
        step('split-leaf', {
          en: `${placeOf(n, k, i)}, and child ${i}, the leaf ${show(child)}, is full: split it before going down. Its last ${t} keys move to a new leaf after it in the leaf chain, and a copy of ${middle} goes up into ${show(n)} as a separator, while ${middle} itself stays in the leaf.`,
          zh: `${placeOf(n, k, i)}，而第 ${i} 个孩子，叶子 ${show(child)}，已满：下去之前先分裂它。它的后 ${t} 个关键字移到叶子链表中紧随其后的新叶子，${middle} 的一个副本作为分隔关键字升入 ${show(n)}，${middle} 本身留在叶子中。`,
        });
        on.pointer({ name: 'x', node: n.id });
        tree = splitLeaf(tree, n.id, i, on);
      } else {
        step('split', {
          en: `${placeOf(n, k, i)}, and child ${i}, ${show(child)}, is full: split it before going down, moving its middle separator ${middle} up into ${show(n)}.`,
          zh: `${placeOf(n, k, i)}，而第 ${i} 个孩子 ${show(child)} 已满：下去之前先分裂它，把它中间的分隔关键字 ${middle} 移到 ${show(n)} 中。`,
        });
        on.pointer({ name: 'x', node: n.id });
        tree = splitInner(tree, n.id, i, on);
      }
      n = nodeOf(tree, x);
      if (k >= middle) i++;
    }
    step('down', {
      en: `${placeOf(n, k, i)}: go down to child ${i}.`,
      zh: `${placeOf(n, k, i)}：下到第 ${i} 个孩子。`,
    });
    on.pointer({ name: 'x', node: n.id });
    x = n.children[i]!;
  }
}

/** Two leaves, children `i` and `i + 1` of `x`, become one; their separator goes. */
function mergeLeaves(
  b: BPlusTree,
  xId: string,
  i: number,
  on: Handle<'btree'>,
): BPlusTree {
  const x = nodeOf(b, xId);
  const [l, r] = [nodeOf(b, x.children[i]!), nodeOf(b, x.children[i + 1]!)];
  on.merge({ node: x.id, index: i, drop: true });
  return without(
    withNodes(
      b,
      {
        ...x,
        keys: x.keys.filter((_, k) => k !== i),
        children: x.children.filter((_, k) => k !== i + 1),
      },
      { ...l, keys: [...l.keys, ...r.keys] },
    ),
    r.id,
  );
}

/** Inner nodes merge as in a B-tree, around their separator. */
function mergeInner(
  b: BPlusTree,
  xId: string,
  i: number,
  on: Handle<'btree'>,
): BPlusTree {
  const x = nodeOf(b, xId);
  const [l, r] = [nodeOf(b, x.children[i]!), nodeOf(b, x.children[i + 1]!)];
  on.merge({ node: x.id, index: i });
  return without(
    withNodes(
      b,
      {
        ...x,
        keys: x.keys.filter((_, k) => k !== i),
        children: x.children.filter((_, k) => k !== i + 1),
      },
      {
        ...l,
        keys: [...l.keys, x.keys[i]!, ...r.keys],
        children: [...l.children, ...r.children],
      },
    ),
    r.id,
  );
}

/**
 * The leaf, child `i` of `x`, takes its sibling's nearest key; the
 * separator between them keeps its cell and takes the value of the right
 * leaf's new first key.
 */
function borrowLeaf(
  b: BPlusTree,
  xId: string,
  i: number,
  from: 'left' | 'right',
  on: Handle<'btree'>,
): BPlusTree {
  const x = nodeOf(b, xId);
  const c = nodeOf(b, x.children[i]!);
  const right = from === 'right';
  const sib = nodeOf(b, x.children[right ? i + 1 : i - 1]!);
  const sep = right ? i : i - 1;
  on.borrow({ node: x.id, child: i, from, relabel: true });
  const moved = right ? sib.keys[0]! : sib.keys.at(-1)!;
  const rest = right ? sib.keys.slice(1) : sib.keys.slice(0, -1);
  const value = right ? rest[0]!.value : moved.value;
  return withNodes(
    b,
    { ...x, keys: x.keys.map((k, j) => (j === sep ? { ...k, value } : k)) },
    { ...c, keys: right ? [...c.keys, moved] : [moved, ...c.keys] },
    { ...sib, keys: rest },
  );
}

/** The inner node, child `i` of `x`, takes a separator through `x`, as in a B-tree. */
function borrowInner(
  b: BPlusTree,
  xId: string,
  i: number,
  from: 'left' | 'right',
  on: Handle<'btree'>,
): BPlusTree {
  const x = nodeOf(b, xId);
  const c = nodeOf(b, x.children[i]!);
  const right = from === 'right';
  const sib = nodeOf(b, x.children[right ? i + 1 : i - 1]!);
  const sep = right ? i : i - 1;
  on.borrow({ node: x.id, child: i, from });
  const up = right ? sib.keys[0]! : sib.keys.at(-1)!;
  return withNodes(
    b,
    { ...x, keys: x.keys.map((k, j) => (j === sep ? up : k)) },
    right
      ? {
          ...c,
          keys: [...c.keys, x.keys[sep]!],
          children: [...c.children, sib.children[0]!],
        }
      : {
          ...c,
          keys: [x.keys[sep]!, ...c.keys],
          children: [sib.children.at(-1)!, ...c.children],
        },
    right
      ? { ...sib, keys: sib.keys.slice(1), children: sib.children.slice(1) }
      : {
          ...sib,
          keys: sib.keys.slice(0, -1),
          children: sib.children.slice(0, -1),
        },
  );
}

/** A root left with no separators gives way to its one child. */
function shrinkRoot(b: BPlusTree, run: BRun): BPlusTree {
  const root = nodeOf(b, b.root);
  if (root.keys.length > 0 || isLeaf(root)) return b;
  const child = root.children[0]!;
  run.step('shrink', {
    en: `The root has no separators left: its one child ${show(nodeOf(b, child))} becomes the root, and the tree loses a level at the top.`,
    zh: `根已经没有分隔关键字了：它唯一的孩子 ${show(nodeOf(b, child))} 成为根，树在顶部降低一层。`,
  });
  run.on.shrink().pointer({ name: 'x', node: child });
  return { ...without(b, root.id), root: child };
}

/**
 * Deletion, one pass: every node the walk enters below the root has at
 * least t keys first, so the key can always leave its leaf.
 */
export function remove(b: BPlusTree, k: number, run: BRun): BPlusTree {
  const { on, step } = run;
  const t = b.t;
  let tree = b;
  for (let x = tree.root; ;) {
    const n = nodeOf(tree, x);
    if (isLeaf(n)) {
      const at = n.keys.findIndex((key) => key.value === k);
      if (at < 0) {
        step('missing', {
          en: `${k} is not in the leaf ${show(n)}, so it is not in the tree: nothing changes.`,
          zh: `${k} 不在叶子 ${show(n)} 中，所以不在树中：什么都不变。`,
        });
        on.pointer({ name: 'x', node: n.id });
        return tree;
      }
      const stale = [...tree.nodes.values()].some(
        (m) => !isLeaf(m) && m.keys.some((s) => s.value === k),
      );
      step('remove', {
        en: `${k} is in the leaf ${show(n)}: remove it.${stale ? ` The separator ${k} above stays: it still routes every search correctly.` : ''}`,
        zh: `${k} 在叶子 ${show(n)} 中：删除它。${stale ? `上面的分隔关键字 ${k} 保留：它仍然能正确地引导查找。` : ''}`,
      });
      on.pointer({ name: 'x', node: n.id }).removeKey({ key: n.keys[at]!.id });
      return withNodes(tree, { ...n, keys: n.keys.filter((_, j) => j !== at) });
    }
    const i = route(n, k);
    const c = nodeOf(tree, n.children[i]!);
    const place = placeOf(n, k, i);
    if (c.keys.length > t - 1) {
      step('down', {
        en: `${place}: go down to child ${i}, ${show(c)}, which has more than t − 1 keys.`,
        zh: `${place}：下到第 ${i} 个孩子 ${show(c)}，它的关键字多于 t − 1 个。`,
      });
      on.pointer({ name: 'x', node: n.id });
      x = c.id;
      continue;
    }
    const left = i > 0 ? nodeOf(tree, n.children[i - 1]!) : undefined;
    const right =
      i < n.children.length - 1 ? nodeOf(tree, n.children[i + 1]!) : undefined;
    const leaf = isLeaf(c);
    const why = {
      en: `${place}, so ${k} would be under child ${i}, ${show(c)}, which has only t − 1 = ${t - 1} key${t - 1 === 1 ? '' : 's'}.`,
      zh: `${place}，所以 ${k} 应在第 ${i} 个孩子 ${show(c)} 下面，而它只有 t − 1 = ${t - 1} 个关键字。`,
    };
    let target = c.id;
    if (left !== undefined && left.keys.length >= t) {
      const last = left.keys.at(-1)!.value;
      step(
        leaf ? 'borrow-leaf' : 'borrow',
        leaf
          ? {
              en: `${why.en} Its left sibling ${show(left)} has a key to spare: its last key ${last} moves into the leaf, and the separator between them becomes ${last}.`,
              zh: `${why.zh}它的左兄弟 ${show(left)} 有多余的关键字，向它借一个：它的最后一个关键字 ${last} 移入这个叶子，两者之间的分隔关键字改为 ${last}。`,
            }
          : {
              en: `${why.en} Its left sibling ${show(left)} has a separator to spare: ${last} moves up, and ${n.keys[i - 1]!.value} moves down, with the sibling's last child.`,
              zh: `${why.zh}它的左兄弟 ${show(left)} 有多余的分隔关键字，向它借一个：${last} 上移，${n.keys[i - 1]!.value} 下移，兄弟的最后一个孩子也随之移过来。`,
            },
      );
      on.pointer({ name: 'x', node: n.id });
      tree = leaf
        ? borrowLeaf(tree, n.id, i, 'left', on)
        : borrowInner(tree, n.id, i, 'left', on);
    } else if (right !== undefined && right.keys.length >= t) {
      const first = right.keys[0]!.value;
      step(
        leaf ? 'borrow-leaf' : 'borrow',
        leaf
          ? {
              en: `${why.en} Its right sibling ${show(right)} has a key to spare: its first key ${first} moves into the leaf, and the separator between them becomes ${right.keys[1]!.value}, the right leaf's new first key.`,
              zh: `${why.zh}它的右兄弟 ${show(right)} 有多余的关键字，向它借一个：它的第一个关键字 ${first} 移入这个叶子，两者之间的分隔关键字改为右边叶子新的第一个关键字 ${right.keys[1]!.value}。`,
            }
          : {
              en: `${why.en} Its right sibling ${show(right)} has a separator to spare: ${first} moves up, and ${n.keys[i]!.value} moves down, with the sibling's first child.`,
              zh: `${why.zh}它的右兄弟 ${show(right)} 有多余的分隔关键字，向它借一个：${first} 上移，${n.keys[i]!.value} 下移，兄弟的第一个孩子也随之移过来。`,
            },
      );
      on.pointer({ name: 'x', node: n.id });
      tree = leaf
        ? borrowLeaf(tree, n.id, i, 'right', on)
        : borrowInner(tree, n.id, i, 'right', on);
    } else {
      const at = right !== undefined ? i : i - 1;
      const sep = n.keys[at]!.value;
      const side =
        right !== undefined
          ? { en: 'right', zh: '右' }
          : { en: 'left', zh: '左' };
      const siblings =
        left !== undefined && right !== undefined
          ? { en: 'do both its siblings', zh: '它的两个兄弟也是' }
          : { en: 'does its one sibling', zh: '它唯一的兄弟也是' };
      target = n.children[at]!;
      step(
        leaf ? 'merge-leaves' : 'merge',
        leaf
          ? {
              en: `${why.en} So ${siblings.en}: merge it with its ${side.en} sibling into one leaf, and drop the separator ${sep} between them.`,
              zh: `${why.zh}${siblings.zh}：把它和${side.zh}兄弟合并成一个叶子，并去掉两者之间的分隔关键字 ${sep}。`,
            }
          : {
              en: `${why.en} So ${siblings.en}: merge it with its ${side.en} sibling and the separator ${sep} between them.`,
              zh: `${why.zh}${siblings.zh}：把它和${side.zh}兄弟以及夹在中间的分隔关键字 ${sep} 合并。`,
            },
      );
      on.pointer({ name: 'x', node: n.id });
      tree = leaf
        ? mergeLeaves(tree, n.id, at, on)
        : mergeInner(tree, n.id, at, on);
      tree = shrinkRoot(tree, run);
    }
    x = target;
  }
}
