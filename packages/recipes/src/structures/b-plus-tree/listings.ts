/**
 * The code of B+ tree search, range search, insertion and deletion (ADR
 * 0046), in pseudocode in CLRS's conventions, with indices from 0, and in
 * Python that runs as it stands with only the language itself. CLRS has
 * no B+ tree procedures; these are written for this project, and their
 * step names are `@anchor`s on the matching lines of both languages. A
 * node has `keys`, its children `c` (none for a leaf) and, for a leaf,
 * `next`, the next leaf; a tree has its `root` and minimum degree `t`.
 * Joined in a sequence, the Python listings define each name once.
 */
import { listing } from '../../snippet.ts';

export const BP_SEARCH = listing('search', {
  pseudocode: `
    B-PLUS-TREE-SEARCH(T, k)
        x = T.root
        while not x.leaf
            i = the number of separators of x at most k
            x = x.c[i]  // @down
        i = 0  // @leaf
        while i < x.n and x.key[i] < k
            i = i + 1
        if i < x.n and x.key[i] == k
            return (x, i)  // @found
        return NIL  // @missing
  `,
  python: `
    def bplus_search(tree, k):
        x = tree.root
        while x.c:
            i = 0
            while i < len(x.keys) and k >= x.keys[i]:
                i += 1
            x = x.c[i]  # @down
        i = 0  # @leaf
        while i < len(x.keys) and x.keys[i] < k:
            i += 1
        if i < len(x.keys) and x.keys[i] == k:
            return x, i  # @found
        return None  # @missing
  `,
});

export const BP_RANGE_SEARCH = listing('range-search', {
  pseudocode: `
    B-PLUS-TREE-RANGE-SEARCH(T, lo, hi)
        x = T.root
        while not x.leaf
            i = the number of separators of x at most lo
            x = x.c[i]  // @down
        S = an empty list  // @leaf
        while TRUE
            append to S the keys of x from lo to hi  // @report
            if x.next == NIL or x.key[x.n - 1] > hi
                return S  // @done
            x = x.next  // @next
  `,
  python: `
    def bplus_range_search(tree, lo, hi):
        x = tree.root
        while x.c:
            i = 0
            while i < len(x.keys) and lo >= x.keys[i]:
                i += 1
            x = x.c[i]  # @down
        found = []  # @leaf
        while True:
            found += [k for k in x.keys if lo <= k <= hi]  # @report
            if x.next is None or x.keys[-1] > hi:
                return found  # @done
            x = x.next  # @next
  `,
});

export const BP_INSERT = listing('insert', {
  pseudocode: `
    B-PLUS-TREE-INSERT(T, k)  // one pass down, splitting full nodes first
        if k is in the leaf where B-PLUS-TREE-SEARCH(T, k) ends
            return  // already in the tree  // @present
        r = T.root
        if r.n == 2t - 1
            s = a new node with no keys, s.c[0] = r; T.root = s  // @grow
            if r.leaf
                SPLIT-LEAF(s, 0)
            else SPLIT-INNER(s, 0)
        x = T.root
        while not x.leaf
            i = the number of separators of x at most k
            if x.c[i].n == 2t - 1
                if x.c[i].leaf
                    SPLIT-LEAF(x, i)  // @split-leaf
                else SPLIT-INNER(x, i)  // @split
                if k ≥ x.key[i]
                    i = i + 1
            x = x.c[i]  // @down
        insert k into x at its place  // @leaf

    SPLIT-LEAF(x, i)  // x.c[i] is a full leaf: 2t − 1 keys
        y = x.c[i]; z = a new leaf, after y in the leaf chain
        z takes y's last t keys; y keeps its first t − 1
        insert a copy of z.key[0] into x at i, and z into x's children at i + 1

    SPLIT-INNER(x, i)  // x.c[i] is a full inner node: 2t − 1 separators
        y = x.c[i]; z = a new node
        z takes y's last t − 1 separators and its last t children
        insert y.key[t − 1] into x at i, and z into x's children at i + 1
        y keeps its first t − 1 separators and t children
  `,
  python: `
    class Node:
        def __init__(self, keys=None, c=None):
            self.keys = keys or []
            self.c = c or []
            self.next = None

    def bplus_insert(tree, k):
        # one pass down, splitting full nodes first
        t = tree.t
        x = tree.root
        while x.c:
            i = 0
            while i < len(x.keys) and k >= x.keys[i]:
                i += 1
            x = x.c[i]
        if k in x.keys:
            return  # already in the tree  # @present
        r = tree.root
        if len(r.keys) == 2 * t - 1:
            tree.root = Node(c=[r])  # @grow
            if r.c:
                split_inner(tree.root, 0, t)
            else:
                split_leaf(tree.root, 0, t)
        x = tree.root
        while x.c:
            i = 0
            while i < len(x.keys) and k >= x.keys[i]:
                i += 1
            if len(x.c[i].keys) == 2 * t - 1:
                if not x.c[i].c:
                    split_leaf(x, i, t)  # @split-leaf
                else:
                    split_inner(x, i, t)  # @split
                if k >= x.keys[i]:
                    i += 1
            x = x.c[i]  # @down
        i = 0
        while i < len(x.keys) and x.keys[i] < k:
            i += 1
        x.keys.insert(i, k)  # @leaf

    def split_leaf(x, i, t):
        y = x.c[i]
        z = Node(keys=y.keys[t - 1:])
        z.next, y.next = y.next, z
        y.keys = y.keys[:t - 1]
        x.keys.insert(i, z.keys[0])
        x.c.insert(i + 1, z)

    def split_inner(x, i, t):
        y = x.c[i]
        z = Node(keys=y.keys[t:], c=y.c[t:])
        x.keys.insert(i, y.keys[t - 1])
        x.c.insert(i + 1, z)
        y.keys, y.c = y.keys[:t - 1], y.c[:t]
  `,
});

export const BP_DELETE = listing('delete', {
  pseudocode: `
    B-PLUS-TREE-DELETE(T, k)  // each node entered below the root has at least t keys
        x = T.root
        while not x.leaf
            i = the number of separators of x at most k
            if x.c[i].n == t - 1
                if a sibling of x.c[i] has at least t keys
                    if x.c[i].leaf
                        move its nearest key into x.c[i]; relabel their separator  // @borrow-leaf
                    else move a separator through x, as in a B-tree  // @borrow
                else
                    if x.c[i] is the last child
                        i = i - 1
                    if x.c[i].leaf
                        join x.c[i + 1] to x.c[i] and drop x.key[i]  // @merge-leaves
                    else join x.c[i], x.key[i] and x.c[i + 1], as in a B-tree  // @merge
                    if x == T.root and x.n == 0
                        T.root = x.c[i]  // the tree loses a level  // @shrink
            x = x.c[i]  // @down
        if k is in x
            remove k from x; a separator equal to k may stay  // @remove
        else return  // k is not in the tree  // @missing
  `,
  python: `
    def bplus_delete(tree, k):
        # each node entered below the root has at least t keys
        t = tree.t
        x = tree.root
        while x.c:
            i = 0
            while i < len(x.keys) and k >= x.keys[i]:
                i += 1
            if len(x.c[i].keys) == t - 1:
                side = spare_side(x, i, t)
                if side is not None:
                    if not x.c[i].c:
                        borrow_leaf(x, i, side)  # @borrow-leaf
                    else:
                        borrow_inner(x, i, side)  # @borrow
                else:
                    if i == len(x.c) - 1:
                        i -= 1
                    if not x.c[i].c:
                        merge_leaves(x, i)  # @merge-leaves
                    else:
                        merge_inner(x, i)  # @merge
                    if x is tree.root and not x.keys:
                        tree.root = x.c[i]  # the tree loses a level  # @shrink
            x = x.c[i]  # @down
        if k in x.keys:
            x.keys.remove(k)  # a separator equal to k may stay  # @remove
        else:
            return  # k is not in the tree  # @missing

    def spare_side(x, i, t):
        if i > 0 and len(x.c[i - 1].keys) >= t:
            return "left"
        if i + 1 < len(x.c) and len(x.c[i + 1].keys) >= t:
            return "right"
        return None

    def borrow_leaf(x, i, side):
        y = x.c[i]
        if side == "left":
            y.keys.insert(0, x.c[i - 1].keys.pop())
            x.keys[i - 1] = y.keys[0]
        else:
            y.keys.append(x.c[i + 1].keys.pop(0))
            x.keys[i] = x.c[i + 1].keys[0]

    def borrow_inner(x, i, side):
        y = x.c[i]
        if side == "left":
            s = x.c[i - 1]
            y.keys.insert(0, x.keys[i - 1])
            y.c.insert(0, s.c.pop())
            x.keys[i - 1] = s.keys.pop()
        else:
            s = x.c[i + 1]
            y.keys.append(x.keys[i])
            y.c.append(s.c.pop(0))
            x.keys[i] = s.keys.pop(0)

    def merge_leaves(x, i):
        y, z = x.c[i], x.c.pop(i + 1)
        x.keys.pop(i)
        y.keys += z.keys
        y.next = z.next

    def merge_inner(x, i):
        y, z = x.c[i], x.c.pop(i + 1)
        y.keys += [x.keys.pop(i)] + z.keys
        y.c += z.c
  `,
});
