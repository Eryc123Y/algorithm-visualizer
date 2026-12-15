/**
 * Code listings for pairing heap operations with matching anchors in five
 * languages. Nodes use the standard left-child, right-sibling, and `prev`
 * (parent if leftmost child, else left sibling) representation so that
 * `meld` and `decrease_key` run in O(1) time without parent-list scans.
 */
import { listing } from '../../snippet.ts';

const MELD_PSEUDOCODE = `
    MELD(a, b)
        if a == NIL
            return b
        if b == NIL
            return a
        if a.key ≤ b.key
            b.prev = a; b.sibling = a.child
            if a.child ≠ NIL
                a.child.prev = b
            a.child = b; a.prev = NIL; a.sibling = NIL
            return a
        a.prev = b; a.sibling = b.child
        if b.child ≠ NIL
            b.child.prev = a
        b.child = a; b.prev = NIL; b.sibling = NIL
        return b
`;

const MELD_PYTHON = `
    def meld(a, b):
        if a is None:
            return b
        if b is None:
            return a
        if a.key <= b.key:
            b.prev = a
            b.sibling = a.child
            if a.child is not None:
                a.child.prev = b
            a.child = b
            a.prev = a.sibling = None
            return a
        a.prev = b
        a.sibling = b.child
        if b.child is not None:
            b.child.prev = a
        b.child = a
        b.prev = b.sibling = None
        return b
`;

const MELD_CPP = (suffix: string) => `
    Node* meld${suffix}(Node* a, Node* b) {
        if (a == nullptr) {
            return b;
        }
        if (b == nullptr) {
            return a;
        }
        if (a->key > b->key) {
            Node* tmp = a;
            a = b;
            b = tmp;
        }
        b->prev = a;
        b->sibling = a->child;
        if (a->child != nullptr) {
            a->child->prev = b;
        }
        a->child = b;
        a->prev = nullptr;
        a->sibling = nullptr;
        return a;
    }
`;

const MELD_JAVA = (suffix: string) => `
    static Node meld${suffix}(Node a, Node b) {
        if (a == null) {
            return b;
        }
        if (b == null) {
            return a;
        }
        if (a.key > b.key) {
            Node tmp = a;
            a = b;
            b = tmp;
        }
        b.prev = a;
        b.sibling = a.child;
        if (a.child != null) {
            a.child.prev = b;
        }
        a.child = b;
        a.prev = null;
        a.sibling = null;
        return a;
    }
`;

const MELD_JAVASCRIPT = (suffix: string) => `
    function meld${suffix}(a, b) {
        if (a === null) {
            return b;
        }
        if (b === null) {
            return a;
        }
        if (a.key > b.key) {
            const tmp = a;
            a = b;
            b = tmp;
        }
        b.prev = a;
        b.sibling = a.child;
        if (a.child !== null) {
            a.child.prev = b;
        }
        a.child = b;
        a.prev = null;
        a.sibling = null;
        return a;
    }
`;

export const PAIRING_INSERT = listing('insert', {
  pseudocode: `
    PAIRING-HEAP-INSERT(H, key)
        x = NEW-NODE(key)  // @new
        if H.root == NIL
            H.root = x  // @first
        else H.root = MELD(H.root, x)  // @meld
${MELD_PSEUDOCODE}
  `,
  python: `
    def insert(H, key):
        x = Node(key)  # @new
        if H.root is None:
            H.root = x  # @first
        else:
            H.root = meld(H.root, x)  # @meld
${MELD_PYTHON}
  `,
  cpp: `
    ${MELD_CPP('Insert')}

    void insert(Heap& H, double key) {
        Node* x = new Node(key);  // @new
        if (H.root == nullptr) {
            H.root = x;  // @first
        } else {
            H.root = meldInsert(H.root, x);  // @meld
        }
    }
  `,
  java: `
    ${MELD_JAVA('Insert')}

    static void insert(Heap H, double key) {
        Node x = new Node(key);  // @new
        if (H.root == null) {
            H.root = x;  // @first
        } else {
            H.root = meldInsert(H.root, x);  // @meld
        }
    }
  `,
  javascript: `
    ${MELD_JAVASCRIPT('Insert')}

    function insert(H, key) {
        const x = new Node(key);  // @new
        if (H.root === null) {
            H.root = x;  // @first
        } else {
            H.root = meldInsert(H.root, x);  // @meld
        }
    }
  `,
});

export const PAIRING_UNION = listing('union', {
  pseudocode: `
    PAIRING-HEAP-UNION(H, H2)  // @second
        H.root = MELD(H.root, H2.root)  // @meld
        H2.root = NIL
        return H
${MELD_PSEUDOCODE}
  `,
  python: `
    def union(H, H2):  # @second
        H.root = meld(H.root, H2.root)  # @meld
        H2.root = None
        return H
${MELD_PYTHON}
  `,
  cpp: `
    ${MELD_CPP('Union')}

    Heap& pairUnion(Heap& H, Heap& H2) {  // @second
        H.root = meldUnion(H.root, H2.root);  // @meld
        H2.root = nullptr;
        return H;
    }
  `,
  java: `
    ${MELD_JAVA('Union')}

    static Heap pairUnion(Heap H, Heap H2) {  // @second
        H.root = meldUnion(H.root, H2.root);  // @meld
        H2.root = null;
        return H;
    }
  `,
  javascript: `
    ${MELD_JAVASCRIPT('Union')}

    function pairUnion(H, H2) {  // @second
        H.root = meldUnion(H.root, H2.root);  // @meld
        H2.root = null;
        return H;
    }
  `,
});

export const PAIRING_EXTRACT_MIN = listing('extract-min', {
  pseudocode: `
    PAIRING-HEAP-EXTRACT-MIN(H)
        z = H.root
        if z == NIL
            return NIL
        if z.child == NIL
            H.root = NIL  // @empty
            return z
        first = z.child; z.child = NIL  // @detach
        paired = empty list; cur = first
        while cur ≠ NIL
            a = cur; b = cur.sibling
            if b ≠ NIL
                cur = b.sibling; a.prev = NIL; a.sibling = NIL; b.prev = NIL; b.sibling = NIL
                append MELD(a, b) to paired  // @pair
            else
                cur = NIL; a.prev = NIL; a.sibling = NIL
                append a to paired
        acc = pop last from paired
        while paired is not empty
            acc = MELD(pop last from paired, acc)  // @merge
        H.root = acc
        return z
${MELD_PSEUDOCODE}
  `,
  python: `
    def extract_min(H):
        z = H.root
        if z is None:
            return None
        if z.child is None:
            H.root = None  # @empty
            return z
        first = z.child  # @detach
        z.child = None
        paired = []
        cur = first
        while cur is not None:
            a = cur
            b = cur.sibling
            cur = b.sibling if b is not None else None
            a.prev = a.sibling = None
            if b is not None:
                b.prev = b.sibling = None
                paired.append(meld(a, b))  # @pair
            else:
                paired.append(a)
        acc = paired.pop()
        while paired:
            acc = meld(paired.pop(), acc)  # @merge
        H.root = acc
        return z
${MELD_PYTHON}
  `,
  cpp: `
    ${MELD_CPP('Extract')}

    Node* extractMin(Heap& H) {
        Node* z = H.root;
        if (z == nullptr) {
            return nullptr;
        }
        if (z->child == nullptr) {
            H.root = nullptr;  // @empty
            return z;
        }
        Node* first = z->child;  // @detach
        z->child = nullptr;
        std::vector<Node*> paired;
        Node* cur = first;
        while (cur != nullptr) {
            Node* a = cur;
            Node* b = cur->sibling;
            cur = b != nullptr ? b->sibling : nullptr;
            a->prev = a->sibling = nullptr;
            if (b != nullptr) {
                b->prev = b->sibling = nullptr;
                paired.push_back(meldExtract(a, b));  // @pair
            } else {
                paired.push_back(a);
            }
        }
        int i = static_cast<int>(paired.size()) - 1;
        Node* acc = paired[i];
        while (i > 0) {
            i--;
            acc = meldExtract(paired[i], acc);  // @merge
        }
        H.root = acc;
        return z;
    }
  `,
  java: `
    ${MELD_JAVA('Extract')}

    static Node extractMin(Heap H) {
        Node z = H.root;
        if (z == null) {
            return null;
        }
        if (z.child == null) {
            H.root = null;  // @empty
            return z;
        }
        Node first = z.child;  // @detach
        z.child = null;
        List<Node> paired = new ArrayList<>();
        Node cur = first;
        while (cur != null) {
            Node a = cur;
            Node b = cur.sibling;
            cur = b != null ? b.sibling : null;
            a.prev = a.sibling = null;
            if (b != null) {
                b.prev = b.sibling = null;
                paired.add(meldExtract(a, b));  // @pair
            } else {
                paired.add(a);
            }
        }
        int i = paired.size() - 1;
        Node acc = paired.get(i);
        while (i > 0) {
            i--;
            acc = meldExtract(paired.get(i), acc);  // @merge
        }
        H.root = acc;
        return z;
    }
  `,
  javascript: `
    ${MELD_JAVASCRIPT('Extract')}

    function extractMin(H) {
        const z = H.root;
        if (z === null) {
            return null;
        }
        if (z.child === null) {
            H.root = null;  // @empty
            return z;
        }
        const first = z.child;  // @detach
        z.child = null;
        const paired = [];
        let cur = first;
        while (cur !== null) {
            const a = cur;
            const b = cur.sibling;
            cur = b !== null ? b.sibling : null;
            a.prev = a.sibling = null;
            if (b !== null) {
                b.prev = b.sibling = null;
                paired.push(meldExtract(a, b));  // @pair
            } else {
                paired.push(a);
            }
        }
        let i = paired.length - 1;
        let acc = paired[i];
        while (i > 0) {
            i--;
            acc = meldExtract(paired[i], acc);  // @merge
        }
        H.root = acc;
        return z;
    }
  `,
});

export const PAIRING_DECREASE_KEY = listing('decrease-key', {
  pseudocode: `
    PAIRING-HEAP-DECREASE-KEY(H, x, k)
        if k ≥ x.key
            error "new key must be smaller"
        x.key = k  // @decrease
        if x == H.root
            return
        if x.prev.child == x  // @cut
            x.prev.child = x.sibling
        else x.prev.sibling = x.sibling
        if x.sibling ≠ NIL
            x.sibling.prev = x.prev
        x.prev = NIL; x.sibling = NIL
        H.root = MELD(H.root, x)  // @meld
${MELD_PSEUDOCODE}
  `,
  python: `
    def decrease_key(H, x, k):
        if k >= x.key:
            raise ValueError('new key must be smaller')
        x.key = k  # @decrease
        if x is H.root:
            return
        if x.prev.child is x:  # @cut
            x.prev.child = x.sibling
        else:
            x.prev.sibling = x.sibling
        if x.sibling is not None:
            x.sibling.prev = x.prev
        x.prev = x.sibling = None
        H.root = meld(H.root, x)  # @meld
${MELD_PYTHON}
  `,
  cpp: `
    ${MELD_CPP('Decrease')}

    void decreaseKey(Heap& H, Node* x, double k) {
        if (k >= x->key) {
            throw std::invalid_argument("new key must be smaller");
        }
        x->key = k;  // @decrease
        if (x == H.root) {
            return;
        }
        if (x->prev->child == x) {  // @cut
            x->prev->child = x->sibling;
        } else {
            x->prev->sibling = x->sibling;
        }
        if (x->sibling != nullptr) {
            x->sibling->prev = x->prev;
        }
        x->prev = x->sibling = nullptr;
        H.root = meldDecrease(H.root, x);  // @meld
    }
  `,
  java: `
    ${MELD_JAVA('Decrease')}

    static void decreaseKey(Heap H, Node x, double k) {
        if (k >= x.key) {
            throw new IllegalArgumentException("new key must be smaller");
        }
        x.key = k;  // @decrease
        if (x == H.root) {
            return;
        }
        if (x.prev.child == x) {  // @cut
            x.prev.child = x.sibling;
        } else {
            x.prev.sibling = x.sibling;
        }
        if (x.sibling != null) {
            x.sibling.prev = x.prev;
        }
        x.prev = x.sibling = null;
        H.root = meldDecrease(H.root, x);  // @meld
    }
  `,
  javascript: `
    ${MELD_JAVASCRIPT('Decrease')}

    function decreaseKey(H, x, k) {
        if (k >= x.key) {
            throw new RangeError("new key must be smaller");
        }
        x.key = k;  // @decrease
        if (x === H.root) {
            return;
        }
        if (x.prev.child === x) {  // @cut
            x.prev.child = x.sibling;
        } else {
            x.prev.sibling = x.sibling;
        }
        if (x.sibling !== null) {
            x.sibling.prev = x.prev;
        }
        x.prev = x.sibling = null;
        H.root = meldDecrease(H.root, x);  // @meld
    }
  `,
});
