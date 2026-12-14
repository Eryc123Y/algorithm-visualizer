/**
 * Code listings for Fenwick tree (Binary Indexed Tree) operations in
 * pseudocode and Python, using 1-based `BIT` indexing (`BIT[1..n]`, with
 * `BIT[0]` as an unused sentinel) and aligned `@anchor` comments.
 */
import { listing } from '../../snippet.ts';

export const FENWICK_PREFIX_SUM = listing('prefix-sum', {
  pseudocode: `
    FENWICK-PREFIX-SUM(BIT, i)
        total = 0
        while i > 0  // @step
            total = total + BIT[i]
            i = i - (i & -i)
        return total  // @done
  `,
  python: `
    def prefix_sum(BIT, i):
        total = 0
        while i > 0:  # @step
            total += BIT[i]
            i -= i & -i
        return total  # @done
  `,
});

export const FENWICK_UPDATE = listing('update', {
  pseudocode: `
    FENWICK-UPDATE(BIT, A, n, i, delta)
        if i < 1
            error "index must be ≥ 1"
        A[i - 1] = A[i - 1] + delta  // @start
        while i ≤ n  // @step
            BIT[i] = BIT[i] + delta
            i = i + (i & -i)
        return BIT  // @done
  `,
  python: `
    def update(BIT, A, n, i, delta):
        if i < 1:
            raise ValueError("index must be >= 1")
        A[i - 1] += delta  # @start
        while i <= n:  # @step
            BIT[i] += delta
            i += i & -i
        return BIT  # @done
  `,
});

export const FENWICK_RANGE_SUM = listing('range-sum', {
  pseudocode: `
    FENWICK-RANGE-SUM(BIT, l, r)
        right = FENWICK-PREFIX-SUM(BIT, r)  // @prefix-r
        left = FENWICK-PREFIX-SUM(BIT, l - 1)  // @prefix-l
        return right - left  // @subtract
  `,
  python: `
    def range_sum(BIT, l, r):
        def _prefix(i):
            total = 0
            while i > 0:
                total += BIT[i]
                i -= i & -i
            return total
        right = _prefix(r)  # @prefix-r
        left = _prefix(l - 1)  # @prefix-l
        return right - left  # @subtract
  `,
});
