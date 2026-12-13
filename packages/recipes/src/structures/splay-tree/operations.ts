/**
 * Bottom-up splay tree operations (`search`, `insert`, `delete`) recorded step
 * by step on a `tree` handle with explicit `zig`, `zig-zig` and `zig-zag`
 * rotations, `detach` and `setChild` for the split-and-join deletion, and
 * `x`, `p`, `g` pointer markers.
 */
import type { Handle } from '../../recorder.ts';
import { MAX_SIZE, type Applied } from '../../structure.ts';
import type { Trace } from '../../trace.ts';
import {
  attach,
  find,
  maximum,
  nodeOf,
  other,
  removeNode,
  rotate,
  sideOf,
  withNode,
  type Side,
  type SplayState,
} from './model.ts';

export type On = Handle<'tree'>;

const SIDE_ZH = { left: '左', right: '右' } as const;
const ROTATE_ZH = { left: '左旋', right: '右旋' } as const;
const POINTERS = ['x', 'p', 'g'] as const;

/** Clears pointers an earlier operation may have left behind. */
export function clearPointers(on: On): void {
  for (const name of POINTERS) on.pointer({ name, node: null });
}

/**
 * Bottom-up splay: rotates `x` up to the root of its tree (where `parent`
 * is null) using explicit `zig`, `zig-zig` and `zig-zag` steps.
 */
function splay(
  s: SplayState,
  x: string,
  trace: Trace,
  on: On,
  options: { readonly settle?: boolean; readonly inSubtree?: boolean } = {},
): SplayState {
  let tree = s;
  let moved = false;
  for (;;) {
    const p = nodeOf(tree, x).parent;
    if (p === null) break;
    moved = true;
    const xk = nodeOf(tree, x).key;
    const pk = nodeOf(tree, p).key;
    const g = nodeOf(tree, p).parent;
    const xSide = sideOf(tree, x)!;
    if (g === null) {
      const dir = other(xSide);
      trace.step('zig', {
        en: `Zig: ${xk} is the ${xSide} child of root ${pk}; rotate ${pk} ${dir}.`,
        zh: `单旋：${xk} 是根 ${pk} 的${SIDE_ZH[xSide]}孩子；将 ${pk} ${ROTATE_ZH[dir]}。`,
      });
      on.pointer({ name: 'x', node: x })
        .pointer({ name: 'p', node: p })
        .pointer({ name: 'g', node: null })
        .compare({ a: x, b: p })
        .rotate({ node: p, direction: dir });
      tree = rotate(tree, p, dir);
      break;
    }
    const gk = nodeOf(tree, g).key;
    const pSide = sideOf(tree, p)!;
    if (xSide === pSide) {
      const dir = other(xSide);
      trace.step('zig-zig', {
        en: `Zig-zig (${xSide}-${pSide}): rotate ${gk} ${dir}, then rotate ${pk} ${dir} to lift ${xk}.`,
        zh: `一字型双旋（${SIDE_ZH[xSide]}${SIDE_ZH[pSide]}）：先将 ${gk} ${ROTATE_ZH[dir]}，再将 ${pk} ${ROTATE_ZH[dir]}，提升 ${xk}。`,
      });
      on.pointer({ name: 'x', node: x })
        .pointer({ name: 'p', node: p })
        .pointer({ name: 'g', node: g })
        .compare({ a: x, b: g })
        .highlight({ nodes: [p] })
        .rotate({ node: g, direction: dir })
        .rotate({ node: p, direction: dir });
      tree = rotate(tree, g, dir);
      tree = rotate(tree, p, dir);
    } else {
      const dirP = other(xSide);
      const dirG = other(pSide);
      trace.step('zig-zag', {
        en: `Zig-zag (${pSide}-${xSide}): rotate ${pk} ${dirP}, then rotate ${gk} ${dirG} to lift ${xk}.`,
        zh: `之字型双旋（${SIDE_ZH[pSide]}${SIDE_ZH[xSide]}）：先将 ${pk} ${ROTATE_ZH[dirP]}，再将 ${gk} ${ROTATE_ZH[dirG]}，提升 ${xk}。`,
      });
      on.pointer({ name: 'x', node: x })
        .pointer({ name: 'p', node: p })
        .pointer({ name: 'g', node: g })
        .compare({ a: x, b: g })
        .highlight({ nodes: [p] })
        .rotate({ node: p, direction: dirP })
        .rotate({ node: g, direction: dirG });
      tree = rotate(tree, p, dirP);
      tree = rotate(tree, g, dirG);
    }
  }
  if (moved) {
    const xk = nodeOf(tree, x).key;
    trace.step(
      'done',
      options.inSubtree
        ? {
            en: `${xk} is now at the root of the left tree.`,
            zh: `${xk} 现在位于左子树的根部。`,
          }
        : {
            en: `${xk} is now at the root.`,
            zh: `${xk} 现在位于根部。`,
          },
    );
    on.pointer({ name: 'p', node: null })
      .pointer({ name: 'g', node: null })
      .pointer({ name: 'x', node: x });
    if (options.settle) on.settle({ node: x });
    else on.highlight({ nodes: [x] });
  }
  return tree;
}

/**
 * Searches for `key`, splaying the found node (or, if missing, the last
 * accessed node) to the root.
 */
export function search(
  s: SplayState,
  key: number,
  trace: Trace,
  on: On,
): Applied<SplayState> {
  if (s.root === null) {
    trace.step('missing', {
      en: `The tree is empty: ${key} is not in the tree.`,
      zh: `树是空的：${key} 不在树中。`,
    });
    clearPointers(on);
    return { state: s, result: false };
  }
  let last: string = s.root;
  for (let at: string | null = s.root; at !== null;) {
    last = at;
    const n = nodeOf(s, at);
    if (key === n.key) {
      const atRoot = n.parent === null;
      trace.step(
        'found',
        atRoot
          ? {
              en: `Found ${key} at the root.`,
              zh: `在根部找到 ${key}。`,
            }
          : {
              en: `Found ${key}; splay it to the root.`,
              zh: `找到 ${key}；将它伸展到根。`,
            },
      );
      on.pointer({ name: 'x', node: at });
      if (atRoot) {
        on.settle({ node: at });
        return { state: s, result: true };
      }
      on.highlight({ nodes: [at] });
      const splayed = splay(s, at, trace, on, { settle: true });
      return { state: splayed, result: true };
    }
    const side: Side = key < n.key ? 'left' : 'right';
    trace.step('go', {
      en: `${key} ${side === 'left' ? '<' : '>'} ${n.key}: go ${side}.`,
      zh: `${key} ${side === 'left' ? '<' : '>'} ${n.key}：往${SIDE_ZH[side]}走。`,
    });
    on.pointer({ name: 'x', node: at }).highlight({ nodes: [at] });
    at = n[side];
  }
  const ln = nodeOf(s, last);
  const atRoot = ln.parent === null;
  trace.step(
    'missing',
    atRoot
      ? {
          en: `Reached an empty spot: ${key} is not in the tree (${ln.key} is already the root).`,
          zh: `到达空位：${key} 不在树中（${ln.key} 已经是根）。`,
        }
      : {
          en: `Reached an empty spot: ${key} is not in the tree; splay the last visited node ${ln.key} to the root.`,
          zh: `到达空位：${key} 不在树中；将最后访问的节点 ${ln.key} 伸展到根。`,
        },
  );
  on.pointer({ name: 'x', node: last }).highlight({ nodes: [last] });
  const splayed = splay(s, last, trace, on);
  return { state: splayed, result: false };
}

/**
 * Inserts `key` by BST order and splays the new (or existing) node to the root.
 */
export function insert(
  s: SplayState,
  key: number,
  trace: Trace,
  on: On,
): Applied<SplayState> {
  if (s.nodes.size >= MAX_SIZE && find(s, key) === null)
    throw new RangeError(`The tree is full: it holds at most ${MAX_SIZE} keys`);
  if (s.root === null) {
    const z = `n${s.next}`;
    trace.step('root', {
      en: `The tree is empty: ${key} becomes the root.`,
      zh: `树是空的：${key} 成为根。`,
    });
    on.addNode({ node: { id: z, value: key }, parent: null });
    on.pointer({ name: 'x', node: z }).highlight({ nodes: [z] });
    const state: SplayState = {
      root: z,
      nodes: new Map(s.nodes).set(z, {
        key,
        left: null,
        right: null,
        parent: null,
      }),
      next: s.next + 1,
    };
    return { state, result: null };
  }

  let parent: string = s.root;
  let side: Side = 'left';
  for (let at: string | null = s.root; at !== null;) {
    const n = nodeOf(s, at);
    if (key === n.key) {
      const atRoot = n.parent === null;
      trace.step(
        'present',
        atRoot
          ? {
              en: `${key} is already at the root: nothing changes.`,
              zh: `${key} 已经在根部：什么都不变。`,
            }
          : {
              en: `${key} is already in the tree; splay it to the root.`,
              zh: `${key} 已经在树中；将它伸展到根。`,
            },
      );
      on.pointer({ name: 'x', node: at }).highlight({ nodes: [at] });
      const splayed = splay(s, at, trace, on);
      return { state: splayed, result: null };
    }
    side = key < n.key ? 'left' : 'right';
    trace.step('go', {
      en: `${key} ${side === 'left' ? '<' : '>'} ${n.key}: go ${side}.`,
      zh: `${key} ${side === 'left' ? '<' : '>'} ${n.key}：往${SIDE_ZH[side]}走。`,
    });
    on.pointer({ name: 'x', node: at }).highlight({ nodes: [at] });
    parent = at;
    at = n[side];
  }

  const z = `n${s.next}`;
  let tree: SplayState = {
    ...s,
    next: s.next + 1,
    nodes: new Map(s.nodes).set(z, {
      key,
      left: null,
      right: null,
      parent,
    }),
  };
  tree = attach(tree, parent, side, z);
  trace.step('new', {
    en: `Insert ${key} as the ${side} child of ${nodeOf(tree, parent).key}; now splay it to the root.`,
    zh: `把 ${key} 插入为 ${nodeOf(tree, parent).key} 的${SIDE_ZH[side]}孩子；再将它伸展到根。`,
  });
  on.addNode({ node: { id: z, value: key }, parent, slot: side });
  on.pointer({ name: 'x', node: z }).highlight({ nodes: [z] });
  const splayed = splay(tree, z, trace, on);
  return { state: splayed, result: null };
}

/**
 * Deletes `key`: splays it to the root, removes it (splitting into left and
 * right subtrees when both exist), splays the maximum of the left subtree to
 * its root, and joins the right subtree under it via `setChild`.
 */
export function remove(
  s: SplayState,
  key: number,
  trace: Trace,
  on: On,
): Applied<SplayState> {
  if (s.root === null) {
    trace.step('missing', {
      en: `The tree is empty: ${key} is not in the tree.`,
      zh: `树是空的：${key} 不在树中。`,
    });
    clearPointers(on);
    return { state: s, result: false };
  }

  let at: string | null = s.root;
  let last: string = s.root;
  while (at !== null && key !== nodeOf(s, at).key) {
    last = at;
    const n = nodeOf(s, at);
    const side: Side = key < n.key ? 'left' : 'right';
    trace.step('go', {
      en: `${key} ${side === 'left' ? '<' : '>'} ${n.key}: go ${side}.`,
      zh: `${key} ${side === 'left' ? '<' : '>'} ${n.key}：往${SIDE_ZH[side]}走。`,
    });
    on.pointer({ name: 'x', node: at }).highlight({ nodes: [at] });
    at = n[side];
  }

  if (at === null) {
    const ln = nodeOf(s, last);
    const atRoot = ln.parent === null;
    trace.step(
      'missing',
      atRoot
        ? {
            en: `Reached an empty spot: ${key} is not in the tree (${ln.key} is already the root).`,
            zh: `到达空位：${key} 不在树中（${ln.key} 已经是根）。`,
          }
        : {
            en: `Reached an empty spot: ${key} is not in the tree; splay the last visited node ${ln.key} to the root.`,
            zh: `到达空位：${key} 不在树中；将最后访问的节点 ${ln.key} 伸展到根。`,
          },
    );
    on.pointer({ name: 'x', node: last }).highlight({ nodes: [last] });
    const splayed = splay(s, last, trace, on);
    return { state: splayed, result: false };
  }

  const atRoot = nodeOf(s, at).parent === null;
  trace.step(
    'found',
    atRoot
      ? {
          en: `Found ${key} at the root.`,
          zh: `在根部找到 ${key}。`,
        }
      : {
          en: `Found ${key}; splay it to the root before deleting.`,
          zh: `找到 ${key}；删除前先将它伸展到根。`,
        },
  );
  on.pointer({ name: 'x', node: at }).highlight({ nodes: [at] });
  let tree = splay(s, at, trace, on);

  const rootNode = nodeOf(tree, at);
  const leftId = rootNode.left;
  const rightId = rootNode.right;

  if (leftId === null) {
    trace.step(
      'no-left',
      rightId === null
        ? {
            en: `${key} is the only node: remove it.`,
            zh: `${key} 是唯一的节点：删去它。`,
          }
        : {
            en: `${key} has no left subtree: its right child ${nodeOf(tree, rightId).key} becomes the root.`,
            zh: `${key} 没有左子树：由它的右孩子 ${nodeOf(tree, rightId).key} 成为新根。`,
          },
    );
    clearPointers(on);
    if (rightId !== null) on.detach({ node: rightId });
    on.removeNode({ node: at });
    tree = attach(tree, null, 'left', rightId);
    tree = removeNode(tree, at);
    return { state: tree, result: true };
  }

  if (rightId === null) {
    trace.step('no-right', {
      en: `${key} has no right subtree: its left child ${nodeOf(tree, leftId).key} becomes the root.`,
      zh: `${key} 没有右子树：由它的左孩子 ${nodeOf(tree, leftId).key} 成为新根。`,
    });
    clearPointers(on);
    on.detach({ node: leftId });
    on.removeNode({ node: at });
    tree = attach(tree, null, 'left', leftId);
    tree = removeNode(tree, at);
    return { state: tree, result: true };
  }

  // Split: remove the root so left and right subtrees become separate roots.
  trace.step('split', {
    en: `Remove root ${key}, splitting the tree into left (${nodeOf(tree, leftId).key}) and right (${nodeOf(tree, rightId).key}) subtrees.`,
    zh: `删除根 ${key}，把树拆分为左子树（根 ${nodeOf(tree, leftId).key}）和右子树（根 ${nodeOf(tree, rightId).key}）。`,
  });
  clearPointers(on);
  on.detach({ node: leftId })
    .detach({ node: rightId })
    .removeNode({ node: at });
  tree = withNode(tree, leftId, { parent: null });
  tree = withNode(tree, rightId, { parent: null });
  tree = { ...removeNode(tree, at), root: leftId };

  // Find maximum of left subtree and splay it to the root of the left tree.
  const maxId = maximum(tree, leftId);
  const maxKey = nodeOf(tree, maxId).key;
  trace.step(
    'max-left',
    maxId === leftId
      ? {
          en: `${maxKey} is already the maximum and root of the left subtree.`,
          zh: `${maxKey} 已经是左子树的最大值且位于左子树根部。`,
        }
      : {
          en: `Find maximum ${maxKey} in the left subtree and splay it to the left root.`,
          zh: `在左子树中找到最大值 ${maxKey}，并将其伸展到左子树的根。`,
        },
  );
  on.pointer({ name: 'x', node: maxId }).highlight({ nodes: [maxId] });
  tree = splay(tree, maxId, trace, on, { inSubtree: true });

  // Join: attach the right subtree as the right child of the splayed maximum.
  const rightKey = nodeOf(tree, rightId).key;
  trace.step('join', {
    en: `Join: attach the right subtree (${rightKey}) as the right child of ${maxKey}.`,
    zh: `合并：将右子树（根 ${rightKey}）接为 ${maxKey} 的右孩子。`,
  });
  clearPointers(on);
  on.setChild({ parent: maxId, child: rightId, slot: 'right' }).highlight({
    nodes: [maxId],
  });
  tree = attach(tree, maxId, 'right', rightId);
  return { state: tree, result: true };
}
