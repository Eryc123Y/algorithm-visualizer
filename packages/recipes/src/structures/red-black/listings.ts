/**
 * The code of red–black insertion and deletion (ADR 0034), in pseudocode
 * in CLRS's conventions and in Python, written for this project. NIL is
 * black. The pseudocode writes one side of each fixup and says that the
 * other mirrors it, as textbooks do; the Python names the side, so both
 * sides run the same lines.
 */
import { listing } from '../../snippet.ts';

export const RB_INSERT = listing('insert', {
  pseudocode: `
    RB-INSERT(T, key)
        y = NIL  // the parent-to-be
        x = T.root
        while x ≠ NIL
            if key == x.key
                return  // already in the tree  // @present
            y = x
            if key < x.key  // @go
                x = x.left
            else x = x.right
        z = a new red node with key; z.p = y  // @new
        if y == NIL
            T.root = z
        elseif key < y.key
            y.left = z
        else y.right = z
        RB-INSERT-FIXUP(T, z)

    RB-INSERT-FIXUP(T, z)  // repair a red z with a red parent
        while z.p.color == RED  // @fixed
            if z.p == z.p.p.left
                u = z.p.p.right  // the uncle
                if u.color == RED
                    z.p.color = BLACK; u.color = BLACK  // @case-1
                    z.p.p.color = RED
                    z = z.p.p
                else
                    if z == z.p.right
                        z = z.p; LEFT-ROTATE(T, z)  // @case-2
                    z.p.color = BLACK; z.p.p.color = RED  // @case-3
                    RIGHT-ROTATE(T, z.p.p)
            else mirror the branch above, swapping left and right
        T.root.color = BLACK  // @root

    LEFT-ROTATE(T, x)  // RIGHT-ROTATE mirrors it
        y = x.right  // y rises, x sinks to its left
        x.right = y.left
        if y.left ≠ NIL
            y.left.p = x
        RB-TRANSPLANT(T, x, y)
        y.left = x
        x.p = y

    RB-TRANSPLANT(T, u, v)  // put v where u hangs
        if u.p == NIL
            T.root = v
        elseif u == u.p.left
            u.p.left = v
        else u.p.right = v
        v.p = u.p  // NIL is one black sentinel node, so it has a p too
  `,
  python: `
    def color(x):
        return x.color if x else BLACK  # NIL is black

    def insert(T, key):
        y, x = None, T.root
        while x:
            if key == x.key:
                return  # already in the tree  # @present
            y = x
            x = x.left if key < x.key else x.right  # @go
        z = Node(key, RED, p=y)  # @new
        if y is None:
            T.root = z
        elif key < y.key:
            y.left = z
        else:
            y.right = z
        insert_fixup(T, z)

    def insert_fixup(T, z):
        while color(z.p) == RED:  # @fixed
            g = z.p.p
            side = 'left' if z.p is g.left else 'right'
            far = 'right' if side == 'left' else 'left'
            u = getattr(g, far)  # the uncle
            if color(u) == RED:
                z.p.color = u.color = BLACK  # @case-1
                g.color = RED
                z = g
            else:
                if z is getattr(z.p, far):
                    z = z.p; rotate(T, z, side)  # @case-2
                z.p.color, g.color = BLACK, RED  # @case-3
                rotate(T, g, far)
        T.root.color = BLACK  # @root

    def rotate(T, x, side):
        # side 'left' lifts x.right, 'right' lifts x.left
        up = 'right' if side == 'left' else 'left'
        y = getattr(x, up)
        inner = getattr(y, side)
        setattr(x, up, inner)
        if inner:
            inner.p = x
        transplant(T, x, y)
        setattr(y, side, x)
        x.p = y

    def transplant(T, u, v):
        # put v where u hangs
        if u.p is None:
            T.root = v
        elif u is u.p.left:
            u.p.left = v
        else:
            u.p.right = v
        if v:
            v.p = u.p
  `,
  cpp: `
    int color(Node* x) {
        return x == nullptr ? BLACK : x->color;
    }

    void transplant(Tree& T, Node* u, Node* v) {
        if (u->p == nullptr) {
            T.root = v;
        } else if (u == u->p->left) {
            u->p->left = v;
        } else {
            u->p->right = v;
        }
        if (v != nullptr) {
            v->p = u->p;
        }
    }

    Node* rbRotate(Tree& T, Node* x, bool left) {
        Node* y = left ? x->right : x->left;
        Node* inner = left ? y->left : y->right;
        if (left) {
            x->right = inner;
            y->left = x;
        } else {
            x->left = inner;
            y->right = x;
        }
        if (inner != nullptr) {
            inner->p = x;
        }
        transplant(T, x, y);
        x->p = y;
        return y;
    }

    void rotate(Tree& T, Node* x, bool left) {
        rbRotate(T, x, left);
    }

    void insertFixup(Tree& T, Node* z) {
        while (color(z->p) == RED) { // @fixed
            Node* g = z->p->p;
            bool left = z->p == g->left;
            Node* u = left ? g->right : g->left;
            if (color(u) == RED) {
                z->p->color = u->color = BLACK; // @case-1
                g->color = RED;
                z = g;
            } else {
                if (z == (left ? z->p->right : z->p->left)) {
                    z = z->p;
                    rotate(T, z, left); // @case-2
                }
                z->p->color = BLACK; // @case-3
                g->color = RED;
                rotate(T, g, !left);
            }
        }
        T.root->color = BLACK; // @root
    }

    void insert(Tree& T, double key) {
        Node* y = nullptr;
        Node* x = T.root;
        while (x != nullptr) {
            if (key == x->key) {
                return; // @present
            }
            y = x;
            x = key < x->key ? x->left : x->right; // @go
        }
        Node* z = new Node(key, RED, y); // @new
        if (y == nullptr) {
            T.root = z;
        } else if (key < y->key) {
            y->left = z;
        } else {
            y->right = z;
        }
        insertFixup(T, z);
    }
  `,
  java: `
    static int color(Node x) {
        return x == null ? BLACK : x.color;
    }

    static void transplant(Tree T, Node u, Node v) {
        if (u.p == null) {
            T.root = v;
        } else if (u == u.p.left) {
            u.p.left = v;
        } else {
            u.p.right = v;
        }
        if (v != null) {
            v.p = u.p;
        }
    }

    static Node rbRotate(Tree T, Node x, boolean left) {
        Node y = left ? x.right : x.left;
        Node inner = left ? y.left : y.right;
        if (left) {
            x.right = inner;
            y.left = x;
        } else {
            x.left = inner;
            y.right = x;
        }
        if (inner != null) {
            inner.p = x;
        }
        transplant(T, x, y);
        x.p = y;
        return y;
    }

    static void rotate(Tree T, Node x, boolean left) {
        rbRotate(T, x, left);
    }

    static void insertFixup(Tree T, Node z) {
        while (color(z.p) == RED) { // @fixed
            Node g = z.p.p;
            boolean left = z.p == g.left;
            Node u = left ? g.right : g.left;
            if (color(u) == RED) {
                z.p.color = u.color = BLACK; // @case-1
                g.color = RED;
                z = g;
            } else {
                if (z == (left ? z.p.right : z.p.left)) {
                    z = z.p;
                    rotate(T, z, left); // @case-2
                }
                z.p.color = BLACK; // @case-3
                g.color = RED;
                rotate(T, g, !left);
            }
        }
        T.root.color = BLACK; // @root
    }

    static void insert(Tree T, double key) {
        Node y = null;
        Node x = T.root;
        while (x != null) {
            if (key == x.key) {
                return; // @present
            }
            y = x;
            x = key < x.key ? x.left : x.right; // @go
        }
        Node z = new Node(key, RED, y); // @new
        if (y == null) {
            T.root = z;
        } else if (key < y.key) {
            y.left = z;
        } else {
            y.right = z;
        }
        insertFixup(T, z);
    }
  `,
  javascript: `
    function color(x) {
        return x === null ? BLACK : x.color;
    }

    function transplant(T, u, v) {
        if (u.p === null) {
            T.root = v;
        } else if (u === u.p.left) {
            u.p.left = v;
        } else {
            u.p.right = v;
        }
        if (v !== null) {
            v.p = u.p;
        }
    }

    function rbRotate(T, x, left) {
        const y = left ? x.right : x.left;
        const inner = left ? y.left : y.right;
        if (left) {
            x.right = inner;
            y.left = x;
        } else {
            x.left = inner;
            y.right = x;
        }
        if (inner !== null) {
            inner.p = x;
        }
        transplant(T, x, y);
        x.p = y;
        return y;
    }

    function rotate(T, x, left) {
        rbRotate(T, x, left);
    }

    function insertFixup(T, z) {
        while (color(z.p) === RED) { // @fixed
            const g = z.p.p;
            const left = z.p === g.left;
            const u = left ? g.right : g.left;
            if (color(u) === RED) {
                z.p.color = u.color = BLACK; // @case-1
                g.color = RED;
                z = g;
            } else {
                if (z === (left ? z.p.right : z.p.left)) {
                    z = z.p;
                    rotate(T, z, left); // @case-2
                }
                z.p.color = BLACK; // @case-3
                g.color = RED;
                rotate(T, g, !left);
            }
        }
        T.root.color = BLACK; // @root
    }

    function insert(T, key) {
        let y = null;
        let x = T.root;
        while (x !== null) {
            if (key === x.key) {
                return; // @present
            }
            y = x;
            x = key < x.key ? x.left : x.right; // @go
        }
        const z = new Node(key, RED, y); // @new
        if (y === null) {
            T.root = z;
        } else if (key < y.key) {
            y.left = z;
        } else {
            y.right = z;
        }
        insertFixup(T, z);
    }
  `,
});

export const RB_DELETE = listing('delete', {
  pseudocode: `
    RB-DELETE(T, key)
        z = T.root
        while z ≠ NIL and key ≠ z.key  // @find
            if key < z.key
                z = z.left
            else z = z.right
        if z == NIL
            return  // not in the tree  // @missing
        lost = z.color  // the colour that leaves its place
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
                x.p = y  // also when x is NIL
            else
                RB-TRANSPLANT(T, y, x)
                y.right = z.right; y.right.p = y
            RB-TRANSPLANT(T, z, y)  // @move-up
            y.left = z.left; y.left.p = y
            y.color = z.color
        if lost == BLACK  // @done
            RB-DELETE-FIXUP(T, x)

    RB-DELETE-FIXUP(T, x)  // x carries an extra black
        while x ≠ T.root and x.color == BLACK
            if x == x.p.left
                w = x.p.right  // the sibling
                if w.color == RED
                    w.color = BLACK; x.p.color = RED  // @case-1
                    LEFT-ROTATE(T, x.p); w = x.p.right
                if w.left.color == BLACK and w.right.color == BLACK
                    w.color = RED; x = x.p  // @case-2
                else
                    if w.right.color == BLACK
                        w.left.color = BLACK; w.color = RED  // @case-3
                        RIGHT-ROTATE(T, w); w = x.p.right
                    w.color = x.p.color; x.p.color = BLACK  // @case-4
                    w.right.color = BLACK
                    LEFT-ROTATE(T, x.p); x = T.root
            else mirror the branch above, swapping left and right
        x.color = BLACK  // @x-black

    LEFT-ROTATE, RIGHT-ROTATE and RB-TRANSPLANT as for insertion
  `,
  python: `
    def minimum(x):
        while x.left:
            x = x.left
        return x

    def delete(T, key):
        z = T.root
        while z and key != z.key:  # @find
            z = z.left if key < z.key else z.right
        if z is None:
            return  # not in the tree  # @missing
        lost = z.color  # the colour that leaves its place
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
                y.right = z.right
                y.right.p = y
            transplant(T, z, y)  # @move-up
            y.left, y.left.p = z.left, y
            y.color = z.color
        if lost == BLACK:  # @done
            delete_fixup(T, x, xp)

    def delete_fixup(T, x, xp):
        # x may be None (NIL); xp is its parent
        while x is not T.root and color(x) == BLACK:
            side = 'left' if x is xp.left else 'right'
            far = 'right' if side == 'left' else 'left'
            w = getattr(xp, far)  # the sibling
            if color(w) == RED:
                w.color, xp.color = BLACK, RED  # @case-1
                rotate(T, xp, side)
                w = getattr(xp, far)
            if color(w.left) == color(w.right) == BLACK:
                w.color = RED  # @case-2
                x, xp = xp, xp.p
            else:
                if color(getattr(w, far)) == BLACK:
                    getattr(w, side).color = BLACK  # @case-3
                    w.color = RED
                    rotate(T, w, far)
                    w = getattr(xp, far)
                w.color, xp.color = xp.color, BLACK  # @case-4
                getattr(w, far).color = BLACK
                rotate(T, xp, side)
                x = T.root
        if x:
            x.color = BLACK  # @x-black

    # color, rotate and transplant as for insertion
  `,
  cpp: `
    // Use color, transplant and rotate from insertion.
    Node* minimum(Node* x) {
        while (x->left != nullptr) {
            x = x->left;
        }
        return x;
    }

    void deleteFixup(Tree& T, Node* x, Node* xp) {
        while (x != T.root && color(x) == BLACK) {
            bool left = x == xp->left;
            Node* w = left ? xp->right : xp->left;
            if (color(w) == RED) {
                w->color = BLACK; // @case-1
                xp->color = RED;
                rotate(T, xp, left);
                w = left ? xp->right : xp->left;
            }
            if (color(w->left) == BLACK && color(w->right) == BLACK) {
                w->color = RED; // @case-2
                x = xp;
                xp = xp->p;
            } else {
                if (color(left ? w->right : w->left) == BLACK) {
                    (left ? w->left : w->right)->color = BLACK; // @case-3
                    w->color = RED;
                    rotate(T, w, !left);
                    w = left ? xp->right : xp->left;
                }
                w->color = xp->color; // @case-4
                xp->color = BLACK;
                (left ? w->right : w->left)->color = BLACK;
                rotate(T, xp, left);
                x = T.root;
            }
        }
        if (x != nullptr) {
            x->color = BLACK; // @x-black
        }
    }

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
        if (lost == BLACK) { // @done
            deleteFixup(T, x, xp);
        }
    }
  `,
  java: `
    // Use color, transplant and rotate from insertion.
    static Node minimum(Node x) {
        while (x.left != null) {
            x = x.left;
        }
        return x;
    }

    static void deleteFixup(Tree T, Node x, Node xp) {
        while (x != T.root && color(x) == BLACK) {
            boolean left = x == xp.left;
            Node w = left ? xp.right : xp.left;
            if (color(w) == RED) {
                w.color = BLACK; // @case-1
                xp.color = RED;
                rotate(T, xp, left);
                w = left ? xp.right : xp.left;
            }
            if (color(w.left) == BLACK && color(w.right) == BLACK) {
                w.color = RED; // @case-2
                x = xp;
                xp = xp.p;
            } else {
                if (color(left ? w.right : w.left) == BLACK) {
                    (left ? w.left : w.right).color = BLACK; // @case-3
                    w.color = RED;
                    rotate(T, w, !left);
                    w = left ? xp.right : xp.left;
                }
                w.color = xp.color; // @case-4
                xp.color = BLACK;
                (left ? w.right : w.left).color = BLACK;
                rotate(T, xp, left);
                x = T.root;
            }
        }
        if (x != null) {
            x.color = BLACK; // @x-black
        }
    }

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
        if (lost == BLACK) { // @done
            deleteFixup(T, x, xp);
        }
    }
  `,
  javascript: `
    // Use color, transplant and rotate from insertion.
    function minimum(x) {
        while (x.left !== null) {
            x = x.left;
        }
        return x;
    }

    function deleteFixup(T, x, xp) {
        while (x !== T.root && color(x) === BLACK) {
            const left = x === xp.left;
            let w = left ? xp.right : xp.left;
            if (color(w) === RED) {
                w.color = BLACK; // @case-1
                xp.color = RED;
                rotate(T, xp, left);
                w = left ? xp.right : xp.left;
            }
            if (color(w.left) === BLACK && color(w.right) === BLACK) {
                w.color = RED; // @case-2
                x = xp;
                xp = xp.p;
            } else {
                if (color(left ? w.right : w.left) === BLACK) {
                    (left ? w.left : w.right).color = BLACK; // @case-3
                    w.color = RED;
                    rotate(T, w, !left);
                    w = left ? xp.right : xp.left;
                }
                w.color = xp.color; // @case-4
                xp.color = BLACK;
                (left ? w.right : w.left).color = BLACK;
                rotate(T, xp, left);
                x = T.root;
            }
        }
        if (x !== null) {
            x.color = BLACK; // @x-black
        }
    }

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
        if (lost === BLACK) { // @done
            deleteFixup(T, x, xp);
        }
    }
  `,
});
