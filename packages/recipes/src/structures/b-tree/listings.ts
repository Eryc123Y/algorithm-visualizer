/**
 * The code of B-tree search, insertion and deletion (ADR 0035), in
 * pseudocode in CLRS's conventions, with indices from 0, and in Python,
 * written for this project. CLRS gives deletion in prose; this pseudocode
 * follows its cases, which name the steps.
 */
import { listing } from '../../snippet.ts';

export const BT_SEARCH = listing('search', {
  pseudocode: `
    B-TREE-SEARCH(x, k)
        i = 0
        while i < x.n and k > x.key[i]
            i = i + 1
        if i < x.n and k == x.key[i]
            return (x, i)  // @found
        elseif x.leaf
            return NIL  // @missing
        else return B-TREE-SEARCH(x.c[i], k)  // @down
  `,
  python: `
    def search(x, k):
        i = 0
        while i < len(x.keys) and k > x.keys[i]:
            i += 1
        if i < len(x.keys) and k == x.keys[i]:
            return x, i  # @found
        if x.leaf:
            return None  # @missing
        return search(x.c[i], k)  # @down
  `,
  cpp: `
    optional<pair<Node*, int>> search(Node* x, Key k) {
        int i = 0;
        while (i < x->keys.size() && k > x->keys[i]) {
            i++;
        }
        if (i < x->keys.size() && k == x->keys[i]) {
            return make_pair(x, i); // @found
        }
        if (x->c.size() == 0) {
            return nullopt; // @missing
        }
        return search(x->c[i], k); // @down
    }
  `,
  java: `
    static <Key extends Comparable<Key>> Hit<Key> search(Node<Key> x, Key k) {
        int i = 0;
        while (i < x.keys.size() && k.compareTo(x.keys.get(i)) > 0) {
            i++;
        }
        if (i < x.keys.size() && k.compareTo(x.keys.get(i)) == 0) {
            return new Hit<>(x, i); // @found
        }
        if (x.c.size() == 0) {
            return null; // @missing
        }
        return search(x.c.get(i), k); // @down
    }
  `,
  javascript: `
    function search(x, k) {
        let i = 0;
        while (i < x.keys.length && k > x.keys[i]) {
            i++;
        }
        if (i < x.keys.length && k === x.keys[i]) {
            return [x, i]; // @found
        }
        if (x.c.length === 0) {
            return null; // @missing
        }
        return search(x.c[i], k); // @down
    }
  `,
});

export const BT_INSERT = listing('insert', {
  pseudocode: `
    B-TREE-INSERT(T, k)  // one pass down, splitting full nodes first
        if B-TREE-SEARCH(T.root, k) ≠ NIL
            return  // already in the tree  // @present
        r = T.root
        if r.n == 2t - 1
            s = a new node with no keys, s.c[0] = r; T.root = s  // @grow
            B-TREE-SPLIT-CHILD(s, 0)
        x = T.root
        while not x.leaf
            i = the number of keys of x less than k
            if x.c[i].n == 2t - 1
                B-TREE-SPLIT-CHILD(x, i)  // @split
                if k > x.key[i]
                    i = i + 1
            x = x.c[i]  // @down
        insert k into x at its place  // @leaf

    B-TREE-SPLIT-CHILD(x, i)  // x.c[i] is full: 2t − 1 keys
        y = x.c[i]; z = a new node
        z takes y's last t − 1 keys and, unless y is a leaf, its last t children
        y keeps its first t − 1 keys and t children
        insert y.key[t − 1] into x at i, and z into x's children at i + 1
  `,
  python: `
    def insert(T, k):
        # one pass down, splitting full nodes first
        if search(T.root, k):
            return  # already in the tree  # @present
        r = T.root
        if len(r.keys) == 2 * t - 1:
            T.root = Node(c=[r])  # @grow
            split_child(T.root, 0)
        x = T.root
        while not x.leaf:
            i = bisect_left(x.keys, k)
            if len(x.c[i].keys) == 2 * t - 1:
                split_child(x, i)  # @split
                if k > x.keys[i]:
                    i += 1
            x = x.c[i]  # @down
        insort(x.keys, k)  # @leaf

    def split_child(x, i):
        y = x.c[i]
        z = Node(keys=y.keys[t:], c=y.c[t:])
        x.keys.insert(i, y.keys[t - 1])
        x.c.insert(i + 1, z)
        y.keys, y.c = y.keys[:t - 1], y.c[:t]
  `,
  cpp: `
    void splitChild(Node* x, int i, int t) {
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

    void insert(Tree& tree, Key k) {
        if (search(tree.root, k).has_value()) {
            return; // @present
        }
        int t = tree.t;
        Node* r = tree.root;
        if (r->keys.size() == 2 * t - 1) {
            tree.root = new Node(); // @grow
            tree.root->c.push_back(r);
            splitChild(tree.root, 0, t);
        }
        Node* x = tree.root;
        while (x->c.size() > 0) {
            int i = 0;
            while (i < x->keys.size() && k > x->keys[i]) {
                i++;
            }
            if (x->c[i]->keys.size() == 2 * t - 1) {
                splitChild(x, i, t); // @split
                if (k > x->keys[i]) {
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
    static <Key extends Comparable<Key>> void splitChild(Node<Key> x, int i, int t) {
        Node<Key> y = x.c.get(i);
        Node<Key> z = new Node<>();
        z.keys.addAll(y.keys.subList(t, y.keys.size()));
        x.keys.add(i, y.keys.get(t - 1));
        x.c.add(i + 1, z);
        y.keys.subList(t - 1, y.keys.size()).clear();
        if (y.c.size() > 0) {
            z.c.addAll(y.c.subList(t, y.c.size()));
            y.c.subList(t, y.c.size()).clear();
        }
    }

    static <Key extends Comparable<Key>> void insert(Tree<Key> tree, Key k) {
        if (search(tree.root, k) != null) {
            return; // @present
        }
        int t = tree.t;
        Node<Key> r = tree.root;
        if (r.keys.size() == 2 * t - 1) {
            tree.root = new Node<>(); // @grow
            tree.root.c.add(r);
            splitChild(tree.root, 0, t);
        }
        Node<Key> x = tree.root;
        while (x.c.size() > 0) {
            int i = 0;
            while (i < x.keys.size() && k.compareTo(x.keys.get(i)) > 0) {
                i++;
            }
            if (x.c.get(i).keys.size() == 2 * t - 1) {
                splitChild(x, i, t); // @split
                if (k.compareTo(x.keys.get(i)) > 0) {
                    i++;
                }
            }
            x = x.c.get(i); // @down
        }
        int i = 0;
        while (i < x.keys.size() && k.compareTo(x.keys.get(i)) > 0) {
            i++;
        }
        x.keys.add(i, k); // @leaf
    }
  `,
  javascript: `
    function splitChild(x, i, t) {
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

    function insert(tree, k) {
        if (search(tree.root, k) !== null) {
            return; // @present
        }
        const t = tree.t;
        const r = tree.root;
        if (r.keys.length === 2 * t - 1) {
            tree.root = new Node(); // @grow
            tree.root.c.push(r);
            splitChild(tree.root, 0, t);
        }
        let x = tree.root;
        while (x.c.length > 0) {
            let i = 0;
            while (i < x.keys.length && k > x.keys[i]) {
                i++;
            }
            if (x.c[i].keys.length === 2 * t - 1) {
                splitChild(x, i, t); // @split
                if (k > x.keys[i]) {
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

export const BT_DELETE = listing('delete', {
  pseudocode: `
    B-TREE-DELETE(x, k)  // x is the root, or has at least t keys
        i = the number of keys of x less than k
        if i < x.n and k == x.key[i]
            if x.leaf
                remove k from x  // case 1  // @case-1
            elseif x.c[i].n ≥ t
                k' = the greatest key below x.c[i]  // case 2a  // @case-2a
                B-TREE-DELETE(x.c[i], k'); put k' in k's place  // @lift-pred
            elseif x.c[i + 1].n ≥ t
                k' = the least key below x.c[i + 1]  // case 2b  // @case-2b
                B-TREE-DELETE(x.c[i + 1], k'); put k' in k's place  // @lift-succ
            else
                MERGE(x, i)  // case 2c: x.c[i] gets k and x.c[i + 1]  // @case-2c
                B-TREE-DELETE(x.c[i], k)
        elseif x.leaf
            return  // k is not in the tree  // @missing
        else
            if x.c[i].n == t - 1
                if a sibling of x.c[i] has at least t keys
                    move a key from it up into x and one from x down  // case 3a  // @case-3a
                else
                    MERGE(x.c[i] with a sibling and the key between)  // case 3b  // @case-3b
            B-TREE-DELETE(the child of x that holds k's place, k)  // @down
        if T.root.n == 0 and not T.root.leaf
            T.root = T.root.c[0]  // the tree loses a level  // @shrink
  `,
  python: `
    def delete(x, k):
        # x is the root, or has at least t keys
        i = bisect_left(x.keys, k)
        if i < len(x.keys) and x.keys[i] == k:
            if x.leaf:
                x.keys.pop(i)  # case 1  # @case-1
            elif len(x.c[i].keys) >= t:
                kp = greatest(x.c[i])  # case 2a  # @case-2a
                delete(x.c[i], kp); x.keys[i] = kp  # @lift-pred
            elif len(x.c[i + 1].keys) >= t:
                kp = least(x.c[i + 1])  # case 2b  # @case-2b
                delete(x.c[i + 1], kp); x.keys[i] = kp  # @lift-succ
            else:
                merge(x, i)  # case 2c  # @case-2c
                delete(x.c[i], k)
        elif x.leaf:
            return  # k is not in the tree  # @missing
        else:
            if len(x.c[i].keys) == t - 1:
                if can_borrow(x, i):
                    borrow(x, i)  # case 3a  # @case-3a
                else:
                    i = merge_with_sibling(x, i)  # case 3b  # @case-3b
            delete(x.c[i], k)  # @down
        if not T.root.keys and not T.root.leaf:
            T.root = T.root.c[0]  # the tree loses a level  # @shrink
  `,
  cpp: `
    void borrow(Node* x, int i, bool left) {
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

    void merge(Node* x, int i) {
        Node* y = x->c[i];
        Node* z = x->c[i + 1];
        y->keys.push_back(x->keys[i]);
        y->keys.insert(y->keys.end(), z->keys.begin(), z->keys.end());
        y->c.insert(y->c.end(), z->c.begin(), z->c.end());
        x->keys.erase(x->keys.begin() + i);
        x->c.erase(x->c.begin() + i + 1);
    }

    void erase(Tree& tree, Node* x, Key k) {
        int t = tree.t;
        int i = 0;
        while (i < x->keys.size() && k > x->keys[i]) {
            i++;
        }
        if (i < x->keys.size() && k == x->keys[i]) {
            if (x->c.size() == 0) {
                x->keys.erase(x->keys.begin() + i); // @case-1
            } else if (x->c[i]->keys.size() >= t) {
                Node* v = x->c[i]; // @case-2a
                while (v->c.size() > 0) {
                    v = v->c[v->keys.size()];
                }
                Key kp = v->keys[v->keys.size() - 1];
                erase(tree, x->c[i], kp);
                x->keys[i] = kp; // @lift-pred
            } else if (x->c[i + 1]->keys.size() >= t) {
                Node* v = x->c[i + 1]; // @case-2b
                while (v->c.size() > 0) {
                    v = v->c[0];
                }
                Key kp = v->keys[0];
                erase(tree, x->c[i + 1], kp);
                x->keys[i] = kp; // @lift-succ
            } else {
                merge(x, i); // @case-2c
                erase(tree, x->c[i], k);
            }
        } else if (x->c.size() == 0) {
            return; // @missing
        } else {
            if (x->c[i]->keys.size() == t - 1) {
                bool left = i > 0 && x->c[i - 1]->keys.size() >= t;
                if (left || (i + 1 < x->c.size() && x->c[i + 1]->keys.size() >= t)) {
                    borrow(x, i, left); // @case-3a
                } else {
                    if (i == x->keys.size()) {
                        i--;
                    }
                    merge(x, i); // @case-3b
                }
            }
            erase(tree, x->c[i], k); // @down
        }
        if (tree.root->keys.size() == 0 && tree.root->c.size() > 0) {
            tree.root = tree.root->c[0]; // @shrink
        }
    }
  `,
  java: `
    static <Key extends Comparable<Key>> void borrow(Node<Key> x, int i, boolean left) {
        Node<Key> y = x.c.get(i);
        if (left) {
            Node<Key> s = x.c.get(i - 1);
            int last = s.keys.size() - 1;
            y.keys.add(0, x.keys.get(i - 1));
            x.keys.set(i - 1, s.keys.get(last));
            s.keys.remove(last);
            if (s.c.size() > 0) {
                y.c.add(0, s.c.get(last + 1));
                s.c.remove(last + 1);
            }
        } else {
            Node<Key> s = x.c.get(i + 1);
            y.keys.add(x.keys.get(i));
            x.keys.set(i, s.keys.get(0));
            s.keys.remove(0);
            if (s.c.size() > 0) {
                y.c.add(s.c.get(0));
                s.c.remove(0);
            }
        }
    }

    static <Key extends Comparable<Key>> void merge(Node<Key> x, int i) {
        Node<Key> y = x.c.get(i);
        Node<Key> z = x.c.get(i + 1);
        y.keys.add(x.keys.get(i));
        y.keys.addAll(z.keys);
        y.c.addAll(z.c);
        x.keys.remove(i);
        x.c.remove(i + 1);
    }

    static <Key extends Comparable<Key>> void erase(Tree<Key> tree, Node<Key> x, Key k) {
        int t = tree.t;
        int i = 0;
        while (i < x.keys.size() && k.compareTo(x.keys.get(i)) > 0) {
            i++;
        }
        if (i < x.keys.size() && k.compareTo(x.keys.get(i)) == 0) {
            if (x.c.size() == 0) {
                x.keys.remove(i); // @case-1
            } else if (x.c.get(i).keys.size() >= t) {
                Node<Key> v = x.c.get(i); // @case-2a
                while (v.c.size() > 0) {
                    v = v.c.get(v.keys.size());
                }
                Key kp = v.keys.get(v.keys.size() - 1);
                erase(tree, x.c.get(i), kp);
                x.keys.set(i, kp); // @lift-pred
            } else if (x.c.get(i + 1).keys.size() >= t) {
                Node<Key> v = x.c.get(i + 1); // @case-2b
                while (v.c.size() > 0) {
                    v = v.c.get(0);
                }
                Key kp = v.keys.get(0);
                erase(tree, x.c.get(i + 1), kp);
                x.keys.set(i, kp); // @lift-succ
            } else {
                merge(x, i); // @case-2c
                erase(tree, x.c.get(i), k);
            }
        } else if (x.c.size() == 0) {
            return; // @missing
        } else {
            if (x.c.get(i).keys.size() == t - 1) {
                boolean left = i > 0 && x.c.get(i - 1).keys.size() >= t;
                if (left || (i + 1 < x.c.size() && x.c.get(i + 1).keys.size() >= t)) {
                    borrow(x, i, left); // @case-3a
                } else {
                    if (i == x.keys.size()) {
                        i--;
                    }
                    merge(x, i); // @case-3b
                }
            }
            erase(tree, x.c.get(i), k); // @down
        }
        if (tree.root.keys.size() == 0 && tree.root.c.size() > 0) {
            tree.root = tree.root.c.get(0); // @shrink
        }
    }
  `,
  javascript: `
    function borrow(x, i, left) {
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

    function merge(x, i) {
        const y = x.c[i];
        const z = x.c[i + 1];
        y.keys.push(x.keys[i]);
        y.keys.push(...z.keys);
        y.c.push(...z.c);
        x.keys.splice(i, 1);
        x.c.splice(i + 1, 1);
    }

    function erase(tree, x, k) {
        const t = tree.t;
        let i = 0;
        while (i < x.keys.length && k > x.keys[i]) {
            i++;
        }
        if (i < x.keys.length && k === x.keys[i]) {
            if (x.c.length === 0) {
                x.keys.splice(i, 1); // @case-1
            } else if (x.c[i].keys.length >= t) {
                let v = x.c[i]; // @case-2a
                while (v.c.length > 0) {
                    v = v.c[v.keys.length];
                }
                const kp = v.keys[v.keys.length - 1];
                erase(tree, x.c[i], kp);
                x.keys[i] = kp; // @lift-pred
            } else if (x.c[i + 1].keys.length >= t) {
                let v = x.c[i + 1]; // @case-2b
                while (v.c.length > 0) {
                    v = v.c[0];
                }
                const kp = v.keys[0];
                erase(tree, x.c[i + 1], kp);
                x.keys[i] = kp; // @lift-succ
            } else {
                merge(x, i); // @case-2c
                erase(tree, x.c[i], k);
            }
        } else if (x.c.length === 0) {
            return; // @missing
        } else {
            if (x.c[i].keys.length === t - 1) {
                const left = i > 0 && x.c[i - 1].keys.length >= t;
                if (left || (i + 1 < x.c.length && x.c[i + 1].keys.length >= t)) {
                    borrow(x, i, left); // @case-3a
                } else {
                    if (i === x.keys.length) {
                        i--;
                    }
                    merge(x, i); // @case-3b
                }
            }
            erase(tree, x.c[i], k); // @down
        }
        if (tree.root.keys.length === 0 && tree.root.c.length > 0) {
            tree.root = tree.root.c[0]; // @shrink
        }
    }
  `,
});
