/**
 * Code listings for binomial heap operations with matching anchors in five
 * languages. Nodes maintain parent (`p`), leftmost child (`child`), right
 * sibling (`sibling`), and `degree` pointers; heaps wrap `H.head`. The Python
 * listings leave out the sorted root-list helper (`merge_roots`), which merges
 * two degree-ordered root lists in non-decreasing degree order.
 */
import { listing } from '../../snippet.ts';

const UNION_BODY_PSEUDOCODE = `        prev = NIL; x = H.head; next = x.sibling
        while next ≠ NIL
            if x.degree ≠ next.degree or (next.sibling ≠ NIL and next.sibling.degree == x.degree)
                prev = x; x = next  // @advance
            elseif x.key ≤ next.key
                x.sibling = next.sibling
                BINOMIAL-LINK(next, x)  // @link-right
            else
                if prev == NIL
                    H.head = next
                else prev.sibling = next
                BINOMIAL-LINK(x, next)  // @link-left
                x = next
            next = x.sibling
        return H

    BINOMIAL-LINK(y, z)
        y.p = z
        y.sibling = z.child
        z.child = y
        z.degree = z.degree + 1
`;

const UNION_BODY_PYTHON = `        prev, x, nxt = None, H.head, H.head.sibling
        while nxt is not None:
            if x.degree != nxt.degree or (nxt.sibling is not None and nxt.sibling.degree == x.degree):
                prev, x = x, nxt  # @advance
            elif x.key <= nxt.key:
                x.sibling = nxt.sibling
                link(nxt, x)  # @link-right
            else:
                if prev is None:
                    H.head = nxt
                else:
                    prev.sibling = nxt
                link(x, nxt)  # @link-left
                x = nxt
            nxt = x.sibling
        return H

    def link(y, z):
        y.p = z
        y.sibling = z.child
        z.child = y
        z.degree += 1
`;

// Keep helpers distinct when a sequence joins several operations.
type UnionUse = 'insert' | 'union' | 'extract-min';
function unionLabels(op: UnionUse) {
  return {
    suffix: op === 'insert' ? 'Insert' : op === 'union' ? '' : 'Extract',
    second: op === 'union' ? '  // @second' : '',
    merge: op === 'insert' ? '' : '  // @merge',
  };
}

const UNION_CPP = (op: UnionUse) => {
  const { suffix, second, merge } = unionLabels(op);
  return `
    Node* mergeRoots${suffix}(Node* a, Node* b) {
        Node* head = nullptr;
        Node* tail = nullptr;
        while (a != nullptr || b != nullptr) {
            Node* next;
            if (b == nullptr || (a != nullptr && a->degree <= b->degree)) {
                next = a;
                a = a->sibling;
            } else {
                next = b;
                b = b->sibling;
            }
            if (tail == nullptr) {
                head = next;
            } else {
                tail->sibling = next;
            }
            tail = next;
        }
        return head;
    }

    void link${suffix}(Node* y, Node* z) {
        y->p = z;
        y->sibling = z->child;
        z->child = y;
        z->degree++;
    }

    Heap& binomUnion${suffix}(Heap& H, Heap& H2) {${second}
        H.head = mergeRoots${suffix}(H.head, H2.head);${merge}
        H2.head = nullptr;
        if (H.head == nullptr) {
            return H;
        }
        Node* prev = nullptr;
        Node* x = H.head;
        Node* next = x->sibling;
        while (next != nullptr) {
            if (x->degree != next->degree || (next->sibling != nullptr && next->sibling->degree == x->degree)) {
                prev = x;
                x = next;  // @advance
            } else if (x->key <= next->key) {
                x->sibling = next->sibling;
                link${suffix}(next, x);  // @link-right
            } else {
                if (prev == nullptr) {
                    H.head = next;
                } else {
                    prev->sibling = next;
                }
                link${suffix}(x, next);  // @link-left
                x = next;
            }
            next = x->sibling;
        }
        return H;
    }
`;
};
const UNION_JAVA = (op: UnionUse) => {
  const { suffix, second, merge } = unionLabels(op);
  return `
    static Node mergeRoots${suffix}(Node a, Node b) {
        Node head = null;
        Node tail = null;
        while (a != null || b != null) {
            Node next;
            if (b == null || (a != null && a.degree <= b.degree)) {
                next = a;
                a = a.sibling;
            } else {
                next = b;
                b = b.sibling;
            }
            if (tail == null) {
                head = next;
            } else {
                tail.sibling = next;
            }
            tail = next;
        }
        return head;
    }

    static void link${suffix}(Node y, Node z) {
        y.p = z;
        y.sibling = z.child;
        z.child = y;
        z.degree++;
    }

    static Heap binomUnion${suffix}(Heap H, Heap H2) {${second}
        H.head = mergeRoots${suffix}(H.head, H2.head);${merge}
        H2.head = null;
        if (H.head == null) {
            return H;
        }
        Node prev = null;
        Node x = H.head;
        Node next = x.sibling;
        while (next != null) {
            if (x.degree != next.degree || (next.sibling != null && next.sibling.degree == x.degree)) {
                prev = x;
                x = next;  // @advance
            } else if (x.key <= next.key) {
                x.sibling = next.sibling;
                link${suffix}(next, x);  // @link-right
            } else {
                if (prev == null) {
                    H.head = next;
                } else {
                    prev.sibling = next;
                }
                link${suffix}(x, next);  // @link-left
                x = next;
            }
            next = x.sibling;
        }
        return H;
    }
`;
};
const UNION_JAVASCRIPT = (op: UnionUse) => {
  const { suffix, second, merge } = unionLabels(op);
  return `
    function mergeRoots${suffix}(a, b) {
        let head = null;
        let tail = null;
        while (a !== null || b !== null) {
            let next;
            if (b === null || (a !== null && a.degree <= b.degree)) {
                next = a;
                a = a.sibling;
            } else {
                next = b;
                b = b.sibling;
            }
            if (tail === null) {
                head = next;
            } else {
                tail.sibling = next;
            }
            tail = next;
        }
        return head;
    }

    function link${suffix}(y, z) {
        y.p = z;
        y.sibling = z.child;
        z.child = y;
        z.degree++;
    }

    function binomUnion${suffix}(H, H2) {${second}
        H.head = mergeRoots${suffix}(H.head, H2.head);${merge}
        H2.head = null;
        if (H.head === null) {
            return H;
        }
        let prev = null;
        let x = H.head;
        let next = x.sibling;
        while (next !== null) {
            if (x.degree !== next.degree || (next.sibling !== null && next.sibling.degree === x.degree)) {
                prev = x;
                x = next;  // @advance
            } else if (x.key <= next.key) {
                x.sibling = next.sibling;
                link${suffix}(next, x);  // @link-right
            } else {
                if (prev === null) {
                    H.head = next;
                } else {
                    prev.sibling = next;
                }
                link${suffix}(x, next);  // @link-left
                x = next;
            }
            next = x.sibling;
        }
        return H;
    }
`;
};
export const BINOMIAL_INSERT = listing('insert', {
  pseudocode: `
    BINOMIAL-HEAP-INSERT(H, key)
        H2 = MAKE-BINOMIAL-HEAP()
        H2.head = NEW-NODE(key)  // @new
        BINOMIAL-HEAP-UNION(H, H2)

    BINOMIAL-HEAP-UNION(H, H2)
        H.head = BINOMIAL-HEAP-MERGE(H, H2)
        H2.head = NIL
        if H.head == NIL
            return H
${UNION_BODY_PSEUDOCODE}
  `,
  python: `
    def insert(H, key):
        H2 = Heap()
        H2.head = Node(key)  # @new
        union(H, H2)

    def union(H, H2):
        H.head = merge_roots(H, H2)
        H2.head = None
        if H.head is None:
            return H
${UNION_BODY_PYTHON}
  `,
  cpp: `
    ${UNION_CPP('insert')}

    void insert(Heap& H, double key) {
        Heap H2;
        H2.head = new Node(key);  // @new
        binomUnionInsert(H, H2);
    }
  `,
  java: `
    ${UNION_JAVA('insert')}

    static void insert(Heap H, double key) {
        Heap H2 = new Heap();
        H2.head = new Node(key);  // @new
        binomUnionInsert(H, H2);
    }
  `,
  javascript: `
    ${UNION_JAVASCRIPT('insert')}

    function insert(H, key) {
        const H2 = new Heap();
        H2.head = new Node(key);  // @new
        binomUnionInsert(H, H2);
    }
  `,
});

export const BINOMIAL_UNION = listing('union', {
  pseudocode: `
    BINOMIAL-HEAP-UNION(H, H2)  // @second
        H.head = BINOMIAL-HEAP-MERGE(H, H2)  // @merge
        H2.head = NIL
        if H.head == NIL
            return H
${UNION_BODY_PSEUDOCODE}
  `,
  python: `
    def union(H, H2):  # @second
        H.head = merge_roots(H, H2)  # @merge
        H2.head = None
        if H.head is None:
            return H
${UNION_BODY_PYTHON}
  `,
  cpp: UNION_CPP('union'),
  java: UNION_JAVA('union'),
  javascript: UNION_JAVASCRIPT('union'),
});

export const BINOMIAL_EXTRACT_MIN = listing('extract-min', {
  pseudocode: `
    BINOMIAL-HEAP-EXTRACT-MIN(H)
        if H.head == NIL
            return NIL
        find the root z in H with the least key  // @find-min
        remove z from the root list of H  // @remove
        reverse z's children into a new heap H2, clearing each parent
        BINOMIAL-HEAP-UNION(H, H2)
        return z

    BINOMIAL-HEAP-UNION(H, H2)
        H.head = BINOMIAL-HEAP-MERGE(H, H2)  // @merge
        H2.head = NIL
        if H.head == NIL
            return H
${UNION_BODY_PSEUDOCODE}
  `,
  python: `
    def extract_min(H):
        if H.head is None:
            return None
        prev, cur = None, H.head
        min_prev, z = None, cur
        while cur is not None:  # @find-min
            if cur.key < z.key:
                min_prev, z = prev, cur
            prev, cur = cur, cur.sibling
        if min_prev is None:  # @remove
            H.head = z.sibling
        else:
            min_prev.sibling = z.sibling
        child, rev = z.child, None
        while child is not None:
            nxt = child.sibling
            child.p = None
            child.sibling = rev
            rev = child
            child = nxt
        z.p = z.child = z.sibling = None
        z.degree = 0
        H2 = Heap()
        H2.head = rev
        union(H, H2)
        return z

    def union(H, H2):
        H.head = merge_roots(H, H2)  # @merge
        H2.head = None
        if H.head is None:
            return H
${UNION_BODY_PYTHON}
  `,
  cpp: `
    ${UNION_CPP('extract-min')}

    Node* extractMin(Heap& H) {
        if (H.head == nullptr) {
            return nullptr;
        }
        Node* prev = nullptr;
        Node* cur = H.head;
        Node* minPrev = nullptr;
        Node* z = cur;
        while (cur != nullptr) {  // @find-min
            if (cur->key < z->key) {
                minPrev = prev;
                z = cur;
            }
            prev = cur;
            cur = cur->sibling;
        }
        if (minPrev == nullptr) {  // @remove
            H.head = z->sibling;
        } else {
            minPrev->sibling = z->sibling;
        }
        Node* child = z->child;
        Node* rev = nullptr;
        while (child != nullptr) {
            Node* next = child->sibling;
            child->p = nullptr;
            child->sibling = rev;
            rev = child;
            child = next;
        }
        z->p = z->child = z->sibling = nullptr;
        z->degree = 0;
        Heap H2;
        H2.head = rev;
        binomUnionExtract(H, H2);
        return z;
    }
  `,
  java: `
    ${UNION_JAVA('extract-min')}

    static Node extractMin(Heap H) {
        if (H.head == null) {
            return null;
        }
        Node prev = null;
        Node cur = H.head;
        Node minPrev = null;
        Node z = cur;
        while (cur != null) {  // @find-min
            if (cur.key < z.key) {
                minPrev = prev;
                z = cur;
            }
            prev = cur;
            cur = cur.sibling;
        }
        if (minPrev == null) {  // @remove
            H.head = z.sibling;
        } else {
            minPrev.sibling = z.sibling;
        }
        Node child = z.child;
        Node rev = null;
        while (child != null) {
            Node next = child.sibling;
            child.p = null;
            child.sibling = rev;
            rev = child;
            child = next;
        }
        z.p = z.child = z.sibling = null;
        z.degree = 0;
        Heap H2 = new Heap();
        H2.head = rev;
        binomUnionExtract(H, H2);
        return z;
    }
  `,
  javascript: `
    ${UNION_JAVASCRIPT('extract-min')}

    function extractMin(H) {
        if (H.head === null) {
            return null;
        }
        let prev = null;
        let cur = H.head;
        let minPrev = null;
        let z = cur;
        while (cur !== null) {  // @find-min
            if (cur.key < z.key) {
                minPrev = prev;
                z = cur;
            }
            prev = cur;
            cur = cur.sibling;
        }
        if (minPrev === null) {  // @remove
            H.head = z.sibling;
        } else {
            minPrev.sibling = z.sibling;
        }
        let child = z.child;
        let rev = null;
        while (child !== null) {
            const next = child.sibling;
            child.p = null;
            child.sibling = rev;
            rev = child;
            child = next;
        }
        z.p = z.child = z.sibling = null;
        z.degree = 0;
        const H2 = new Heap();
        H2.head = rev;
        binomUnionExtract(H, H2);
        return z;
    }
  `,
});

export const BINOMIAL_DECREASE_KEY = listing('decrease-key', {
  pseudocode: `
    BINOMIAL-HEAP-DECREASE-KEY(H, x, k)
        if k ≥ x.key
            error "new key must be smaller"
        x.key = k  // @decrease
        y = x; z = y.p
        while z ≠ NIL and y.key < z.key
            exchange y.key with z.key  // @bubble
            y = z; z = y.p
  `,
  python: `
    def decrease_key(H, x, k):
        if k >= x.key:
            raise ValueError('new key must be smaller')
        x.key = k  # @decrease
        y, z = x, x.p
        while z is not None and y.key < z.key:
            y.key, z.key = z.key, y.key  # @bubble
            y, z = z, z.p
  `,
  cpp: `
    void decreaseKey(Heap& H, Node* x, double k) {
        if (k >= x->key) {
            throw std::invalid_argument("new key must be smaller");
        }
        x->key = k;  // @decrease
        Node* y = x;
        Node* z = y->p;
        while (z != nullptr && y->key < z->key) {
            double tmp = y->key;
            y->key = z->key;  // @bubble
            z->key = tmp;
            y = z;
            z = z->p;
        }
    }
  `,
  java: `
    static void decreaseKey(Heap H, Node x, double k) {
        if (k >= x.key) {
            throw new IllegalArgumentException("new key must be smaller");
        }
        x.key = k;  // @decrease
        Node y = x;
        Node z = y.p;
        while (z != null && y.key < z.key) {
            double tmp = y.key;
            y.key = z.key;  // @bubble
            z.key = tmp;
            y = z;
            z = z.p;
        }
    }
  `,
  javascript: `
    function decreaseKey(H, x, k) {
        if (k >= x.key) {
            throw new RangeError("new key must be smaller");
        }
        x.key = k;  // @decrease
        let y = x;
        let z = y.p;
        while (z !== null && y.key < z.key) {
            const tmp = y.key;
            y.key = z.key;  // @bubble
            z.key = tmp;
            y = z;
            z = z.p;
        }
    }
  `,
});

export const BINOMIAL_DELETE = listing('delete', {
  pseudocode: `
    BINOMIAL-HEAP-DELETE(H, x)
        BINOMIAL-HEAP-DECREASE-KEY(H, x, −∞)  // @decrease
        BINOMIAL-HEAP-EXTRACT-MIN(H)  // @extract
  `,
  python: `
    def delete(H, x):
        decrease_key(H, x, float('-inf'))  # @decrease
        extract_min(H)  # @extract
  `,
  cpp: `
    void decreaseKey(Heap&, Node*, double);
    Node* extractMin(Heap&);

    void binomDelete(Heap& H, Node* x) {
        decreaseKey(H, x, -std::numeric_limits<double>::infinity());  // @decrease
        extractMin(H);  // @extract
    }
  `,
  java: `
    static void binomDelete(Heap H, Node x) {
        decreaseKey(H, x, Double.NEGATIVE_INFINITY);  // @decrease
        extractMin(H);  // @extract
    }
  `,
  javascript: `
    function binomDelete(H, x) {
        decreaseKey(H, x, -Infinity);  // @decrease
        extractMin(H);  // @extract
    }
  `,
});

/** Maps sub-operation steps of DECREASE-KEY and EXTRACT-MIN onto DELETE. */
export const DELETE_STANDS: Readonly<Record<string, string>> = {
  bubble: 'decrease',
  'find-min': 'extract',
  remove: 'extract',
  merge: 'extract',
  advance: 'extract',
  'link-right': 'extract',
  'link-left': 'extract',
};
