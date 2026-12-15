/**
 * Code listings for LRU cache operations (`get` and `put`) in pseudocode
 * (CLRS conventions) and self-contained executable Python, with aligned `@anchor`
 * markers on matching algorithmic phases and zero duplicate top-level names
 * when joined.
 */
import { listing } from '../../snippet.ts';

export const LRU_GET = listing('get', {
  pseudocode: `
    LRU-GET(C, key)
        if C.capacity < 1
            error "capacity must be at least 1"
        if key ∉ C.map  // @miss
            return NIL
        x = C.map[key]  // @hit
        if x ≠ C.head  // @promote
            if x.prev ≠ NIL
                x.prev.next = x.next
            if x.next ≠ NIL
                x.next.prev = x.prev
            else
                C.tail = x.prev
            x.prev = NIL
            x.next = C.head
            C.head.prev = x
            C.head = x
        return x.val  // @done
  `,
  python: `
    def lru_get(cache, key):
        if cache.capacity < 1:
            raise ValueError("capacity must be at least 1")
        if key not in cache.map:  # @miss
            return None
        x = cache.map[key]  # @hit
        if x is not cache.head:  # @promote
            if x.prev is not None:
                x.prev.next = x.next
            if x.next is not None:
                x.next.prev = x.prev
            else:
                cache.tail = x.prev
            x.prev = None
            x.next = cache.head
            cache.head.prev = x
            cache.head = x
        return x.val  # @done
  `,
  cpp: `
    optional<long long> lruGet(Cache& cache, long long key) {
        if (cache.capacity < 1) {
            throw invalid_argument("capacity must be at least 1");
        }
        if (!cache.map.count(key)) { // @miss
            return nullopt;
        }
        Node* x = cache.map.at(key); // @hit
        if (x != cache.head) { // @promote
            x->prev->next = x->next;
            if (x->next != nullptr) {
                x->next->prev = x->prev;
            } else {
                cache.tail = x->prev;
            }
            x->prev = nullptr;
            x->next = cache.head;
            cache.head->prev = x;
            cache.head = x;
        }
        return x->val; // @done
    }
  `,
  java: `
    static Long lruGet(Cache cache, long key) {
        if (cache.capacity < 1) {
            throw new IllegalArgumentException("capacity must be at least 1");
        }
        if (!cache.map.containsKey(key)) { // @miss
            return null;
        }
        Node x = cache.map.get(key); // @hit
        if (x != cache.head) { // @promote
            x.prev.next = x.next;
            if (x.next != null) {
                x.next.prev = x.prev;
            } else {
                cache.tail = x.prev;
            }
            x.prev = null;
            x.next = cache.head;
            cache.head.prev = x;
            cache.head = x;
        }
        return x.val; // @done
    }
  `,
  javascript: `
    function lruGet(cache, key) {
        if (cache.capacity < 1) {
            throw new RangeError("capacity must be at least 1");
        }
        if (!cache.map.has(key)) { // @miss
            return null;
        }
        const x = cache.map.get(key); // @hit
        if (x !== cache.head) { // @promote
            x.prev.next = x.next;
            if (x.next !== null) {
                x.next.prev = x.prev;
            } else {
                cache.tail = x.prev;
            }
            x.prev = null;
            x.next = cache.head;
            cache.head.prev = x;
            cache.head = x;
        }
        return x.val; // @done
    }
  `,
});

export const LRU_PUT = listing('put', {
  pseudocode: `
    LRU-PUT(C, key, val)
        if C.capacity < 1
            error "capacity must be at least 1"
        if key ∈ C.map  // @update
            x = C.map[key]
            x.val = val
            if x ≠ C.head  // @promote
                if x.prev ≠ NIL
                    x.prev.next = x.next
                if x.next ≠ NIL
                    x.next.prev = x.prev
                else
                    C.tail = x.prev
                x.prev = NIL
                x.next = C.head
                C.head.prev = x
                C.head = x
            return  // @done
        if |C.map| = C.capacity  // @evict
            old = C.tail
            delete C.map[old.key]
            if old.prev ≠ NIL
                old.prev.next = NIL
                C.tail = old.prev
            else
                C.head = NIL
                C.tail = NIL
        x = NEW-NODE(key, val)  // @insert
        x.next = C.head
        if C.head ≠ NIL
            C.head.prev = x
        else
            C.tail = x
        C.head = x
        C.map[key] = x
  `,
  python: `
    class Node:
        def __init__(self, key, val):
            self.key = key
            self.val = val
            self.prev = None
            self.next = None

    def lru_put(cache, key, val):
        if cache.capacity < 1:
            raise ValueError("capacity must be at least 1")
        if key in cache.map:  # @update
            x = cache.map[key]
            x.val = val
            if x is not cache.head:  # @promote
                if x.prev is not None:
                    x.prev.next = x.next
                if x.next is not None:
                    x.next.prev = x.prev
                else:
                    cache.tail = x.prev
                x.prev = None
                x.next = cache.head
                cache.head.prev = x
                cache.head = x
            return  # @done
        if len(cache.map) == cache.capacity:  # @evict
            old = cache.tail
            del cache.map[old.key]
            if old.prev is not None:
                old.prev.next = None
                cache.tail = old.prev
            else:
                cache.head = None
                cache.tail = None
        x = Node(key, val)  # @insert
        x.next = cache.head
        if cache.head is not None:
            cache.head.prev = x
        else:
            cache.tail = x
        cache.head = x
        cache.map[key] = x
  `,
  cpp: `
    void lruPut(Cache& cache, long long key, long long val) {
        if (cache.capacity < 1) {
            throw invalid_argument("capacity must be at least 1");
        }
        if (cache.map.count(key)) { // @update
            Node* x = cache.map.at(key);
            x->val = val;
            if (x != cache.head) { // @promote
                x->prev->next = x->next;
                if (x->next != nullptr) {
                    x->next->prev = x->prev;
                } else {
                    cache.tail = x->prev;
                }
                x->prev = nullptr;
                x->next = cache.head;
                cache.head->prev = x;
                cache.head = x;
            }
            return; // @done
        }
        if (int(cache.map.size()) == cache.capacity) { // @evict
            Node* old = cache.tail;
            cache.tail = old->prev;
            if (cache.tail != nullptr) {
                cache.tail->next = nullptr;
            } else {
                cache.head = nullptr;
            }
            cache.map.erase(old->key);
            delete old;
        }
        Node* x = new Node(key, val); // @insert
        x->next = cache.head;
        if (cache.head != nullptr) {
            cache.head->prev = x;
        } else {
            cache.tail = x;
        }
        cache.head = x;
        cache.map[key] = x;
    }
  `,
  java: `
    static void lruPut(Cache cache, long key, long val) {
        if (cache.capacity < 1) {
            throw new IllegalArgumentException("capacity must be at least 1");
        }
        if (cache.map.containsKey(key)) { // @update
            Node x = cache.map.get(key);
            x.val = val;
            if (x != cache.head) { // @promote
                x.prev.next = x.next;
                if (x.next != null) {
                    x.next.prev = x.prev;
                } else {
                    cache.tail = x.prev;
                }
                x.prev = null;
                x.next = cache.head;
                cache.head.prev = x;
                cache.head = x;
            }
            return; // @done
        }
        if (cache.map.size() == cache.capacity) { // @evict
            Node old = cache.tail;
            cache.tail = old.prev;
            if (cache.tail != null) {
                cache.tail.next = null;
            } else {
                cache.head = null;
            }
            cache.map.remove(old.key);
        }
        Node x = new Node(key, val); // @insert
        x.next = cache.head;
        if (cache.head != null) {
            cache.head.prev = x;
        } else {
            cache.tail = x;
        }
        cache.head = x;
        cache.map.put(key, x);
    }
  `,
  javascript: `
    function lruPut(cache, key, val) {
        if (cache.capacity < 1) {
            throw new RangeError("capacity must be at least 1");
        }
        if (cache.map.has(key)) { // @update
            const x = cache.map.get(key);
            x.val = val;
            if (x !== cache.head) { // @promote
                x.prev.next = x.next;
                if (x.next !== null) {
                    x.next.prev = x.prev;
                } else {
                    cache.tail = x.prev;
                }
                x.prev = null;
                x.next = cache.head;
                cache.head.prev = x;
                cache.head = x;
            }
            return; // @done
        }
        if (cache.map.size === cache.capacity) { // @evict
            const old = cache.tail;
            cache.tail = old.prev;
            if (cache.tail !== null) {
                cache.tail.next = null;
            } else {
                cache.head = null;
            }
            cache.map.delete(old.key);
        }
        const x = { key, val, prev: null, next: null }; // @insert
        x.next = cache.head;
        if (cache.head !== null) {
            cache.head.prev = x;
        } else {
            cache.tail = x;
        }
        cache.head = x;
        cache.map.set(key, x);
    }
  `,
});
