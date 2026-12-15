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
  cpp: `
    optional<pair<Node*, int>> bplusSearch(Tree& tree, long long k) {
        Node* x = tree.root;
        while (x->c.size() > 0) {
            int i = 0;
            while (i < x->keys.size() && k >= x->keys[i]) {
                i++;
            }
            x = x->c[i]; // @down
        }
        int i = 0; // @leaf
        while (i < x->keys.size() && k > x->keys[i]) {
            i++;
        }
        if (i < x->keys.size() && k == x->keys[i]) {
            return make_pair(x, i); // @found
        }
        return nullopt; // @missing
    }
  `,
  java: `
    static Hit bplusSearch(Tree tree, long k) {
        Node x = tree.root;
        while (x.c.size() > 0) {
            int i = 0;
            while (i < x.keys.size() && k >= x.keys.get(i)) {
                i++;
            }
            x = x.c.get(i); // @down
        }
        int i = 0; // @leaf
        while (i < x.keys.size() && k > x.keys.get(i)) {
            i++;
        }
        if (i < x.keys.size() && k == x.keys.get(i)) {
            return new Hit(x, i); // @found
        }
        return null; // @missing
    }
  `,
  javascript: `
    function bplusSearch(tree, k) {
        let x = tree.root;
        while (x.c.length > 0) {
            let i = 0;
            while (i < x.keys.length && k >= x.keys[i]) {
                i++;
            }
            x = x.c[i]; // @down
        }
        let i = 0; // @leaf
        while (i < x.keys.length && k > x.keys[i]) {
            i++;
        }
        if (i < x.keys.length && k === x.keys[i]) {
            return [x, i]; // @found
        }
        return null; // @missing
    }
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
  cpp: `
    vector<long long> bplusRangeSearch(Tree& tree, long long lo, long long hi) {
        Node* x = tree.root;
        while (x->c.size() > 0) {
            int i = 0;
            while (i < x->keys.size() && lo >= x->keys[i]) {
                i++;
            }
            x = x->c[i]; // @down
        }
        vector<long long> found; // @leaf
        while (true) {
            for (long long k : x->keys) {
                if (lo <= k && k <= hi) {
                    found.push_back(k); // @report
                }
            }
            if (x->next == nullptr || x->keys[x->keys.size() - 1] > hi) {
                return found; // @done
            }
            x = x->next; // @next
        }
    }
  `,
  java: `
    static List<Long> bplusRangeSearch(Tree tree, long lo, long hi) {
        Node x = tree.root;
        while (x.c.size() > 0) {
            int i = 0;
            while (i < x.keys.size() && lo >= x.keys.get(i)) {
                i++;
            }
            x = x.c.get(i); // @down
        }
        List<Long> found = new ArrayList<>(); // @leaf
        while (true) {
            for (long k : x.keys) {
                if (lo <= k && k <= hi) {
                    found.add(k); // @report
                }
            }
            if (x.next == null || x.keys.get(x.keys.size() - 1) > hi) {
                return found; // @done
            }
            x = x.next; // @next
        }
    }
  `,
  javascript: `
    function bplusRangeSearch(tree, lo, hi) {
        let x = tree.root;
        while (x.c.length > 0) {
            let i = 0;
            while (i < x.keys.length && lo >= x.keys[i]) {
                i++;
            }
            x = x.c[i]; // @down
        }
        const found = []; // @leaf
        while (true) {
            for (const k of x.keys) {
                if (lo <= k && k <= hi) {
                    found.push(k); // @report
                }
            }
            if (x.next === null || x.keys[x.keys.length - 1] > hi) {
                return found; // @done
            }
            x = x.next; // @next
        }
    }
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
  cpp: `
    void splitInner(Node* x, int i, int t) {
        Node* y = x->c[i];
        Node* z = new Node();
        z->keys.assign(y->keys.begin() + t, y->keys.end());
        x->keys.insert(x->keys.begin() + i, y->keys[t - 1]);
        x->c.insert(x->c.begin() + i + 1, z);
        y->keys.resize(t - 1);
        if (y->c.size() > 0) {
            z->c.assign(y->c.begin() + t, y->c.end());
            y->c.resize(t);
        }
    }

    void splitLeaf(Node* x, int i, int t) {
        Node* y = x->c[i];
        Node* z = new Node();
        z->keys.assign(y->keys.begin() + t - 1, y->keys.end());
        z->next = y->next;
        y->next = z;
        y->keys.resize(t - 1);
        x->keys.insert(x->keys.begin() + i, z->keys[0]);
        x->c.insert(x->c.begin() + i + 1, z);
    }

    void bplusInsert(Tree& tree, long long k) {
        int t = tree.t;
        Node* x = tree.root;
        while (x->c.size() > 0) {
            int i = 0;
            while (i < x->keys.size() && k >= x->keys[i]) {
                i++;
            }
            x = x->c[i];
        }
        for (long long v : x->keys) {
            if (v == k) {
                return; // @present
            }
        }
        Node* r = tree.root;
        if (r->keys.size() == 2 * t - 1) {
            tree.root = new Node(); // @grow
            tree.root->c.push_back(r);
            if (r->c.size() > 0) {
                splitInner(tree.root, 0, t);
            } else {
                splitLeaf(tree.root, 0, t);
            }
        }
        x = tree.root;
        while (x->c.size() > 0) {
            int i = 0;
            while (i < x->keys.size() && k >= x->keys[i]) {
                i++;
            }
            if (x->c[i]->keys.size() == 2 * t - 1) {
                if (x->c[i]->c.size() == 0) {
                    splitLeaf(x, i, t); // @split-leaf
                } else {
                    splitInner(x, i, t); // @split
                }
                if (k >= x->keys[i]) {
                    i++;
                }
            }
            x = x->c[i]; // @down
        }
        int i = 0;
        while (i < x->keys.size() && k > x->keys[i]) {
            i++;
        }
        x->keys.insert(x->keys.begin() + i, k); // @leaf
    }
  `,
  java: `
    static void splitInner(Node x, int i, int t) {
        Node y = x.c.get(i);
        Node z = new Node();
        z.keys.addAll(y.keys.subList(t, y.keys.size()));
        x.keys.add(i, y.keys.get(t - 1));
        x.c.add(i + 1, z);
        y.keys.subList(t - 1, y.keys.size()).clear();
        if (y.c.size() > 0) {
            z.c.addAll(y.c.subList(t, y.c.size()));
            y.c.subList(t, y.c.size()).clear();
        }
    }

    static void splitLeaf(Node x, int i, int t) {
        Node y = x.c.get(i);
        Node z = new Node();
        z.keys.addAll(y.keys.subList(t - 1, y.keys.size()));
        z.next = y.next;
        y.next = z;
        y.keys.subList(t - 1, y.keys.size()).clear();
        x.keys.add(i, z.keys.get(0));
        x.c.add(i + 1, z);
    }

    static void bplusInsert(Tree tree, long k) {
        int t = tree.t;
        Node x = tree.root;
        while (x.c.size() > 0) {
            int i = 0;
            while (i < x.keys.size() && k >= x.keys.get(i)) {
                i++;
            }
            x = x.c.get(i);
        }
        for (long v : x.keys) {
            if (v == k) {
                return; // @present
            }
        }
        Node r = tree.root;
        if (r.keys.size() == 2 * t - 1) {
            tree.root = new Node(); // @grow
            tree.root.c.add(r);
            if (r.c.size() > 0) {
                splitInner(tree.root, 0, t);
            } else {
                splitLeaf(tree.root, 0, t);
            }
        }
        x = tree.root;
        while (x.c.size() > 0) {
            int i = 0;
            while (i < x.keys.size() && k >= x.keys.get(i)) {
                i++;
            }
            if (x.c.get(i).keys.size() == 2 * t - 1) {
                if (x.c.get(i).c.size() == 0) {
                    splitLeaf(x, i, t); // @split-leaf
                } else {
                    splitInner(x, i, t); // @split
                }
                if (k >= x.keys.get(i)) {
                    i++;
                }
            }
            x = x.c.get(i); // @down
        }
        int i = 0;
        while (i < x.keys.size() && k > x.keys.get(i)) {
            i++;
        }
        x.keys.add(i, k); // @leaf
    }
  `,
  javascript: `
    function splitInner(x, i, t) {
        const y = x.c[i];
        const z = new Node();
        z.keys = y.keys.slice(t);
        x.keys.splice(i, 0, y.keys[t - 1]);
        x.c.splice(i + 1, 0, z);
        y.keys.length = t - 1;
        if (y.c.length > 0) {
            z.c = y.c.slice(t);
            y.c.length = t;
        }
    }

    function splitLeaf(x, i, t) {
        const y = x.c[i];
        const z = new Node();
        z.keys = y.keys.slice(t - 1);
        z.next = y.next;
        y.next = z;
        y.keys.length = t - 1;
        x.keys.splice(i, 0, z.keys[0]);
        x.c.splice(i + 1, 0, z);
    }

    function bplusInsert(tree, k) {
        const t = tree.t;
        let x = tree.root;
        while (x.c.length > 0) {
            let i = 0;
            while (i < x.keys.length && k >= x.keys[i]) {
                i++;
            }
            x = x.c[i];
        }
        for (const v of x.keys) {
            if (v === k) {
                return; // @present
            }
        }
        const r = tree.root;
        if (r.keys.length === 2 * t - 1) {
            tree.root = new Node(); // @grow
            tree.root.c.push(r);
            if (r.c.length > 0) {
                splitInner(tree.root, 0, t);
            } else {
                splitLeaf(tree.root, 0, t);
            }
        }
        x = tree.root;
        while (x.c.length > 0) {
            let i = 0;
            while (i < x.keys.length && k >= x.keys[i]) {
                i++;
            }
            if (x.c[i].keys.length === 2 * t - 1) {
                if (x.c[i].c.length === 0) {
                    splitLeaf(x, i, t); // @split-leaf
                } else {
                    splitInner(x, i, t); // @split
                }
                if (k >= x.keys[i]) {
                    i++;
                }
            }
            x = x.c[i]; // @down
        }
        let i = 0;
        while (i < x.keys.length && k > x.keys[i]) {
            i++;
        }
        x.keys.splice(i, 0, k); // @leaf
    }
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
  cpp: `
    void borrowInner(Node* x, int i, bool left) {
        Node* y = x->c[i];
        if (left) {
            Node* s = x->c[i - 1];
            int last = s->keys.size() - 1;
            y->keys.insert(y->keys.begin(), x->keys[i - 1]);
            x->keys[i - 1] = s->keys[last];
            s->keys.erase(s->keys.begin() + last);
            if (s->c.size() > 0) {
                y->c.insert(y->c.begin(), s->c[last + 1]);
                s->c.erase(s->c.begin() + last + 1);
            }
        } else {
            Node* s = x->c[i + 1];
            y->keys.push_back(x->keys[i]);
            x->keys[i] = s->keys[0];
            s->keys.erase(s->keys.begin());
            if (s->c.size() > 0) {
                y->c.push_back(s->c[0]);
                s->c.erase(s->c.begin());
            }
        }
    }

    void mergeInner(Node* x, int i) {
        Node* y = x->c[i];
        Node* z = x->c[i + 1];
        y->keys.push_back(x->keys[i]);
        y->keys.insert(y->keys.end(), z->keys.begin(), z->keys.end());
        y->c.insert(y->c.end(), z->c.begin(), z->c.end());
        x->keys.erase(x->keys.begin() + i);
        x->c.erase(x->c.begin() + i + 1);
    }

    void borrowLeaf(Node* x, int i, bool left) {
        Node* y = x->c[i];
        if (left) {
            Node* s = x->c[i - 1];
            int last = s->keys.size() - 1;
            y->keys.insert(y->keys.begin(), s->keys[last]);
            s->keys.erase(s->keys.begin() + last);
            x->keys[i - 1] = y->keys[0];
        } else {
            Node* s = x->c[i + 1];
            y->keys.push_back(s->keys[0]);
            s->keys.erase(s->keys.begin());
            x->keys[i] = s->keys[0];
        }
    }

    void mergeLeaves(Node* x, int i) {
        Node* y = x->c[i];
        Node* z = x->c[i + 1];
        y->keys.insert(y->keys.end(), z->keys.begin(), z->keys.end());
        y->next = z->next;
        x->keys.erase(x->keys.begin() + i);
        x->c.erase(x->c.begin() + i + 1);
    }

    void bplusDelete(Tree& tree, long long k) {
        int t = tree.t;
        Node* x = tree.root;
        while (x->c.size() > 0) {
            int i = 0;
            while (i < x->keys.size() && k >= x->keys[i]) {
                i++;
            }
            if (x->c[i]->keys.size() == t - 1) {
                bool left = i > 0 && x->c[i - 1]->keys.size() >= t;
                if (left || (i + 1 < x->c.size() && x->c[i + 1]->keys.size() >= t)) {
                    if (x->c[i]->c.size() == 0) {
                        borrowLeaf(x, i, left); // @borrow-leaf
                    } else {
                        borrowInner(x, i, left); // @borrow
                    }
                } else {
                    if (i == x->keys.size()) {
                        i--;
                    }
                    if (x->c[i]->c.size() == 0) {
                        mergeLeaves(x, i); // @merge-leaves
                    } else {
                        mergeInner(x, i); // @merge
                    }
                    if (x == tree.root && x->keys.size() == 0) {
                        tree.root = x->c[i]; // @shrink
                    }
                }
            }
            x = x->c[i]; // @down
        }
        int i = 0;
        while (i < x->keys.size() && k > x->keys[i]) {
            i++;
        }
        if (i < x->keys.size() && k == x->keys[i]) {
            x->keys.erase(x->keys.begin() + i); // @remove
        } else {
            return; // @missing
        }
    }
  `,
  java: `
    static void borrowInner(Node x, int i, boolean left) {
        Node y = x.c.get(i);
        if (left) {
            Node s = x.c.get(i - 1);
            int last = s.keys.size() - 1;
            y.keys.add(0, x.keys.get(i - 1));
            x.keys.set(i - 1, s.keys.get(last));
            s.keys.remove(last);
            if (s.c.size() > 0) {
                y.c.add(0, s.c.get(last + 1));
                s.c.remove(last + 1);
            }
        } else {
            Node s = x.c.get(i + 1);
            y.keys.add(x.keys.get(i));
            x.keys.set(i, s.keys.get(0));
            s.keys.remove(0);
            if (s.c.size() > 0) {
                y.c.add(s.c.get(0));
                s.c.remove(0);
            }
        }
    }

    static void mergeInner(Node x, int i) {
        Node y = x.c.get(i);
        Node z = x.c.get(i + 1);
        y.keys.add(x.keys.get(i));
        y.keys.addAll(z.keys);
        y.c.addAll(z.c);
        x.keys.remove(i);
        x.c.remove(i + 1);
    }

    static void borrowLeaf(Node x, int i, boolean left) {
        Node y = x.c.get(i);
        if (left) {
            Node s = x.c.get(i - 1);
            int last = s.keys.size() - 1;
            y.keys.add(0, s.keys.get(last));
            s.keys.remove(last);
            x.keys.set(i - 1, y.keys.get(0));
        } else {
            Node s = x.c.get(i + 1);
            y.keys.add(s.keys.get(0));
            s.keys.remove(0);
            x.keys.set(i, s.keys.get(0));
        }
    }

    static void mergeLeaves(Node x, int i) {
        Node y = x.c.get(i);
        Node z = x.c.get(i + 1);
        y.keys.addAll(z.keys);
        y.next = z.next;
        x.keys.remove(i);
        x.c.remove(i + 1);
    }

    static void bplusDelete(Tree tree, long k) {
        int t = tree.t;
        Node x = tree.root;
        while (x.c.size() > 0) {
            int i = 0;
            while (i < x.keys.size() && k >= x.keys.get(i)) {
                i++;
            }
            if (x.c.get(i).keys.size() == t - 1) {
                boolean left = i > 0 && x.c.get(i - 1).keys.size() >= t;
                if (left || (i + 1 < x.c.size() && x.c.get(i + 1).keys.size() >= t)) {
                    if (x.c.get(i).c.size() == 0) {
                        borrowLeaf(x, i, left); // @borrow-leaf
                    } else {
                        borrowInner(x, i, left); // @borrow
                    }
                } else {
                    if (i == x.keys.size()) {
                        i--;
                    }
                    if (x.c.get(i).c.size() == 0) {
                        mergeLeaves(x, i); // @merge-leaves
                    } else {
                        mergeInner(x, i); // @merge
                    }
                    if (x == tree.root && x.keys.size() == 0) {
                        tree.root = x.c.get(i); // @shrink
                    }
                }
            }
            x = x.c.get(i); // @down
        }
        int i = 0;
        while (i < x.keys.size() && k > x.keys.get(i)) {
            i++;
        }
        if (i < x.keys.size() && k == x.keys.get(i)) {
            x.keys.remove(i); // @remove
        } else {
            return; // @missing
        }
    }
  `,
  javascript: `
    function borrowInner(x, i, left) {
        const y = x.c[i];
        if (left) {
            const s = x.c[i - 1];
            const last = s.keys.length - 1;
            y.keys.splice(0, 0, x.keys[i - 1]);
            x.keys[i - 1] = s.keys[last];
            s.keys.splice(last, 1);
            if (s.c.length > 0) {
                y.c.splice(0, 0, s.c[last + 1]);
                s.c.splice(last + 1, 1);
            }
        } else {
            const s = x.c[i + 1];
            y.keys.push(x.keys[i]);
            x.keys[i] = s.keys[0];
            s.keys.splice(0, 1);
            if (s.c.length > 0) {
                y.c.push(s.c[0]);
                s.c.splice(0, 1);
            }
        }
    }

    function mergeInner(x, i) {
        const y = x.c[i];
        const z = x.c[i + 1];
        y.keys.push(x.keys[i]);
        y.keys.push(...z.keys);
        y.c.push(...z.c);
        x.keys.splice(i, 1);
        x.c.splice(i + 1, 1);
    }

    function borrowLeaf(x, i, left) {
        const y = x.c[i];
        if (left) {
            const s = x.c[i - 1];
            const last = s.keys.length - 1;
            y.keys.splice(0, 0, s.keys[last]);
            s.keys.splice(last, 1);
            x.keys[i - 1] = y.keys[0];
        } else {
            const s = x.c[i + 1];
            y.keys.push(s.keys[0]);
            s.keys.splice(0, 1);
            x.keys[i] = s.keys[0];
        }
    }

    function mergeLeaves(x, i) {
        const y = x.c[i];
        const z = x.c[i + 1];
        y.keys.push(...z.keys);
        y.next = z.next;
        x.keys.splice(i, 1);
        x.c.splice(i + 1, 1);
    }

    function bplusDelete(tree, k) {
        const t = tree.t;
        let x = tree.root;
        while (x.c.length > 0) {
            let i = 0;
            while (i < x.keys.length && k >= x.keys[i]) {
                i++;
            }
            if (x.c[i].keys.length === t - 1) {
                const left = i > 0 && x.c[i - 1].keys.length >= t;
                if (left || (i + 1 < x.c.length && x.c[i + 1].keys.length >= t)) {
                    if (x.c[i].c.length === 0) {
                        borrowLeaf(x, i, left); // @borrow-leaf
                    } else {
                        borrowInner(x, i, left); // @borrow
                    }
                } else {
                    if (i === x.keys.length) {
                        i--;
                    }
                    if (x.c[i].c.length === 0) {
                        mergeLeaves(x, i); // @merge-leaves
                    } else {
                        mergeInner(x, i); // @merge
                    }
                    if (x === tree.root && x.keys.length === 0) {
                        tree.root = x.c[i]; // @shrink
                    }
                }
            }
            x = x.c[i]; // @down
        }
        let i = 0;
        while (i < x.keys.length && k > x.keys[i]) {
            i++;
        }
        if (i < x.keys.length && k === x.keys[i]) {
            x.keys.splice(i, 1); // @remove
        } else {
            return; // @missing
        }
    }
  `,
});
