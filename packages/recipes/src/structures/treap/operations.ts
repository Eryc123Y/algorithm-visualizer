/**
 * Treap operations (`search`, `insert`, `delete`) recorded step by step on
 * a `tree` handle. Priorities are annotated on every node (`p=<priority>`)
 * from the first step of each operation using `afterFirstStep`.
 */
import type { Handle } from '../../recorder.ts';
import { MAX_SIZE, type Applied } from '../../structure.ts';
import { afterFirstStep, type Trace } from '../../trace.ts';
import {
  attach,
  defaultPriority,
  find,
  nodeOf,
  removeNode,
  rotate,
  sideOf,
  type Side,
  type TreapState,
} from './model.ts';

export type On = Handle<'tree'>;

const SIDE_ZH = { left: '左', right: '右' } as const;
const POINTERS = ['x', 'z', 'p'] as const;

/** Clears pointers an earlier operation may have left behind. */
export function clearPointers(on: On): void {
  for (const name of POINTERS) on.pointer({ name, node: null });
}

const note = (on: On, id: string, priority: number) =>
  on.annotate({ node: id, text: `p=${priority}` });

/** Annotates every existing node with its priority on the first step. */
function withPriorities(s: TreapState, trace: Trace, on: On): Trace {
  return afterFirstStep(trace, () => {
    for (const [id, n] of s.nodes) note(on, id, n.priority);
  });
}

/** Searches for `key` from the root without modifying the treap. */
export function search(
  s: TreapState,
  key: number,
  trace: Trace,
  on: On,
): Applied<TreapState> {
  const marked = withPriorities(s, trace, on);
  for (let at = s.root; at !== null;) {
    const n = nodeOf(s, at);
    if (n.key === key) {
      marked.step('found', {
        en: `Found ${key} (priority ${n.priority}).`,
        zh: `找到 ${key}（优先级 ${n.priority}）。`,
      });
      on.pointer({ name: 'x', node: at }).settle({ node: at });
      return { state: s, result: true };
    }
    const side: Side = key < n.key ? 'left' : 'right';
    marked.step('go', {
      en: `${key} ${side === 'left' ? '<' : '>'} ${n.key}: go ${side}.`,
      zh: `${key} ${side === 'left' ? '<' : '>'} ${n.key}：往${SIDE_ZH[side]}走。`,
    });
    on.pointer({ name: 'x', node: at }).highlight({ nodes: [at] });
    at = n[side];
  }
  marked.step('missing', {
    en: `Reached an empty spot: ${key} is not in the tree.`,
    zh: `到达空位：${key} 不在树中。`,
  });
  on.pointer({ name: 'x', node: null });
  return { state: s, result: false };
}

/**
 * Inserts `(key, priority)` as a leaf by BST order, then rotates up while
 * its priority is strictly smaller than its parent's priority.
 */
export function insert(
  s: TreapState,
  key: number,
  priority: number | undefined,
  trace: Trace,
  on: On,
): Applied<TreapState> {
  const p = priority ?? defaultPriority(key);
  if (s.nodes.size >= MAX_SIZE && find(s, key) === null)
    throw new RangeError(`The tree is full: it holds at most ${MAX_SIZE} keys`);
  const marked = withPriorities(s, trace, on);
  let parent: string | null = null;
  let side: Side = 'left';
  for (let at = s.root; at !== null;) {
    const n = nodeOf(s, at);
    if (key === n.key) {
      marked.step('present', {
        en: `${key} is already in the tree: nothing changes.`,
        zh: `${key} 已经在树中：什么都不变。`,
      });
      on.pointer({ name: 'x', node: at }).highlight({ nodes: [at] });
      return { state: s, result: null };
    }
    side = key < n.key ? 'left' : 'right';
    marked.step('go', {
      en: `${key} ${side === 'left' ? '<' : '>'} ${n.key}: go ${side}.`,
      zh: `${key} ${side === 'left' ? '<' : '>'} ${n.key}：往${SIDE_ZH[side]}走。`,
    });
    on.pointer({ name: 'x', node: at }).highlight({ nodes: [at] });
    parent = at;
    at = n[side];
  }
  const z = `n${s.next}`;
  let tree: TreapState = {
    ...s,
    next: s.next + 1,
    nodes: new Map(s.nodes).set(z, {
      key,
      priority: p,
      left: null,
      right: null,
      parent,
    }),
  };
  tree = attach(tree, parent, side, z);
  marked.step(
    'new',
    parent === null
      ? {
          en: `The tree is empty: ${key} (priority ${p}) becomes the root.`,
          zh: `树是空的：${key}（优先级 ${p}）成为根。`,
        }
      : {
          en: `Insert ${key} (priority ${p}) as the ${side} child of ${nodeOf(tree, parent).key}.`,
          zh: `把 ${key}（优先级 ${p}）插入为 ${nodeOf(tree, parent).key} 的${SIDE_ZH[side]}孩子。`,
        },
  );
  on.addNode({
    node: { id: z, value: key },
    parent,
    ...(parent === null ? {} : { slot: side }),
  });
  note(on, z, p);
  on.pointer({ name: 'x', node: null });
  if (parent === null) {
    on.highlight({ nodes: [z] });
    return { state: tree, result: null };
  }
  on.pointer({ name: 'z', node: z }).highlight({ nodes: [z] });

  for (;;) {
    const up = nodeOf(tree, z).parent;
    if (up === null) break;
    const pn = nodeOf(tree, up);
    if (!(p < pn.priority)) break;
    const zSide = sideOf(tree, z)!;
    const direction: Side = zSide === 'left' ? 'right' : 'left';
    marked.step(direction === 'right' ? 'rotate-right' : 'rotate-left', {
      en: `${key} (priority ${p}) < parent ${pn.key} (priority ${pn.priority}): rotate ${pn.key} ${direction} to lift ${key}.`,
      zh: `${key}（优先级 ${p}）< 父节点 ${pn.key}（优先级 ${pn.priority}）：将 ${pn.key} ${direction === 'right' ? '右旋' : '左旋'}，提升 ${key}。`,
    });
    on.pointer({ name: 'z', node: z })
      .pointer({ name: 'p', node: up })
      .compare({ a: z, b: up })
      .rotate({ node: up, direction });
    tree = rotate(tree, up, direction);
  }

  const finalParent = nodeOf(tree, z).parent;
  marked.step(
    'done',
    finalParent === null
      ? {
          en: `${key} is now the root; heap order holds.`,
          zh: `${key} 现在是根；堆序成立。`,
        }
      : {
          en: `Parent ${nodeOf(tree, finalParent).key} has priority ${nodeOf(tree, finalParent).priority} ≤ ${p}: heap order holds.`,
          zh: `父节点 ${nodeOf(tree, finalParent).key} 的优先级 ${nodeOf(tree, finalParent).priority} ≤ ${p}：堆序成立。`,
        },
  );
  on.pointer({ name: 'p', node: null }).pointer({ name: 'z', node: null });
  if (finalParent !== null) on.compare({ a: z, b: finalParent });
  else on.highlight({ nodes: [z] });
  return { state: tree, result: null };
}

/**
 * Deletes `key` by rotating the target down along the child with smaller
 * priority until it has at most one child, then splicing it out.
 */
export function remove(
  s: TreapState,
  key: number,
  trace: Trace,
  on: On,
): Applied<TreapState> {
  const marked = withPriorities(s, trace, on);
  let z = s.root;
  while (z !== null && key !== nodeOf(s, z).key) {
    const n = nodeOf(s, z);
    const side: Side = key < n.key ? 'left' : 'right';
    marked.step('find', {
      en: `${key} ${side === 'left' ? '<' : '>'} ${n.key}: go ${side}.`,
      zh: `${key} ${side === 'left' ? '<' : '>'} ${n.key}：往${SIDE_ZH[side]}走。`,
    });
    on.pointer({ name: 'z', node: z }).highlight({ nodes: [z] });
    z = n[side];
  }
  if (z === null) {
    marked.step('missing', {
      en: `Reached an empty spot: ${key} is not in the tree.`,
      zh: `到达空位：${key} 不在树中。`,
    });
    on.pointer({ name: 'z', node: null });
    return { state: s, result: false };
  }

  let tree = s;
  for (;;) {
    const zn = nodeOf(tree, z);
    if (zn.left === null || zn.right === null) break;
    const leftId = zn.left;
    const rightId = zn.right;
    const ln = nodeOf(tree, leftId);
    const rn = nodeOf(tree, rightId);
    if (ln.priority <= rn.priority) {
      marked.step('rotate-right', {
        en: `${zn.key} has two children; left ${ln.key} (priority ${ln.priority}) ≤ right ${rn.key} (priority ${rn.priority}): rotate ${zn.key} right.`,
        zh: `${zn.key} 有两个孩子；左孩子 ${ln.key}（优先级 ${ln.priority}）≤ 右孩子 ${rn.key}（优先级 ${rn.priority}）：将 ${zn.key} 右旋。`,
      });
      on.pointer({ name: 'z', node: z })
        .compare({ a: leftId, b: rightId })
        .rotate({ node: z, direction: 'right' });
      tree = rotate(tree, z, 'right');
    } else {
      marked.step('rotate-left', {
        en: `${zn.key} has two children; right ${rn.key} (priority ${rn.priority}) < left ${ln.key} (priority ${ln.priority}): rotate ${zn.key} left.`,
        zh: `${zn.key} 有两个孩子；右孩子 ${rn.key}（优先级 ${rn.priority}）< 左孩子 ${ln.key}（优先级 ${ln.priority}）：将 ${zn.key} 左旋。`,
      });
      on.pointer({ name: 'z', node: z })
        .compare({ a: leftId, b: rightId })
        .rotate({ node: z, direction: 'left' });
      tree = rotate(tree, z, 'left');
    }
  }

  const zn = nodeOf(tree, z);
  const [anchor, child] =
    zn.left === null
      ? (['no-left', zn.right] as const)
      : (['no-right', zn.left] as const);
  marked.step(
    anchor,
    child === null
      ? {
          en: `${key} is a leaf: remove it.`,
          zh: `${key} 是叶子：删去它。`,
        }
      : {
          en: `${key} has one child: ${nodeOf(tree, child).key} takes its place.`,
          zh: `${key} 只有一个孩子：由 ${nodeOf(tree, child).key} 取代它的位置。`,
        },
  );
  const parent = zn.parent;
  const side = sideOf(tree, z) ?? 'left';
  on.pointer({ name: 'z', node: null });
  if (child !== null) {
    if (parent === null) on.detach({ node: child });
    else on.setChild({ parent, child, slot: side });
  }
  on.removeNode({ node: z });
  tree = attach(tree, parent, side, child);
  tree = removeNode(tree, z);
  return { state: tree, result: true };
}
