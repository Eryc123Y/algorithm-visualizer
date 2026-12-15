/** Five aligned listings for treap operations. */
import { listing } from '../../snippet.ts';

export const TREAP_SEARCH = listing('search', {
  pseudocode: `
    TREAP-SEARCH(x, key)
        while x ≠ NIL
            if key == x.key
                return x  // @found
            elseif key < x.key  // @go
                x = x.left
            else x = x.right
        return NIL  // @missing
  `,
  python: `
    def search(x, key):
        while x is not None:
            if key == x.key:
                return x  # @found
            x = x.left if key < x.key else x.right  # @go
        return None  # @missing
  `,
  cpp: `
    Node* search(Node* x, double key) {
        while (x != nullptr) {
            if (key == x->key) {
                return x;  // @found
            }
            x = key < x->key ? x->left : x->right;  // @go
        }
        return nullptr;  // @missing
    }
  `,
  java: `
    static Node search(Node x, double key) {
        while (x != null) {
            if (key == x.key) {
                return x;  // @found
            }
            x = key < x.key ? x.left : x.right;  // @go
        }
        return null;  // @missing
    }
  `,
  javascript: `
    function search(x, key) {
        while (x !== null) {
            if (key === x.key) {
                return x;  // @found
            }
            x = key < x.key ? x.left : x.right;  // @go
        }
        return null;  // @missing
    }
  `,
});

export const TREAP_INSERT = listing('insert', {
  pseudocode: `
    TREAP-INSERT(T, key, p)
        y = NIL
        x = T.root
        while x ≠ NIL
            if key == x.key
                return  // @present
            y = x
            if key < x.key  // @go
                x = x.left
            else x = x.right
        z = NEW-NODE(key, p); z.parent = y  // @new
        if y == NIL
            T.root = z
        elseif key < y.key
            y.left = z
        else y.right = z
        while z.parent ≠ NIL and z.p < z.parent.p
            if z == z.parent.left
                RIGHT-ROTATE(T, z.parent)  // @rotate-right
            else LEFT-ROTATE(T, z.parent)  // @rotate-left
        return z  // @done

    RIGHT-ROTATE(T, x)  // LEFT-ROTATE mirrors it
        y = x.left
        x.left = y.right
        if y.right ≠ NIL
            y.right.parent = x
        y.parent = x.parent
        if x.parent == NIL
            T.root = y
        elseif x == x.parent.left
            x.parent.left = y
        else x.parent.right = y
        y.right = x
        x.parent = y
  `,
  python: `
    def insert(T, key, p):
        y, x = None, T.root
        while x is not None:
            if key == x.key:
                return  # @present
            y = x
            x = x.left if key < x.key else x.right  # @go
        z = Node(key, p, parent=y)  # @new
        if y is None:
            T.root = z
        elif key < y.key:
            y.left = z
        else:
            y.right = z
        while z.parent is not None and z.p < z.parent.p:
            if z is z.parent.left:
                rotate_right(T, z.parent)  # @rotate-right
            else:
                rotate_left(T, z.parent)  # @rotate-left
        return z  # @done

    def rotate_right(T, x):
        y = x.left
        x.left = y.right
        if y.right is not None:
            y.right.parent = x
        y.parent = x.parent
        if x.parent is None:
            T.root = y
        elif x is x.parent.left:
            x.parent.left = y
        else:
            x.parent.right = y
        y.right = x
        x.parent = y
  `,
  cpp: `
    void rotateInsert(Tree& T, Node* x, bool right) {
        Node* y = right ? x->left : x->right;
        Node* child = right ? y->right : y->left;
        if (child != nullptr) {
            child->parent = x;
        }
        if (right) {
            x->left = child;
            y->right = x;
        } else {
            x->right = child;
            y->left = x;
        }
        y->parent = x->parent;
        if (x->parent == nullptr) {
            T.root = y;
        } else if (x == x->parent->left) {
            x->parent->left = y;
        } else {
            x->parent->right = y;
        }
        x->parent = y;
    }

    Node* insert(Tree& T, double key, double p) {
        Node* y = nullptr;
        Node* x = T.root;
        while (x != nullptr) {
            if (key == x->key) {
                return nullptr;  // @present
            }
            y = x;
            x = key < x->key ? x->left : x->right;  // @go
        }
        Node* z = new Node(key, p, y);  // @new
        if (y == nullptr) {
            T.root = z;
        } else if (key < y->key) {
            y->left = z;
        } else {
            y->right = z;
        }
        while (z->parent != nullptr && z->p < z->parent->p) {
            if (z == z->parent->left) {
                rotateInsert(T, z->parent, true);  // @rotate-right
            } else {
                rotateInsert(T, z->parent, false);  // @rotate-left
            }
        }
        return z;  // @done
    }
  `,
  java: `
    static void rotateInsert(Tree T, Node x, boolean right) {
        Node y = right ? x.left : x.right;
        Node child = right ? y.right : y.left;
        if (child != null) {
            child.parent = x;
        }
        if (right) {
            x.left = child;
            y.right = x;
        } else {
            x.right = child;
            y.left = x;
        }
        y.parent = x.parent;
        if (x.parent == null) {
            T.root = y;
        } else if (x == x.parent.left) {
            x.parent.left = y;
        } else {
            x.parent.right = y;
        }
        x.parent = y;
    }

    static Node insert(Tree T, double key, double p) {
        Node y = null;
        Node x = T.root;
        while (x != null) {
            if (key == x.key) {
                return null;  // @present
            }
            y = x;
            x = key < x.key ? x.left : x.right;  // @go
        }
        Node z = new Node(key, p, y);  // @new
        if (y == null) {
            T.root = z;
        } else if (key < y.key) {
            y.left = z;
        } else {
            y.right = z;
        }
        while (z.parent != null && z.p < z.parent.p) {
            if (z == z.parent.left) {
                rotateInsert(T, z.parent, true);  // @rotate-right
            } else {
                rotateInsert(T, z.parent, false);  // @rotate-left
            }
        }
        return z;  // @done
    }
  `,
  javascript: `
    function rotateInsert(T, x, right) {
        const y = right ? x.left : x.right;
        const child = right ? y.right : y.left;
        if (child !== null) {
            child.parent = x;
        }
        if (right) {
            x.left = child;
            y.right = x;
        } else {
            x.right = child;
            y.left = x;
        }
        y.parent = x.parent;
        if (x.parent === null) {
            T.root = y;
        } else if (x === x.parent.left) {
            x.parent.left = y;
        } else {
            x.parent.right = y;
        }
        x.parent = y;
    }

    function insert(T, key, p) {
        let y = null;
        let x = T.root;
        while (x !== null) {
            if (key === x.key) {
                return null;  // @present
            }
            y = x;
            x = key < x.key ? x.left : x.right;  // @go
        }
        const z = new Node(key, p, y);  // @new
        if (y === null) {
            T.root = z;
        } else if (key < y.key) {
            y.left = z;
        } else {
            y.right = z;
        }
        while (z.parent !== null && z.p < z.parent.p) {
            if (z === z.parent.left) {
                rotateInsert(T, z.parent, true);  // @rotate-right
            } else {
                rotateInsert(T, z.parent, false);  // @rotate-left
            }
        }
        return z;  // @done
    }
  `,
});

export const TREAP_DELETE = listing('delete', {
  pseudocode: `
    TREAP-DELETE(T, key)
        z = T.root
        while z ≠ NIL and key ≠ z.key  // @find
            if key < z.key
                z = z.left
            else z = z.right
        if z == NIL
            return FALSE  // @missing
        while z.left ≠ NIL and z.right ≠ NIL
            if z.left.p ≤ z.right.p
                RIGHT-ROTATE(T, z)  // @rotate-right
            else LEFT-ROTATE(T, z)  // @rotate-left
        if z.left == NIL
            TRANSPLANT(T, z, z.right)  // @no-left
        else TRANSPLANT(T, z, z.left)  // @no-right
        return TRUE
  `,
  python: `
    def delete(T, key):
        z = T.root
        while z is not None and key != z.key:  # @find
            z = z.left if key < z.key else z.right
        if z is None:
            return False  # @missing
        while z.left is not None and z.right is not None:
            if z.left.p <= z.right.p:
                rotate_right(T, z)  # @rotate-right
            else:
                rotate_left(T, z)  # @rotate-left
        if z.left is None:
            transplant(T, z, z.right)  # @no-left
        else:
            transplant(T, z, z.left)  # @no-right
        return True
  `,
  cpp: `
    void rotateDelete(Tree& T, Node* x, bool right) {
        Node* y = right ? x->left : x->right;
        Node* child = right ? y->right : y->left;
        if (child != nullptr) {
            child->parent = x;
        }
        if (right) {
            x->left = child;
            y->right = x;
        } else {
            x->right = child;
            y->left = x;
        }
        y->parent = x->parent;
        if (x->parent == nullptr) {
            T.root = y;
        } else if (x == x->parent->left) {
            x->parent->left = y;
        } else {
            x->parent->right = y;
        }
        x->parent = y;
    }

    void transplant(Tree& T, Node* z, Node* child) {
        if (z->parent == nullptr) {
            T.root = child;
        } else if (z == z->parent->left) {
            z->parent->left = child;
        } else {
            z->parent->right = child;
        }
        if (child != nullptr) {
            child->parent = z->parent;
        }
    }

    bool treapDelete(Tree& T, double key) {
        Node* z = T.root;
        while (z != nullptr && key != z->key) {  // @find
            z = key < z->key ? z->left : z->right;
        }
        if (z == nullptr) {
            return false;  // @missing
        }
        while (z->left != nullptr && z->right != nullptr) {
            if (z->left->p <= z->right->p) {
                rotateDelete(T, z, true);  // @rotate-right
            } else {
                rotateDelete(T, z, false);  // @rotate-left
            }
        }
        if (z->left == nullptr) {
            transplant(T, z, z->right);  // @no-left
        } else {
            transplant(T, z, z->left);  // @no-right
        }
        delete z;
        return true;
    }
  `,
  java: `
    static void rotateDelete(Tree T, Node x, boolean right) {
        Node y = right ? x.left : x.right;
        Node child = right ? y.right : y.left;
        if (child != null) {
            child.parent = x;
        }
        if (right) {
            x.left = child;
            y.right = x;
        } else {
            x.right = child;
            y.left = x;
        }
        y.parent = x.parent;
        if (x.parent == null) {
            T.root = y;
        } else if (x == x.parent.left) {
            x.parent.left = y;
        } else {
            x.parent.right = y;
        }
        x.parent = y;
    }

    static void transplant(Tree T, Node z, Node child) {
        if (z.parent == null) {
            T.root = child;
        } else if (z == z.parent.left) {
            z.parent.left = child;
        } else {
            z.parent.right = child;
        }
        if (child != null) {
            child.parent = z.parent;
        }
    }

    static boolean treapDelete(Tree T, double key) {
        Node z = T.root;
        while (z != null && key != z.key) {  // @find
            z = key < z.key ? z.left : z.right;
        }
        if (z == null) {
            return false;  // @missing
        }
        while (z.left != null && z.right != null) {
            if (z.left.p <= z.right.p) {
                rotateDelete(T, z, true);  // @rotate-right
            } else {
                rotateDelete(T, z, false);  // @rotate-left
            }
        }
        if (z.left == null) {
            transplant(T, z, z.right);  // @no-left
        } else {
            transplant(T, z, z.left);  // @no-right
        }
        return true;
    }
  `,
  javascript: `
    function rotateDelete(T, x, right) {
        const y = right ? x.left : x.right;
        const child = right ? y.right : y.left;
        if (child !== null) {
            child.parent = x;
        }
        if (right) {
            x.left = child;
            y.right = x;
        } else {
            x.right = child;
            y.left = x;
        }
        y.parent = x.parent;
        if (x.parent === null) {
            T.root = y;
        } else if (x === x.parent.left) {
            x.parent.left = y;
        } else {
            x.parent.right = y;
        }
        x.parent = y;
    }

    function transplant(T, z, child) {
        if (z.parent === null) {
            T.root = child;
        } else if (z === z.parent.left) {
            z.parent.left = child;
        } else {
            z.parent.right = child;
        }
        if (child !== null) {
            child.parent = z.parent;
        }
    }

    function treapDelete(T, key) {
        let z = T.root;
        while (z !== null && key !== z.key) {  // @find
            z = key < z.key ? z.left : z.right;
        }
        if (z === null) {
            return false;  // @missing
        }
        while (z.left !== null && z.right !== null) {
            if (z.left.p <= z.right.p) {
                rotateDelete(T, z, true);  // @rotate-right
            } else {
                rotateDelete(T, z, false);  // @rotate-left
            }
        }
        if (z.left === null) {
            transplant(T, z, z.right);  // @no-left
        } else {
            transplant(T, z, z.left);  // @no-right
        }
        return true;
    }
  `,
});
