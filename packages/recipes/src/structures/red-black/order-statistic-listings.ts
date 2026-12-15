/**
 * The code of the order-statistic tree (ADR 0034): a red–black tree whose
 * nodes keep the size of their subtree. Selection and rank read the
 * sizes; insertion and deletion keep them, and call the red–black fixups,
 * whose rotations keep them too, without repeating their code.
 */
import { listing } from '../../snippet.ts';

export const OS_SELECT = listing('select', {
  pseudocode: `
    OS-SELECT(x, i)  // the ith smallest key below x, i from 1
        while TRUE
            r = x.left.size + 1  // x's rank among its own subtree
            if i == r
                return x  // @found
            elseif i < r
                x = x.left  // @left
            else i = i - r; x = x.right  // @right
  `,
  python: `
    def size(x):
        return x.size if x else 0

    def select(x, i):
        # the ith smallest key below x, i from 1
        while True:
            r = size(x.left) + 1  # x's rank among its own subtree
            if i == r:
                return x  # @found
            if i < r:
                x = x.left  # @left
            else:
                i, x = i - r, x.right  # @right
  `,
  cpp: `
    int size(Node* x) {
        return x == nullptr ? 0 : x->size;
    }

    Node* select(Node* x, int i) {
        // One-based rank within this subtree.
        while (true) {
            int r = size(x->left) + 1;
            if (i == r) {
                return x; // @found
            }
            if (i < r) {
                x = x->left; // @left
            } else {
                i -= r; // @right
                x = x->right;
            }
        }
    }
  `,
  java: `
    static int size(Node x) {
        return x == null ? 0 : x.size;
    }

    static Node select(Node x, int i) {
        // One-based rank within this subtree.
        while (true) {
            int r = size(x.left) + 1;
            if (i == r) {
                return x; // @found
            }
            if (i < r) {
                x = x.left; // @left
            } else {
                i -= r; // @right
                x = x.right;
            }
        }
    }
  `,
  javascript: `
    function size(x) {
        return x === null ? 0 : x.size;
    }

    function select(x, i) {
        // One-based rank within this subtree.
        while (true) {
            const r = size(x.left) + 1;
            if (i === r) {
                return x; // @found
            }
            if (i < r) {
                x = x.left; // @left
            } else {
                i -= r; // @right
                x = x.right;
            }
        }
    }
  `,
});

export const OS_RANK = listing('rank', {
  pseudocode: `
    OS-RANK(T, key)
        x = T.root
        while x ≠ NIL and key ≠ x.key  // @find
            if key < x.key
                x = x.left
            else x = x.right
        if x == NIL
            return NIL  // not in the tree  // @missing
        r = x.left.size + 1  // x's rank among its own subtree  // @start
        y = x
        while y ≠ T.root
            if y == y.p.right
                r = r + y.p.left.size + 1  // @add
            y = y.p  // @up
        return r  // @rank
  `,
  python: `
    # size(x) is x.size, or 0 for None, as in select
    def rank(T, key):
        x = T.root
        while x and key != x.key:  # @find
            x = x.left if key < x.key else x.right
        if x is None:
            return None  # not in the tree  # @missing
        r = size(x.left) + 1  # x's rank among its own subtree  # @start
        y = x
        while y is not T.root:
            if y is y.p.right:
                r += size(y.p.left) + 1  # @add
            y = y.p  # @up
        return r  # @rank
  `,
  cpp: `
    // Use size from select.
    optional<int> osRank(Tree& T, double key) {
        Node* x = T.root;
        while (x != nullptr && key != x->key) { // @find
            x = key < x->key ? x->left : x->right;
        }
        if (x == nullptr) {
            return nullopt; // @missing
        }
        int r = size(x->left) + 1; // @start
        Node* y = x;
        while (y != T.root) {
            if (y == y->p->right) {
                r += size(y->p->left) + 1; // @add
            }
            y = y->p; // @up
        }
        return r; // @rank
    }
  `,
  java: `
    // Use size from select.
    static Integer osRank(Tree T, double key) {
        Node x = T.root;
        while (x != null && key != x.key) { // @find
            x = key < x.key ? x.left : x.right;
        }
        if (x == null) {
            return null; // @missing
        }
        int r = size(x.left) + 1; // @start
        Node y = x;
        while (y != T.root) {
            if (y == y.p.right) {
                r += size(y.p.left) + 1; // @add
            }
            y = y.p; // @up
        }
        return r; // @rank
    }
  `,
  javascript: `
    // Use size from select.
    function osRank(T, key) {
        let x = T.root;
        while (x !== null && key !== x.key) { // @find
            x = key < x.key ? x.left : x.right;
        }
        if (x === null) {
            return null; // @missing
        }
        let r = size(x.left) + 1; // @start
        let y = x;
        while (y !== T.root) {
            if (y === y.p.right) {
                r += size(y.p.left) + 1; // @add
            }
            y = y.p; // @up
        }
        return r; // @rank
    }
  `,
});

export const OS_INSERT = listing('insert', {
  pseudocode: `
    OS-INSERT(T, key)
        if TREE-SEARCH(T.root, key) ≠ NIL
            return  // already in the tree: no size changes  // @present
        y = NIL
        x = T.root
        while x ≠ NIL
            x.size = x.size + 1  // the new key goes below x  // @go
            y = x
            if key < x.key
                x = x.left
            else x = x.right
        z = a new red node with key; z.size = 1; z.p = y  // @new
        if y == NIL
            T.root = z
        elseif key < y.key
            y.left = z
        else y.right = z
        RB-INSERT-FIXUP(T, z)  // as for red–black trees  // @fixup

    LEFT-ROTATE(T, x)  // as for red–black trees, then:
        y.size = x.size  // y takes x's place, and x's subtree
        x.size = x.left.size + x.right.size + 1
  `,
  python: `
    # size(x) is x.size, or 0 for None, as in select
    def insert(T, key):
        if search(T.root, key):
            return  # already in the tree: no size changes  # @present
        y, x = None, T.root
        while x:
            x.size += 1  # the new key goes below x  # @go
            y = x
            x = x.left if key < x.key else x.right
        z = Node(key, RED, p=y, size=1)  # @new
        if y is None:
            T.root = z
        elif key < y.key:
            y.left = z
        else:
            y.right = z
        insert_fixup(T, z)  # as for red-black trees  # @fixup

    def rotate(T, x, side):
        y = rb_rotate(T, x, side)  # as for red-black trees
        y.size = x.size
        x.size = size(x.left) + size(x.right) + 1
  `,
  cpp: `
    // Use size from select.

    // The red-black fixups call this augmented rotation.
    void rotate(Tree& T, Node* x, bool left) {
        Node* y = rbRotate(T, x, left);
        y->size = x->size;
        x->size = size(x->left) + size(x->right) + 1;
    }

    void insert(Tree& T, double key) {
        Node* x = T.root;
        while (x != nullptr) {
            if (key == x->key) {
                return; // @present
            }
            x = key < x->key ? x->left : x->right;
        }
        Node* y = nullptr;
        x = T.root;
        while (x != nullptr) {
            x->size++; // @go
            y = x;
            x = key < x->key ? x->left : x->right;
        }
        Node* z = new Node(key, RED, y); // @new
        z->size = 1;
        if (y == nullptr) {
            T.root = z;
        } else if (key < y->key) {
            y->left = z;
        } else {
            y->right = z;
        }
        insertFixup(T, z); // @fixup
    }
  `,
  java: `
    // Use size from select.

    // The red-black fixups call this augmented rotation.
    static void rotate(Tree T, Node x, boolean left) {
        Node y = rbRotate(T, x, left);
        y.size = x.size;
        x.size = size(x.left) + size(x.right) + 1;
    }

    static void insert(Tree T, double key) {
        Node x = T.root;
        while (x != null) {
            if (key == x.key) {
                return; // @present
            }
            x = key < x.key ? x.left : x.right;
        }
        Node y = null;
        x = T.root;
        while (x != null) {
            x.size++; // @go
            y = x;
            x = key < x.key ? x.left : x.right;
        }
        Node z = new Node(key, RED, y); // @new
        z.size = 1;
        if (y == null) {
            T.root = z;
        } else if (key < y.key) {
            y.left = z;
        } else {
            y.right = z;
        }
        insertFixup(T, z); // @fixup
    }
  `,
  javascript: `
    // Use size from select.

    // The red-black fixups call this augmented rotation.
    function rotate(T, x, left) {
        const y = rbRotate(T, x, left);
        y.size = x.size;
        x.size = size(x.left) + size(x.right) + 1;
    }

    function insert(T, key) {
        let x = T.root;
        while (x !== null) {
            if (key === x.key) {
                return; // @present
            }
            x = key < x.key ? x.left : x.right;
        }
        let y = null;
        x = T.root;
        while (x !== null) {
            x.size++; // @go
            y = x;
            x = key < x.key ? x.left : x.right;
        }
        const z = new Node(key, RED, y); // @new
        z.size = 1;
        if (y === null) {
            T.root = z;
        } else if (key < y.key) {
            y.left = z;
        } else {
            y.right = z;
        }
        insertFixup(T, z); // @fixup
    }
  `,
});

export const OS_DELETE = listing('delete', {
  pseudocode: `
    OS-DELETE(T, key)
        z = T.root
        while z ≠ NIL and key ≠ z.key  // @find
            if key < z.key
                z = z.left
            else z = z.right
        if z == NIL
            return  // not in the tree  // @missing
        lost = z.color
        // x may be the sentinel NIL; RB-TRANSPLANT sets its p
        if z.left == NIL
            x = z.right; RB-TRANSPLANT(T, z, x)  // @no-left
        elseif z.right == NIL
            x = z.left; RB-TRANSPLANT(T, z, x)  // @no-right
        else
            y = TREE-MINIMUM(z.right)  // @successor
            lost = y.color
            x = y.right
            if y.p == z
                x.p = y
            else
                RB-TRANSPLANT(T, y, x)
                y.right = z.right; y.right.p = y
            RB-TRANSPLANT(T, z, y)  // @move-up
            y.left = z.left; y.left.p = y
            y.color = z.color
        for each node v from x.p up to the root  // @update
            v.size = v.left.size + v.right.size + 1
        if lost == BLACK  // @done
            RB-DELETE-FIXUP(T, x)  // as for red–black trees  // @fixup

    LEFT-ROTATE(T, x)  // as for red–black trees, then:
        y.size = x.size  // y takes x's place, and x's subtree
        x.size = x.left.size + x.right.size + 1
  `,
  python: `
    # size(x) is x.size, or 0 for None, as in select
    def delete(T, key):
        z = T.root
        while z and key != z.key:  # @find
            z = z.left if key < z.key else z.right
        if z is None:
            return  # not in the tree  # @missing
        lost = z.color
        if z.left is None:
            x, xp = z.right, z.p  # @no-left
            transplant(T, z, x)
        elif z.right is None:
            x, xp = z.left, z.p  # @no-right
            transplant(T, z, x)
        else:
            y = minimum(z.right)  # @successor
            lost, x = y.color, y.right
            if y.p is z:
                xp = y
            else:
                xp = y.p
                transplant(T, y, x)
                y.right, y.right.p = z.right, y
            transplant(T, z, y)  # @move-up
            y.left, y.left.p = z.left, y
            y.color = z.color
        v = xp
        while v:
            v.size = size(v.left) + size(v.right) + 1  # @update
            v = v.p
        if lost == BLACK:  # @done
            delete_fixup(T, x, xp)  # as for red-black trees  # @fixup

    def rotate(T, x, side):
        y = rb_rotate(T, x, side)  # as for red-black trees
        y.size = x.size
        x.size = size(x.left) + size(x.right) + 1
  `,
  cpp: `
    // Use the red-black helpers with the augmented rotation from insertion.

    void rbDelete(Tree& T, double key) {
        Node* z = T.root;
        while (z != nullptr && key != z->key) { // @find
            z = key < z->key ? z->left : z->right;
        }
        if (z == nullptr) {
            return; // @missing
        }
        int lost = z->color;
        Node* x = nullptr;
        Node* xp = z->p;
        if (z->left == nullptr) {
            x = z->right; // @no-left
            transplant(T, z, x);
        } else if (z->right == nullptr) {
            x = z->left; // @no-right
            transplant(T, z, x);
        } else {
            Node* y = minimum(z->right); // @successor
            lost = y->color;
            x = y->right;
            if (y->p == z) {
                xp = y;
            } else {
                xp = y->p;
                transplant(T, y, x);
                y->right = z->right;
                y->right->p = y;
            }
            transplant(T, z, y); // @move-up
            y->left = z->left;
            y->left->p = y;
            y->color = z->color;
        }
        Node* v = xp;
        while (v != nullptr) {
            v->size = size(v->left) + size(v->right) + 1; // @update
            v = v->p;
        }
        if (lost == BLACK) { // @done
            deleteFixup(T, x, xp); // @fixup
        }
    }
  `,
  java: `
    // Use the red-black helpers with the augmented rotation from insertion.

    static void rbDelete(Tree T, double key) {
        Node z = T.root;
        while (z != null && key != z.key) { // @find
            z = key < z.key ? z.left : z.right;
        }
        if (z == null) {
            return; // @missing
        }
        int lost = z.color;
        Node x = null;
        Node xp = z.p;
        if (z.left == null) {
            x = z.right; // @no-left
            transplant(T, z, x);
        } else if (z.right == null) {
            x = z.left; // @no-right
            transplant(T, z, x);
        } else {
            Node y = minimum(z.right); // @successor
            lost = y.color;
            x = y.right;
            if (y.p == z) {
                xp = y;
            } else {
                xp = y.p;
                transplant(T, y, x);
                y.right = z.right;
                y.right.p = y;
            }
            transplant(T, z, y); // @move-up
            y.left = z.left;
            y.left.p = y;
            y.color = z.color;
        }
        Node v = xp;
        while (v != null) {
            v.size = size(v.left) + size(v.right) + 1; // @update
            v = v.p;
        }
        if (lost == BLACK) { // @done
            deleteFixup(T, x, xp); // @fixup
        }
    }
  `,
  javascript: `
    // Use the red-black helpers with the augmented rotation from insertion.

    function rbDelete(T, key) {
        let z = T.root;
        while (z !== null && key !== z.key) { // @find
            z = key < z.key ? z.left : z.right;
        }
        if (z === null) {
            return; // @missing
        }
        let lost = z.color;
        let x = null;
        let xp = z.p;
        if (z.left === null) {
            x = z.right; // @no-left
            transplant(T, z, x);
        } else if (z.right === null) {
            x = z.left; // @no-right
            transplant(T, z, x);
        } else {
            const y = minimum(z.right); // @successor
            lost = y.color;
            x = y.right;
            if (y.p === z) {
                xp = y;
            } else {
                xp = y.p;
                transplant(T, y, x);
                y.right = z.right;
                y.right.p = y;
            }
            transplant(T, z, y); // @move-up
            y.left = z.left;
            y.left.p = y;
            y.color = z.color;
        }
        let v = xp;
        while (v !== null) {
            v.size = size(v.left) + size(v.right) + 1; // @update
            v = v.p;
        }
        if (lost === BLACK) { // @done
            deleteFixup(T, x, xp); // @fixup
        }
    }
  `,
});

/** The fixups' steps, at the line that calls them. */
export const INSERT_FIXUP_STANDS = {
  'case-1': 'fixup',
  'case-2': 'fixup',
  'case-3': 'fixup',
  fixed: 'fixup',
  root: 'fixup',
} as const;

export const DELETE_FIXUP_STANDS = {
  'case-1': 'fixup',
  'case-2': 'fixup',
  'case-3': 'fixup',
  'case-4': 'fixup',
  'x-black': 'fixup',
} as const;
