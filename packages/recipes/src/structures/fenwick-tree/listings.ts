/** Five aligned listings for fenwick tree operations. */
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
  cpp: `
    long long prefixSum(vector<long long>& BIT, int i) {
        long long total = 0;
        while (i > 0) {  // @step
            total += BIT[i];
            i -= i & -i;
        }
        return total;  // @done
    }
  `,
  java: `
    static long prefixSum(long[] BIT, int i) {
        long total = 0;
        while (i > 0) {  // @step
            total += BIT[i];
            i -= i & -i;
        }
        return total;  // @done
    }
  `,
  javascript: `
    function prefixSum(BIT, i) {
        let total = 0;
        while (i > 0) {  // @step
            total += BIT[i];
            i -= i & -i;
        }
        return total;  // @done
    }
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
  cpp: `
    vector<long long>& update(vector<long long>& BIT, vector<long long>& A, int n, int i, long long delta) {
        if (i < 1) {
            throw invalid_argument("index must be >= 1");
        }
        A[i - 1] += delta;  // @start
        while (i <= n) {  // @step
            BIT[i] += delta;
            i += i & -i;
        }
        return BIT;  // @done
    }
  `,
  java: `
    static long[] update(long[] BIT, long[] A, int n, int i, long delta) {
        if (i < 1) {
            throw new IllegalArgumentException("index must be >= 1");
        }
        A[i - 1] += delta;  // @start
        while (i <= n) {  // @step
            BIT[i] += delta;
            i += i & -i;
        }
        return BIT;  // @done
    }
  `,
  javascript: `
    function update(BIT, A, n, i, delta) {
        if (i < 1) {
            throw new RangeError("index must be >= 1");
        }
        A[i - 1] += delta;  // @start
        while (i <= n) {  // @step
            BIT[i] += delta;
            i += i & -i;
        }
        return BIT;  // @done
    }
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
  cpp: `
    long long rangePrefix(vector<long long>& BIT, int i) {
        long long total = 0;
        while (i > 0) {
            total += BIT[i];
            i -= i & -i;
        }
        return total;
    }

    long long rangeSum(vector<long long>& BIT, int l, int r) {
        long long right = rangePrefix(BIT, r);  // @prefix-r
        long long left = rangePrefix(BIT, l - 1);  // @prefix-l
        return right - left;  // @subtract
    }
  `,
  java: `
    static long rangePrefix(long[] BIT, int i) {
        long total = 0;
        while (i > 0) {
            total += BIT[i];
            i -= i & -i;
        }
        return total;
    }

    static long rangeSum(long[] BIT, int l, int r) {
        long right = rangePrefix(BIT, r);  // @prefix-r
        long left = rangePrefix(BIT, l - 1);  // @prefix-l
        return right - left;  // @subtract
    }
  `,
  javascript: `
    function rangePrefix(BIT, i) {
        let total = 0;
        while (i > 0) {
            total += BIT[i];
            i -= i & -i;
        }
        return total;
    }

    function rangeSum(BIT, l, r) {
        const right = rangePrefix(BIT, r);  // @prefix-r
        const left = rangePrefix(BIT, l - 1);  // @prefix-l
        return right - left;  // @subtract
    }
  `,
});
