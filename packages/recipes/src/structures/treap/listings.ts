/**
 * Code listings for treap operations in CLRS-style pseudocode and Python,
 * written for this project with matching anchors across both languages.
 */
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
});
