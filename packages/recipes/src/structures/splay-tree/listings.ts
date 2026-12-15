/** Five aligned listings for splay tree operations. */
import { listing } from '../../snippet.ts';

const SPLAY_PSEUDOCODE = `
    SPLAY(T, x)
        while x.p ≠ NIL
            p = x.p; g = p.p
            if g == NIL
                ROTATE-UP(T, x)  // @zig
            elseif SIDE(x) == SIDE(p)
                ROTATE-UP(T, p); ROTATE-UP(T, x)  // @zig-zig
            else ROTATE-UP(T, x); ROTATE-UP(T, x)  // @zig-zag
        return x  // @done
`;

const SPLAY_PYTHON = `
    def splay(T, x):
        while x.p is not None:
            p, g = x.p, x.p.p
            if g is None:
                rotate_up(T, x)  # @zig
            elif (x is p.left) == (p is g.left):
                rotate_up(T, p); rotate_up(T, x)  # @zig-zig
            else:
                rotate_up(T, x); rotate_up(T, x)  # @zig-zag
        return x  # @done
`;

// Keep helpers distinct when a sequence joins several operations.
function splayCpp(op: string) {
  return `
    static void rotate${op}(Tree& T, Node* x, bool right) {
        Node* y = right ? x->left : x->right;
        Node* child = right ? y->right : y->left;
        if (child != nullptr) {
            child->p = x;
        }
        if (right) {
            x->left = child;
            y->right = x;
        } else {
            x->right = child;
            y->left = x;
        }
        y->p = x->p;
        if (x->p == nullptr) {
            T.root = y;
        } else if (x == x->p->left) {
            x->p->left = y;
        } else {
            x->p->right = y;
        }
        x->p = y;
    }

    static void up${op}(Tree& T, Node* x) {
        rotate${op}(T, x->p, x == x->p->left);
    }

    Node* splay${op}(Tree& T, Node* x) {
        while (x->p != nullptr) {
            Node* p = x->p;
            Node* g = p->p;
            if (g == nullptr) {
                up${op}(T, x);  // @zig
            } else if ((x == p->left) == (p == g->left)) {
                up${op}(T, p); up${op}(T, x);  // @zig-zig
            } else {
                up${op}(T, x); up${op}(T, x);  // @zig-zag
            }
        }
        return x;  // @done
    }
`;
}

function splayJava(op: string) {
  return `
    static void rotate${op}(Tree T, Node x, boolean right) {
        Node y = right ? x.left : x.right;
        Node child = right ? y.right : y.left;
        if (child != null) {
            child.p = x;
        }
        if (right) {
            x.left = child;
            y.right = x;
        } else {
            x.right = child;
            y.left = x;
        }
        y.p = x.p;
        if (x.p == null) {
            T.root = y;
        } else if (x == x.p.left) {
            x.p.left = y;
        } else {
            x.p.right = y;
        }
        x.p = y;
    }

    static void up${op}(Tree T, Node x) {
        rotate${op}(T, x.p, x == x.p.left);
    }

    static Node splay${op}(Tree T, Node x) {
        while (x.p != null) {
            Node p = x.p;
            Node g = p.p;
            if (g == null) {
                up${op}(T, x);  // @zig
            } else if ((x == p.left) == (p == g.left)) {
                up${op}(T, p); up${op}(T, x);  // @zig-zig
            } else {
                up${op}(T, x); up${op}(T, x);  // @zig-zag
            }
        }
        return x;  // @done
    }
`;
}

function splayJavaScript(op: string) {
  return `
    function rotate${op}(T, x, right) {
        const y = right ? x.left : x.right;
        const child = right ? y.right : y.left;
        if (child !== null) {
            child.p = x;
        }
        if (right) {
            x.left = child;
            y.right = x;
        } else {
            x.right = child;
            y.left = x;
        }
        y.p = x.p;
        if (x.p === null) {
            T.root = y;
        } else if (x === x.p.left) {
            x.p.left = y;
        } else {
            x.p.right = y;
        }
        x.p = y;
    }

    function up${op}(T, x) {
        rotate${op}(T, x.p, x === x.p.left);
    }

    function splay${op}(T, x) {
        while (x.p !== null) {
            const p = x.p;
            const g = p.p;
            if (g === null) {
                up${op}(T, x);  // @zig
            } else if ((x === p.left) === (p === g.left)) {
                up${op}(T, p); up${op}(T, x);  // @zig-zig
            } else {
                up${op}(T, x); up${op}(T, x);  // @zig-zag
            }
        }
        return x;  // @done
    }
`;
}

export const SPLAY_SEARCH = listing('search', {
  pseudocode: `
    SPLAY-SEARCH(T, key)
        x = T.root; last = NIL
        while x ≠ NIL
            last = x
            if key == x.key
                return SPLAY(T, x)  // @found
            elseif key < x.key  // @go
                x = x.left
            else x = x.right
        if last ≠ NIL  // @missing
            SPLAY(T, last)
        return NIL
${SPLAY_PSEUDOCODE}
  `,
  python: `
    def search(T, key):
        x, last = T.root, None
        while x is not None:
            last = x
            if key == x.key:
                return splay(T, x)  # @found
            x = x.left if key < x.key else x.right  # @go
        if last is not None:  # @missing
            splay(T, last)
        return None
${SPLAY_PYTHON}
  `,
  cpp: `
${splayCpp('Search')}

    Node* search(Tree& T, double key) {
        Node* x = T.root;
        Node* last = nullptr;
        while (x != nullptr) {
            last = x;
            if (key == x->key) {
                return splaySearch(T, x);  // @found
            }
            x = key < x->key ? x->left : x->right;  // @go
        }
        if (last != nullptr) {  // @missing
            splaySearch(T, last);
        }
        return nullptr;
    }
  `,
  java: `
${splayJava('Search')}

    static Node search(Tree T, double key) {
        Node x = T.root;
        Node last = null;
        while (x != null) {
            last = x;
            if (key == x.key) {
                return splaySearch(T, x);  // @found
            }
            x = key < x.key ? x.left : x.right;  // @go
        }
        if (last != null) {  // @missing
            splaySearch(T, last);
        }
        return null;
    }
  `,
  javascript: `
${splayJavaScript('Search')}

    function search(T, key) {
        let x = T.root;
        let last = null;
        while (x !== null) {
            last = x;
            if (key === x.key) {
                return splaySearch(T, x);  // @found
            }
            x = key < x.key ? x.left : x.right;  // @go
        }
        if (last !== null) {  // @missing
            splaySearch(T, last);
        }
        return null;
    }
  `,
});

export const SPLAY_INSERT = listing('insert', {
  pseudocode: `
    SPLAY-INSERT(T, key)
        if T.root == NIL
            T.root = NEW-NODE(key)  // @root
            return T.root
        x = T.root; y = NIL
        while x ≠ NIL
            y = x
            if key == x.key
                return SPLAY(T, x)  // @present
            elseif key < x.key  // @go
                x = x.left
            else x = x.right
        z = NEW-NODE(key); z.p = y  // @new
        if key < y.key
            y.left = z
        else y.right = z
        return SPLAY(T, z)
${SPLAY_PSEUDOCODE}
  `,
  python: `
    def insert(T, key):
        if T.root is None:
            T.root = Node(key)  # @root
            return T.root
        x, y = T.root, None
        while x is not None:
            y = x
            if key == x.key:
                return splay(T, x)  # @present
            x = x.left if key < x.key else x.right  # @go
        z = Node(key, p=y)  # @new
        if key < y.key:
            y.left = z
        else:
            y.right = z
        return splay(T, z)
${SPLAY_PYTHON}
  `,
  cpp: `
${splayCpp('Insert')}

    Node* insert(Tree& T, double key) {
        if (T.root == nullptr) {
            T.root = new Node(key, nullptr);  // @root
            return T.root;
        }
        Node* x = T.root;
        Node* y = nullptr;
        while (x != nullptr) {
            y = x;
            if (key == x->key) {
                return splayInsert(T, x);  // @present
            }
            x = key < x->key ? x->left : x->right;  // @go
        }
        Node* z = new Node(key, y);  // @new
        if (key < y->key) {
            y->left = z;
        } else {
            y->right = z;
        }
        return splayInsert(T, z);
    }
  `,
  java: `
${splayJava('Insert')}

    static Node insert(Tree T, double key) {
        if (T.root == null) {
            T.root = new Node(key, null);  // @root
            return T.root;
        }
        Node x = T.root;
        Node y = null;
        while (x != null) {
            y = x;
            if (key == x.key) {
                return splayInsert(T, x);  // @present
            }
            x = key < x.key ? x.left : x.right;  // @go
        }
        Node z = new Node(key, y);  // @new
        if (key < y.key) {
            y.left = z;
        } else {
            y.right = z;
        }
        return splayInsert(T, z);
    }
  `,
  javascript: `
${splayJavaScript('Insert')}

    function insert(T, key) {
        if (T.root === null) {
            T.root = new Node(key, null);  // @root
            return T.root;
        }
        let x = T.root;
        let y = null;
        while (x !== null) {
            y = x;
            if (key === x.key) {
                return splayInsert(T, x);  // @present
            }
            x = key < x.key ? x.left : x.right;  // @go
        }
        const z = new Node(key, y);  // @new
        if (key < y.key) {
            y.left = z;
        } else {
            y.right = z;
        }
        return splayInsert(T, z);
    }
  `,
});

export const SPLAY_DELETE = listing('delete', {
  pseudocode: `
    SPLAY-DELETE(T, key)
        x = T.root; last = NIL
        while x ≠ NIL and key ≠ x.key  // @go
            last = x
            if key < x.key
                x = x.left
            else x = x.right
        if x == NIL
            if last ≠ NIL  // @missing
                SPLAY(T, last)
            return FALSE
        SPLAY(T, x)  // @found
        if x.left == NIL
            T.root = x.right  // @no-left
            if T.root ≠ NIL
                T.root.p = NIL
        elseif x.right == NIL
            T.root = x.left  // @no-right
            T.root.p = NIL
        else
            L = x.left; R = x.right  // @split
            L.p = NIL; R.p = NIL; T.root = L
            m = TREE-MAXIMUM(L)  // @max-left
            SPLAY(T, m)
            m.right = R; R.p = m  // @join
        return TRUE
${SPLAY_PSEUDOCODE}
  `,
  python: `
    def delete(T, key):
        x, last = T.root, None
        while x is not None and key != x.key:  # @go
            last = x
            x = x.left if key < x.key else x.right
        if x is None:
            if last is not None:  # @missing
                splay(T, last)
            return False
        splay(T, x)  # @found
        if x.left is None:
            T.root = x.right  # @no-left
            if T.root is not None:
                T.root.p = None
        elif x.right is None:
            T.root = x.left  # @no-right
            T.root.p = None
        else:
            L, R = x.left, x.right  # @split
            L.p = R.p = None
            T.root = L
            m = maximum(L)  # @max-left
            splay(T, m)
            m.right, R.p = R, m  # @join
        return True
${SPLAY_PYTHON}
  `,
  cpp: `
${splayCpp('Join')}

    bool splayDelete(Tree& T, double key) {
        Node* x = T.root;
        Node* last = nullptr;
        while (x != nullptr && key != x->key) {  // @go
            last = x;
            x = key < x->key ? x->left : x->right;
        }
        if (x == nullptr) {
            if (last != nullptr) {  // @missing
                splayJoin(T, last);
            }
            return false;
        }
        splayJoin(T, x);  // @found
        if (x->left == nullptr) {
            T.root = x->right;  // @no-left
            if (T.root != nullptr) {
                T.root->p = nullptr;
            }
        } else if (x->right == nullptr) {
            T.root = x->left;  // @no-right
            T.root->p = nullptr;
        } else {
            Node* L = x->left, *R = x->right;  // @split
            L->p = R->p = nullptr;
            T.root = L;
            Node* m = L;
            while (m->right != nullptr) {  // @max-left
                m = m->right;
            }
            splayJoin(T, m);
            m->right = R; R->p = m;  // @join
        }
        delete x;
        return true;
    }
  `,
  java: `
${splayJava('Join')}

    static boolean splayDelete(Tree T, double key) {
        Node x = T.root;
        Node last = null;
        while (x != null && key != x.key) {  // @go
            last = x;
            x = key < x.key ? x.left : x.right;
        }
        if (x == null) {
            if (last != null) {  // @missing
                splayJoin(T, last);
            }
            return false;
        }
        splayJoin(T, x);  // @found
        if (x.left == null) {
            T.root = x.right;  // @no-left
            if (T.root != null) {
                T.root.p = null;
            }
        } else if (x.right == null) {
            T.root = x.left;  // @no-right
            T.root.p = null;
        } else {
            Node L = x.left, R = x.right;  // @split
            L.p = R.p = null;
            T.root = L;
            Node m = L;
            while (m.right != null) {  // @max-left
                m = m.right;
            }
            splayJoin(T, m);
            m.right = R; R.p = m;  // @join
        }
        return true;
    }
  `,
  javascript: `
${splayJavaScript('Join')}

    function splayDelete(T, key) {
        let x = T.root;
        let last = null;
        while (x !== null && key !== x.key) {  // @go
            last = x;
            x = key < x.key ? x.left : x.right;
        }
        if (x === null) {
            if (last !== null) {  // @missing
                splayJoin(T, last);
            }
            return false;
        }
        splayJoin(T, x);  // @found
        if (x.left === null) {
            T.root = x.right;  // @no-left
            if (T.root !== null) {
                T.root.p = null;
            }
        } else if (x.right === null) {
            T.root = x.left;  // @no-right
            T.root.p = null;
        } else {
            const L = x.left, R = x.right;  // @split
            L.p = R.p = null;
            T.root = L;
            let m = L;
            while (m.right !== null) {  // @max-left
                m = m.right;
            }
            splayJoin(T, m);
            m.right = R; R.p = m;  // @join
        }
        return true;
    }
  `,
});
