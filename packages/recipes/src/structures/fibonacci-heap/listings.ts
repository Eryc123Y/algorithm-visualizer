/**
 * The code of the Fibonacci heap's operations (ADR 0034), in five languages. The root
 * list and every list of children are circular doubly linked lists, so a
 * node joins or leaves one in constant time; the Python leaves those list
 * helpers (`splice_left`, `unlink`) out. In C++, Java and JavaScript,
 * H.head is the first root as drawn. H.min can be anywhere in that ring.
 */
import { listing } from '../../snippet.ts';

export const FIB_INSERT = listing('insert', {
  pseudocode: `
    FIB-HEAP-INSERT(H, key)
        x = a new node with key, degree 0, no parent or child, unmarked
        if H.min == NIL
            the root list is just x; H.min = x  // @first
        else
            put x in the root list, just left of H.min  // @insert
            if x.key < H.min.key
                H.min = x  // @new-min
        H.n = H.n + 1
  `,
  python: `
    def insert(H, key):
        x = Node(key)  # degree 0, no parent or child, unmarked
        if H.min is None:
            H.min = x  # a root list of one  # @first
        else:
            splice_left(H.min, x)  # just left of H.min  # @insert
            if x.key < H.min.key:
                H.min = x  # @new-min
        H.n += 1
  `,
  cpp: `
    void insert(Heap& H, double key) {
        Node* x = new Node(key);
        if (H.min == nullptr) {
            H.head = H.min = x;  // @first
        } else {
            x->left = H.min->left;  // @insert
            x->right = H.min;
            x->left->right = x;
            H.min->left = x;
            if (H.head == H.min) {
                H.head = x;
            }
            if (x->key < H.min->key) {
                H.min = x;  // @new-min
            }
        }
        H.n++;
    }
  `,
  java: `
    static void insert(Heap H, double key) {
        Node x = new Node(key);
        if (H.min == null) {
            H.head = H.min = x;  // @first
        } else {
            x.left = H.min.left;  // @insert
            x.right = H.min;
            x.left.right = x;
            H.min.left = x;
            if (H.head == H.min) {
                H.head = x;
            }
            if (x.key < H.min.key) {
                H.min = x;  // @new-min
            }
        }
        H.n++;
    }
  `,
  javascript: `
    function insert(H, key) {
        const x = new Node(key);
        if (H.min === null) {
            H.head = H.min = x;  // @first
        } else {
            x.left = H.min.left;  // @insert
            x.right = H.min;
            x.left.right = x;
            H.min.left = x;
            if (H.head === H.min) {
                H.head = x;
            }
            if (x.key < H.min.key) {
                H.min = x;  // @new-min
            }
        }
        H.n++;
    }
  `,
});

export const FIB_UNION = listing('union', {
  pseudocode: `
    FIB-HEAP-UNION(H, H2)  // H takes every tree of H2  // @second
        join H2's root list to H's  // @join
        if H.min == NIL or (H2.min ≠ NIL and H2.min.key < H.min.key)
            H.min = H2.min  // @new-min
        H.n = H.n + H2.n
  `,
  python: `
    def union(H, H2):  # @second
        # H takes every tree of H2
        concat(H.min, H2.min)  # join the two root lists  # @join
        if H.min is None or (H2.min and H2.min.key < H.min.key):
            H.min = H2.min  # @new-min
        H.n += H2.n
  `,
  cpp: `
    void concat(Node* a, Node* b) {
        if (a != nullptr && b != nullptr) {
            Node* tail = a->left;
            a->left = b->left;
            a->left->right = a;
            b->left = tail;
            tail->right = b;
        }
    }

    void fibUnion(Heap& H, Heap& H2) {  // @second
        concat(H.head, H2.head);  // @join
        if (H.head == nullptr) {
            H.head = H2.head;
        }
        if (H.min == nullptr || (H2.min != nullptr && H2.min->key < H.min->key)) {
            H.min = H2.min;  // @new-min
        }
        H.n += H2.n;
        H2.head = H2.min = nullptr;
        H2.n = 0;
    }
  `,
  java: `
    static void concat(Node a, Node b) {
        if (a != null && b != null) {
            Node tail = a.left;
            a.left = b.left;
            a.left.right = a;
            b.left = tail;
            tail.right = b;
        }
    }

    static void fibUnion(Heap H, Heap H2) {  // @second
        concat(H.head, H2.head);  // @join
        if (H.head == null) {
            H.head = H2.head;
        }
        if (H.min == null || (H2.min != null && H2.min.key < H.min.key)) {
            H.min = H2.min;  // @new-min
        }
        H.n += H2.n;
        H2.head = H2.min = null;
        H2.n = 0;
    }
  `,
  javascript: `
    function concat(a, b) {
        if (a !== null && b !== null) {
            const tail = a.left;
            a.left = b.left;
            a.left.right = a;
            b.left = tail;
            tail.right = b;
        }
    }

    function fibUnion(H, H2) {  // @second
        concat(H.head, H2.head);  // @join
        if (H.head === null) {
            H.head = H2.head;
        }
        if (H.min === null || (H2.min !== null && H2.min.key < H.min.key)) {
            H.min = H2.min;  // @new-min
        }
        H.n += H2.n;
        H2.head = H2.min = null;
        H2.n = 0;
    }
  `,
});

export const FIB_EXTRACT_MIN = listing('extract-min', {
  pseudocode: `
    FIB-HEAP-EXTRACT-MIN(H)
        z = H.min
        for each child x of z
            put x in the root list where z is; x.p = NIL  // @children
        take z out of the root list  // @remove
        if z == z.right
            H.min = NIL  // the heap is now empty  // @empty
        else
            H.min = z.right
            CONSOLIDATE(H)
        H.n = H.n - 1
        return z

    CONSOLIDATE(H)  // until no two roots have the same degree
        A = a new array A[0 : D(H.n)] of NIL  // @array
        for each node w in the root list, once round from H.min
            x = w; d = x.degree  // @root
            while A[d] ≠ NIL
                y = A[d]  // another root of degree d
                if x.key > y.key
                    exchange x with y
                FIB-HEAP-LINK(H, y, x)  // @link
                A[d] = NIL; d = d + 1
            A[d] = x  // @store
        H.min = NIL
        for i = 0 to D(H.n)  // @rebuild
            if A[i] ≠ NIL
                put A[i] in the root list
                if H.min == NIL or A[i].key < H.min.key
                    H.min = A[i]

    FIB-HEAP-LINK(H, y, x)  // y becomes a child of x
        take y out of the root list
        make y a child of x; x.degree = x.degree + 1
        y.mark = FALSE
  `,
  python: `
    def extract_min(H):
        z = H.min
        for x in list(children(z)):
            splice_left(z, x)  # into the root list where z is  # @children
            x.p = None
        unlink(z)  # out of the root list  # @remove
        if z.right is z:
            H.min = None  # the heap is now empty  # @empty
        else:
            H.min = z.right
            consolidate(H)
        H.n -= 1
        return z

    def consolidate(H):
        A = [None] * (max_degree(H.n) + 1)  # @array
        for w in list(once_round_from(H.min)):
            x, d = w, w.degree  # @root
            while A[d]:
                y = A[d]  # another root of degree d
                if x.key > y.key:
                    x, y = y, x
                link(H, y, x)  # @link
                A[d] = None
                d += 1
            A[d] = x  # @store
        H.min = None
        for root in A:  # @rebuild
            if root:
                add_root(H, root)
                if H.min is None or root.key < H.min.key:
                    H.min = root

    def link(H, y, x):
        unlink(y)  # out of the root list
        add_child(x, y)  # x.degree grows by one
        y.mark = False
  `,
  cpp: `
    void spliceLeft(Node* first, Node* x) {
        if (first == nullptr) {
            x->left = x->right = x;
        } else {
            x->left = first->left;
            x->right = first;
            x->left->right = x;
            first->left = x;
        }
    }

    void unlinkNode(Node* x) {
        x->left->right = x->right;
        x->right->left = x->left;
    }

    void fibLink(Node* y, Node* x) {
        unlinkNode(y);
        spliceLeft(x->child, y);
        if (x->child == nullptr) {
            x->child = y;
        }
        y->p = x;
        x->degree++;
        y->mark = false;
    }

    void consolidate(Heap& H) {
        double phi = (1 + std::sqrt(5.0)) / 2;
        int bound = static_cast<int>(std::log(H.n) / std::log(phi) + 1e-9);
        std::vector<Node*> A(bound + 1, nullptr);  // @array
        std::vector<Node*> roots;
        Node* cur = H.min;
        do {
            roots.push_back(cur);
            cur = cur->right;
        } while (cur != H.min);
        for (Node* w : roots) {
            Node* x = w;  // @root
            int d = x->degree;
            while (d < static_cast<int>(A.size()) && A[d] != nullptr) {
                Node* y = A[d];
                if (x->key > y->key) {
                    Node* tmp = x;
                    x = y;
                    y = tmp;
                }
                fibLink(y, x);  // @link
                A[d] = nullptr;
                d++;
            }
            if (d >= static_cast<int>(A.size())) {
                A.resize(d + 1, nullptr);
            }
            A[d] = x;  // @store
        }
        H.min = nullptr;
        H.head = nullptr;
        for (Node* root : A) {  // @rebuild
            if (root != nullptr) {
                spliceLeft(H.head, root);
                if (H.head == nullptr) {
                    H.head = root;
                }
                if (H.min == nullptr || root->key < H.min->key) {
                    H.min = root;
                }
            }
        }
    }

    Node* extractMin(Heap& H) {
        Node* z = H.min;
        if (z == nullptr) {
            return nullptr;
        }
        Node* x = z->child;
        for (int i = 0; i < z->degree; i++) {
            Node* next = x->right;
            spliceLeft(z, x);  // @children
            if (H.head == z) {
                H.head = x;
            }
            x->p = nullptr;
            x = next;
        }
        z->child = nullptr;
        z->degree = 0;
        unlinkNode(z);  // @remove
        if (z->right == z) {
            H.head = H.min = nullptr;  // @empty
        } else {
            if (H.head == z) {
                H.head = z->right;
            }
            H.min = z->right;
            consolidate(H);
        }
        z->left = z->right = z;
        H.n--;
        return z;
    }
  `,
  java: `
    static void spliceLeft(Node first, Node x) {
        if (first == null) {
            x.left = x.right = x;
        } else {
            x.left = first.left;
            x.right = first;
            x.left.right = x;
            first.left = x;
        }
    }

    static void unlinkNode(Node x) {
        x.left.right = x.right;
        x.right.left = x.left;
    }

    static void fibLink(Node y, Node x) {
        unlinkNode(y);
        spliceLeft(x.child, y);
        if (x.child == null) {
            x.child = y;
        }
        y.p = x;
        x.degree++;
        y.mark = false;
    }

    static void consolidate(Heap H) {
        double phi = (1 + Math.sqrt(5)) / 2;
        int bound = (int) (Math.log(H.n) / Math.log(phi) + 1e-9);
        Node[] A = new Node[bound + 1];  // @array
        List<Node> roots = new ArrayList<>();
        Node cur = H.min;
        do {
            roots.add(cur);
            cur = cur.right;
        } while (cur != H.min);
        for (Node w : roots) {
            Node x = w;  // @root
            int d = x.degree;
            while (d < A.length && A[d] != null) {
                Node y = A[d];
                if (x.key > y.key) {
                    Node tmp = x;
                    x = y;
                    y = tmp;
                }
                fibLink(y, x);  // @link
                A[d] = null;
                d++;
            }
            if (d >= A.length) {
                A = Arrays.copyOf(A, d + 1);
            }
            A[d] = x;  // @store
        }
        H.min = null;
        H.head = null;
        for (Node root : A) {  // @rebuild
            if (root != null) {
                spliceLeft(H.head, root);
                if (H.head == null) {
                    H.head = root;
                }
                if (H.min == null || root.key < H.min.key) {
                    H.min = root;
                }
            }
        }
    }

    static Node extractMin(Heap H) {
        Node z = H.min;
        if (z == null) {
            return null;
        }
        Node x = z.child;
        for (int i = 0; i < z.degree; i++) {
            Node next = x.right;
            spliceLeft(z, x);  // @children
            if (H.head == z) {
                H.head = x;
            }
            x.p = null;
            x = next;
        }
        z.child = null;
        z.degree = 0;
        unlinkNode(z);  // @remove
        if (z.right == z) {
            H.head = H.min = null;  // @empty
        } else {
            if (H.head == z) {
                H.head = z.right;
            }
            H.min = z.right;
            consolidate(H);
        }
        z.left = z.right = z;
        H.n--;
        return z;
    }
  `,
  javascript: `
    function spliceLeft(first, x) {
        if (first === null) {
            x.left = x.right = x;
        } else {
            x.left = first.left;
            x.right = first;
            x.left.right = x;
            first.left = x;
        }
    }

    function unlinkNode(x) {
        x.left.right = x.right;
        x.right.left = x.left;
    }

    function fibLink(y, x) {
        unlinkNode(y);
        spliceLeft(x.child, y);
        if (x.child === null) {
            x.child = y;
        }
        y.p = x;
        x.degree++;
        y.mark = false;
    }

    function consolidate(H) {
        const phi = (1 + Math.sqrt(5)) / 2;
        const bound = Math.floor(Math.log(H.n) / Math.log(phi) + 1e-9);
        const A = Array(bound + 1).fill(null);  // @array
        const roots = [];
        let cur = H.min;
        do {
            roots.push(cur);
            cur = cur.right;
        } while (cur !== H.min);
        for (const w of roots) {
            let x = w;  // @root
            let d = x.degree;
            while (d < A.length && A[d] !== null) {
                let y = A[d];
                if (x.key > y.key) {
                    const tmp = x;
                    x = y;
                    y = tmp;
                }
                fibLink(y, x);  // @link
                A[d] = null;
                d++;
            }
            while (d >= A.length) {
                A.push(null);
            }
            A[d] = x;  // @store
        }
        H.min = null;
        H.head = null;
        for (const root of A) {  // @rebuild
            if (root !== null) {
                spliceLeft(H.head, root);
                if (H.head === null) {
                    H.head = root;
                }
                if (H.min === null || root.key < H.min.key) {
                    H.min = root;
                }
            }
        }
    }

    function extractMin(H) {
        const z = H.min;
        if (z === null) {
            return null;
        }
        let x = z.child;
        for (let i = 0; i < z.degree; i++) {
            const next = x.right;
            spliceLeft(z, x);  // @children
            if (H.head === z) {
                H.head = x;
            }
            x.p = null;
            x = next;
        }
        z.child = null;
        z.degree = 0;
        unlinkNode(z);  // @remove
        if (z.right === z) {
            H.head = H.min = null;  // @empty
        } else {
            if (H.head === z) {
                H.head = z.right;
            }
            H.min = z.right;
            consolidate(H);
        }
        z.left = z.right = z;
        H.n--;
        return z;
    }
  `,
});

export const FIB_DECREASE_KEY = listing('decrease-key', {
  pseudocode: `
    FIB-HEAP-DECREASE-KEY(H, x, k)  // k < x.key
        x.key = k  // @decrease
        y = x.p
        if y ≠ NIL and x.key < y.key
            CUT(H, x, y)  // @cut
            CASCADING-CUT(H, y)
        if x.key < H.min.key
            H.min = x  // @new-min

    CUT(H, x, y)  // x leaves its parent y for the root list
        take x out of y's children; y.degree = y.degree - 1
        put x in the root list, just left of H.min
        x.p = NIL; x.mark = FALSE

    CASCADING-CUT(H, y)
        z = y.p
        if z ≠ NIL
            if y.mark == FALSE
                y.mark = TRUE  // y has lost a child  // @mark
            else
                CUT(H, y, z)  // y loses a second child  // @cascade
                CASCADING-CUT(H, z)
  `,
  python: `
    def decrease_key(H, x, k):
        # k < x.key
        x.key = k  # @decrease
        y = x.p
        if y and x.key < y.key:
            cut(H, x, y)  # @cut
            cascading_cut(H, y)
        if x.key < H.min.key:
            H.min = x  # @new-min

    def cut(H, x, y):
        # x leaves its parent y for the root list
        remove_child(y, x)  # y.degree drops by one
        splice_left(H.min, x)
        x.p, x.mark = None, False

    def cascading_cut(H, y):
        z = y.p
        if z:
            if not y.mark:
                y.mark = True  # y has lost a child  # @mark
            else:
                cut(H, y, z)  # y loses a second child  # @cascade
                cascading_cut(H, z)
  `,
  cpp: `
    void cut(Heap& H, Node* x, Node* y) {
        if (y->child == x) {
            y->child = x->right == x ? nullptr : x->right;
        }
        x->left->right = x->right;
        x->right->left = x->left;
        y->degree--;
        x->left = H.min->left;
        x->right = H.min;
        x->left->right = x;
        H.min->left = x;
        if (H.head == H.min) {
            H.head = x;
        }
        x->p = nullptr;
        x->mark = false;
    }

    void cascadingCut(Heap& H, Node* y) {
        Node* z = y->p;
        if (z != nullptr) {
            if (!y->mark) {
                y->mark = true;  // @mark
            } else {
                cut(H, y, z);  // @cascade
                cascadingCut(H, z);
            }
        }
    }

    void decreaseKey(Heap& H, Node* x, double k) {
        x->key = k;  // @decrease
        Node* y = x->p;
        if (y != nullptr && x->key < y->key) {
            cut(H, x, y);  // @cut
            cascadingCut(H, y);
        }
        if (x->key < H.min->key) {
            H.min = x;  // @new-min
        }
    }
  `,
  java: `
    static void cut(Heap H, Node x, Node y) {
        if (y.child == x) {
            y.child = x.right == x ? null : x.right;
        }
        x.left.right = x.right;
        x.right.left = x.left;
        y.degree--;
        x.left = H.min.left;
        x.right = H.min;
        x.left.right = x;
        H.min.left = x;
        if (H.head == H.min) {
            H.head = x;
        }
        x.p = null;
        x.mark = false;
    }

    static void cascadingCut(Heap H, Node y) {
        Node z = y.p;
        if (z != null) {
            if (!y.mark) {
                y.mark = true;  // @mark
            } else {
                cut(H, y, z);  // @cascade
                cascadingCut(H, z);
            }
        }
    }

    static void decreaseKey(Heap H, Node x, double k) {
        x.key = k;  // @decrease
        Node y = x.p;
        if (y != null && x.key < y.key) {
            cut(H, x, y);  // @cut
            cascadingCut(H, y);
        }
        if (x.key < H.min.key) {
            H.min = x;  // @new-min
        }
    }
  `,
  javascript: `
    function cut(H, x, y) {
        if (y.child === x) {
            y.child = x.right === x ? null : x.right;
        }
        x.left.right = x.right;
        x.right.left = x.left;
        y.degree--;
        x.left = H.min.left;
        x.right = H.min;
        x.left.right = x;
        H.min.left = x;
        if (H.head === H.min) {
            H.head = x;
        }
        x.p = null;
        x.mark = false;
    }

    function cascadingCut(H, y) {
        const z = y.p;
        if (z !== null) {
            if (!y.mark) {
                y.mark = true;  // @mark
            } else {
                cut(H, y, z);  // @cascade
                cascadingCut(H, z);
            }
        }
    }

    function decreaseKey(H, x, k) {
        x.key = k;  // @decrease
        const y = x.p;
        if (y !== null && x.key < y.key) {
            cut(H, x, y);  // @cut
            cascadingCut(H, y);
        }
        if (x.key < H.min.key) {
            H.min = x;  // @new-min
        }
    }
  `,
});

export const FIB_DELETE = listing('delete', {
  pseudocode: `
    FIB-HEAP-DELETE(H, x)
        FIB-HEAP-DECREASE-KEY(H, x, −∞)  // x becomes the minimum  // @decrease
        FIB-HEAP-EXTRACT-MIN(H)  // @extract
  `,
  python: `
    def delete(H, x):
        decrease_key(H, x, float('-inf'))  # x becomes the minimum  # @decrease
        extract_min(H)  # @extract
  `,
  cpp: `
    void decreaseKey(Heap&, Node*, double);
    Node* extractMin(Heap&);

    void fibDelete(Heap& H, Node* x) {
        decreaseKey(H, x, -std::numeric_limits<double>::infinity());  // @decrease
        extractMin(H);  // @extract
    }
  `,
  java: `
    static void fibDelete(Heap H, Node x) {
        decreaseKey(H, x, Double.NEGATIVE_INFINITY);  // @decrease
        extractMin(H);  // @extract
    }
  `,
  javascript: `
    function fibDelete(H, x) {
        decreaseKey(H, x, -Infinity);  // @decrease
        extractMin(H);  // @extract
    }
  `,
});

/** The steps of DECREASE-KEY and EXTRACT-MIN, at the lines of DELETE. */
export const DELETE_STANDS: Readonly<Record<string, string>> = {
  cut: 'decrease',
  mark: 'decrease',
  cascade: 'decrease',
  'new-min': 'decrease',
  children: 'extract',
  remove: 'extract',
  empty: 'extract',
  array: 'extract',
  root: 'extract',
  link: 'extract',
  store: 'extract',
  rebuild: 'extract',
};
