/**
 * Code listings for binomial heap operations in CLRS-style pseudocode and
 * Python, written for this project with matching anchors across both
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
