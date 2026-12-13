/**
 * Code listings for pairing heap operations in CLRS-style pseudocode and
 * Python, written for this project with matching anchors across both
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
});
