/**
 * Code listings for bottom-up splay tree operations in CLRS-style pseudocode
 * and Python, written for this project with matching anchors across both
 * languages.
 */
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
});
