/** Five aligned listings for segment tree operations. */
import { listing } from '../../snippet.ts';

export const SEG_QUERY = listing('query', {
  pseudocode: `
    SEG-QUERY(tree, v, lo, hi, l, r)
        if r < lo or hi < l  // @disjoint
            return 0
        if l ≤ lo and hi ≤ r  // @covered
            return tree[v]
        mid = ⌊(lo + hi) / 2⌋
        left = SEG-QUERY(tree, 2v, lo, mid, l, r)  // @descend
        right = SEG-QUERY(tree, 2v + 1, mid + 1, hi, l, r)
        return left + right  // @combine
  `,
  python: `
    def query(tree, v, lo, hi, l, r):
        if r < lo or hi < l:  # @disjoint
            return 0
        if l <= lo and hi <= r:  # @covered
            return tree[v]
        mid = (lo + hi) // 2
        left = query(tree, 2 * v, lo, mid, l, r)  # @descend
        right = query(tree, 2 * v + 1, mid + 1, hi, l, r)
        return left + right  # @combine
  `,
  cpp: `
    long long query(vector<long long>& tree, int v, int lo, int hi, int l, int r) {
        if (r < lo || hi < l) {  // @disjoint
            return 0;
        }
        if (l <= lo && hi <= r) {  // @covered
            return tree[v];
        }
        int mid = (lo + hi) / 2;
        long long left = query(tree, 2 * v, lo, mid, l, r);  // @descend
        long long right = query(tree, 2 * v + 1, mid + 1, hi, l, r);
        return left + right;  // @combine
    }
  `,
  java: `
    static long query(long[] tree, int v, int lo, int hi, int l, int r) {
        if (r < lo || hi < l) {  // @disjoint
            return 0;
        }
        if (l <= lo && hi <= r) {  // @covered
            return tree[v];
        }
        int mid = (lo + hi) / 2;
        long left = query(tree, 2 * v, lo, mid, l, r);  // @descend
        long right = query(tree, 2 * v + 1, mid + 1, hi, l, r);
        return left + right;  // @combine
    }
  `,
  javascript: `
    function query(tree, v, lo, hi, l, r) {
        if (r < lo || hi < l) {  // @disjoint
            return 0;
        }
        if (l <= lo && hi <= r) {  // @covered
            return tree[v];
        }
        const mid = Math.floor((lo + hi) / 2);
        const left = query(tree, 2 * v, lo, mid, l, r);  // @descend
        const right = query(tree, 2 * v + 1, mid + 1, hi, l, r);
        return left + right;  // @combine
    }
  `,
});

export const SEG_UPDATE = listing('update', {
  pseudocode: `
    SEG-UPDATE(tree, A, v, lo, hi, idx, val)
        if lo = hi  // @leaf
            A[idx] = val
            tree[v] = val
            return
        mid = ⌊(lo + hi) / 2⌋
        if idx ≤ mid  // @descend
            SEG-UPDATE(tree, A, 2v, lo, mid, idx, val)
        else
            SEG-UPDATE(tree, A, 2v + 1, mid + 1, hi, idx, val)
        tree[v] = tree[2v] + tree[2v + 1]  // @pull
  `,
  python: `
    def update(tree, A, v, lo, hi, idx, val):
        if lo == hi:  # @leaf
            A[idx] = val
            tree[v] = val
            return
        mid = (lo + hi) // 2
        if idx <= mid:  # @descend
            update(tree, A, 2 * v, lo, mid, idx, val)
        else:
            update(tree, A, 2 * v + 1, mid + 1, hi, idx, val)
        tree[v] = tree[2 * v] + tree[2 * v + 1]  # @pull
  `,
  cpp: `
    void update(vector<long long>& tree, vector<long long>& A, int v, int lo, int hi, int idx, long long val) {
        if (lo == hi) {  // @leaf
            A[idx] = val;
            tree[v] = val;
            return;
        }
        int mid = (lo + hi) / 2;
        if (idx <= mid) {  // @descend
            update(tree, A, 2 * v, lo, mid, idx, val);
        } else {
            update(tree, A, 2 * v + 1, mid + 1, hi, idx, val);
        }
        tree[v] = tree[2 * v] + tree[2 * v + 1];  // @pull
    }
  `,
  java: `
    static void update(long[] tree, long[] A, int v, int lo, int hi, int idx, long val) {
        if (lo == hi) {  // @leaf
            A[idx] = val;
            tree[v] = val;
            return;
        }
        int mid = (lo + hi) / 2;
        if (idx <= mid) {  // @descend
            update(tree, A, 2 * v, lo, mid, idx, val);
        } else {
            update(tree, A, 2 * v + 1, mid + 1, hi, idx, val);
        }
        tree[v] = tree[2 * v] + tree[2 * v + 1];  // @pull
    }
  `,
  javascript: `
    function update(tree, A, v, lo, hi, idx, val) {
        if (lo === hi) {  // @leaf
            A[idx] = val;
            tree[v] = val;
            return;
        }
        const mid = Math.floor((lo + hi) / 2);
        if (idx <= mid) {  // @descend
            update(tree, A, 2 * v, lo, mid, idx, val);
        } else {
            update(tree, A, 2 * v + 1, mid + 1, hi, idx, val);
        }
        tree[v] = tree[2 * v] + tree[2 * v + 1];  // @pull
    }
  `,
});
