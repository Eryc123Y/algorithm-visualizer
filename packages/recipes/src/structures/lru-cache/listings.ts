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
});
