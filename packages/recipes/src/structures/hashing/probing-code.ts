/**
 * The code of HASH-INSERT and HASH-SEARCH, which every open-addressing
 * table shares but for the line that computes the slot q of probe i.
 */
import { listing } from '../../snippet.ts';

/** The probe line in each language, without its anchor. */
export interface ProbeLine {
  readonly pseudocode: string;
  readonly python: string;
  /** Lines before the loop, such as a second hash function. */
  readonly pythonSetup?: string;
  readonly cpp: string;
  readonly cppSetup?: string;
  readonly java: string;
  readonly javaSetup?: string;
  readonly javascript: string;
  readonly javascriptSetup?: string;
}

/** HASH-INSERT and HASH-SEARCH with `probe` as their probe line. */
export function probingCode(probe: ProbeLine) {
  const extra = (line: string | undefined) =>
    line === undefined ? '' : `\n            ${line}`;
  return {
    insert: listing('insert', {
      pseudocode: `
        HASH-INSERT(T, k)
            for i = 0 to m - 1
                ${probe.pseudocode}  // @probe
                if T[q] == NIL
                    T[q] = k  // @store
                    return q
            error "hash table overflow"
      `,
      python: `
        def insert(t, k):
            m = len(t)${extra(probe.pythonSetup)}
            for i in range(m):
                ${probe.python}  # @probe
                if t[q] is None:
                    t[q] = k  # @store
                    return q
            raise OverflowError('hash table overflow')
      `,
      cpp: `
        int insert(vector<optional<long long>>& t, long long k) {
            int m = int(t.size());
            int h1 = int((k % m + m) % m);${extra(probe.cppSetup)}
            for (int i = 0; i < m; i++) {
                ${probe.cpp}  // @probe
                if (!t[q].has_value()) {
                    t[q] = k;  // @store
                    return q;
                }
            }
            throw overflow_error("hash table overflow");
        }
      `,
      java: `
        static int insert(Long[] t, long k) {
            int m = t.length;
            int h1 = Math.floorMod(k, m);${extra(probe.javaSetup)}
            for (int i = 0; i < m; i++) {
                ${probe.java}  // @probe
                if (t[q] == null) {
                    t[q] = k;  // @store
                    return q;
                }
            }
            throw new IllegalStateException("hash table overflow");
        }
      `,
      javascript: `
        function insert(t, k) {
            const m = t.length;
            const h1 = ((k % m) + m) % m;${extra(probe.javascriptSetup)}
            for (let i = 0; i < m; i++) {
                ${probe.javascript}  // @probe
                if (t[q] === null) {
                    t[q] = k;  // @store
                    return q;
                }
            }
            throw new RangeError('hash table overflow');
        }
      `,
    }),
    search: listing('search', {
      pseudocode: `
        HASH-SEARCH(T, k)
            for i = 0 to m - 1
                ${probe.pseudocode}  // @probe
                if T[q] == k
                    return q  // @found
                if T[q] == NIL
                    return NIL  // @missing
            return NIL  // @exhausted
      `,
      python: `
        def search(t, k):
            m = len(t)${extra(probe.pythonSetup)}
            for i in range(m):
                ${probe.python}  # @probe
                if t[q] == k:
                    return q  # @found
                if t[q] is None:
                    return None  # @missing
            return None  # @exhausted
      `,
      cpp: `
        optional<int> search(const vector<optional<long long>>& t, long long k) {
            int m = int(t.size());
            int h1 = int((k % m + m) % m);${extra(probe.cppSetup)}
            for (int i = 0; i < m; i++) {
                ${probe.cpp}  // @probe
                if (t[q] == k) {
                    return q;  // @found
                }
                if (!t[q].has_value()) {
                    return nullopt;  // @missing
                }
            }
            return nullopt;  // @exhausted
        }
      `,
      java: `
        static Integer search(Long[] t, long k) {
            int m = t.length;
            int h1 = Math.floorMod(k, m);${extra(probe.javaSetup)}
            for (int i = 0; i < m; i++) {
                ${probe.java}  // @probe
                if (t[q] != null && t[q] == k) {
                    return q;  // @found
                }
                if (t[q] == null) {
                    return null;  // @missing
                }
            }
            return null;  // @exhausted
        }
      `,
      javascript: `
        function search(t, k) {
            const m = t.length;
            const h1 = ((k % m) + m) % m;${extra(probe.javascriptSetup)}
            for (let i = 0; i < m; i++) {
                ${probe.javascript}  // @probe
                if (t[q] === k) {
                    return q;  // @found
                }
                if (t[q] === null) {
                    return null;  // @missing
                }
            }
            return null;  // @exhausted
        }
      `,
    }),
  };
}
