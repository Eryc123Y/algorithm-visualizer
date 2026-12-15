/**
 * Pseudocode (CLRS conventions, indices from 0, our own words) and
 * executable stdlib-only Python listings for skip list search, insert
 * and delete (ADR 0047). Joined in a sequence, each Python name is
 * defined once.
 */
import { listing } from '../../snippet.ts';

export const SL_SEARCH = listing('search', {
  pseudocode: `
    SKIP-LIST-SEARCH(L, k)
        x = L.head
        for i = L.level downto 0
            while x.forward[i] != NIL and x.forward[i].key < k
                x = x.forward[i]  // @forward
            if i > 0
                drop to level i - 1  // @down
        x = x.forward[0]
        if x != NIL and x.key == k
            return TRUE  // @found
        return FALSE  // @missing
  `,
  python: `
    def skip_list_search(L, k):
        x = L.head
        for i in range(L.level, -1, -1):
            while x.forward[i] is not None and x.forward[i].key < k:
                x = x.forward[i]  # @forward
            if i > 0:
                pass  # @down
        x = x.forward[0]
        if x is not None and x.key == k:
            return True  # @found
        return False  # @missing
  `,
  cpp: `
    bool skipListSearch(SkipList& L, long long k) {
        Node* x = L.head;
        int i = L.level;
        while (true) {
            while (x->forward[i] != nullptr && x->forward[i]->key < k) {
                x = x->forward[i]; // @forward
            }
            if (i == 0) {
                break;
            }
            i--; // @down
        }
        x = x->forward[0];
        if (x != nullptr && x->key == k) {
            return true; // @found
        }
        return false; // @missing
    }
  `,
  java: `
    static boolean skipListSearch(SkipList L, long k) {
        Node x = L.head;
        int i = L.level;
        while (true) {
            while (x.forward[i] != null && x.forward[i].key < k) {
                x = x.forward[i]; // @forward
            }
            if (i == 0) {
                break;
            }
            i--; // @down
        }
        x = x.forward[0];
        if (x != null && x.key == k) {
            return true; // @found
        }
        return false; // @missing
    }
  `,
  javascript: `
    function skipListSearch(L, k) {
        let x = L.head;
        let i = L.level;
        while (true) {
            while (x.forward[i] !== null && x.forward[i].key < k) {
                x = x.forward[i]; // @forward
            }
            if (i === 0) {
                break;
            }
            i--; // @down
        }
        x = x.forward[0];
        if (x !== null && x.key === k) {
            return true; // @found
        }
        return false; // @missing
    }
  `,
});

export const SL_INSERT = listing('insert', {
  pseudocode: `
    SKIP-LIST-INSERT(L, k, lvl)
        let update[0 .. L.maxLevel - 1] be a new array filled with L.head
        x = L.head
        for i = L.level downto 0
            while x.forward[i] != NIL and x.forward[i].key < k
                x = x.forward[i]  // @forward
            update[i] = x
            if i > 0
                drop to level i - 1  // @down
        if x.forward[0] != NIL and x.forward[0].key == k
            return  // already in the list  // @present
        node = a new node with key k and height lvl
        for i = 0 to lvl - 1
            node.forward[i] = update[i].forward[i]
            update[i].forward[i] = node  // @link
        if lvl - 1 > L.level
            L.level = lvl - 1

    RANDOM-LEVEL(L)
        lvl = 1
        while lvl < L.maxLevel and coin flip is heads
            lvl = lvl + 1
        return lvl
  `,
  python: `
    import random


    def random_level(L):
        lvl = 1
        while lvl < L.max_level and random.random() < 0.5:
            lvl += 1
        return lvl


    def skip_list_insert(L, k, lvl=None):
        if lvl is None:
            lvl = random_level(L)
        update = [L.head] * L.max_level
        x = L.head
        for i in range(L.level, -1, -1):
            while x.forward[i] is not None and x.forward[i].key < k:
                x = x.forward[i]  # @forward
            update[i] = x
            if i > 0:
                pass  # @down
        nxt = x.forward[0]
        if nxt is not None and nxt.key == k:
            return  # @present
        node = type(L.head)(k, lvl)
        for i in range(lvl):
            node.forward[i] = update[i].forward[i]
            update[i].forward[i] = node  # @link
        if lvl - 1 > L.level:
            L.level = lvl - 1
  `,
  cpp: `
    int randomLevel(SkipList& L) {
        static mt19937 rng(random_device{}());
        int lvl = 1;
        while (lvl < L.maxLevel && bernoulli_distribution(0.5)(rng)) {
            lvl++;
        }
        return lvl;
    }

    void skipListInsert(SkipList& L, long long k, int lvl = 0) {
        if (lvl == 0) {
            lvl = randomLevel(L);
        }
        vector<Node*> update(L.maxLevel, L.head);
        Node* x = L.head;
        int i = L.level;
        while (true) {
            while (x->forward[i] != nullptr && x->forward[i]->key < k) {
                x = x->forward[i]; // @forward
            }
            update[i] = x;
            if (i == 0) {
                break;
            }
            i--; // @down
        }
        Node* nxt = x->forward[0];
        if (nxt != nullptr && nxt->key == k) {
            return; // @present
        }
        Node* node = new Node(k, lvl);
        for (i = 0; i < lvl; i++) {
            node->forward[i] = update[i]->forward[i];
            update[i]->forward[i] = node; // @link
        }
        if (lvl - 1 > L.level) {
            L.level = lvl - 1;
        }
    }
  `,
  java: `
    static int randomLevel(SkipList L) {
        int lvl = 1;
        while (lvl < L.maxLevel && Math.random() < 0.5) {
            lvl++;
        }
        return lvl;
    }

    static void skipListInsert(SkipList L, long k) {
        skipListInsert(L, k, randomLevel(L));
    }

    static void skipListInsert(SkipList L, long k, int lvl) {
        Node[] update = new Node[L.maxLevel];
        Arrays.fill(update, L.head);
        Node x = L.head;
        int i = L.level;
        while (true) {
            while (x.forward[i] != null && x.forward[i].key < k) {
                x = x.forward[i]; // @forward
            }
            update[i] = x;
            if (i == 0) {
                break;
            }
            i--; // @down
        }
        Node nxt = x.forward[0];
        if (nxt != null && nxt.key == k) {
            return; // @present
        }
        Node node = new Node(k, lvl);
        for (i = 0; i < lvl; i++) {
            node.forward[i] = update[i].forward[i];
            update[i].forward[i] = node; // @link
        }
        if (lvl - 1 > L.level) {
            L.level = lvl - 1;
        }
    }
  `,
  javascript: `
    function randomLevel(L) {
        let lvl = 1;
        while (lvl < L.maxLevel && Math.random() < 0.5) {
            lvl++;
        }
        return lvl;
    }

    function skipListInsert(L, k, lvl = randomLevel(L)) {
        const update = new Array(L.maxLevel).fill(L.head);
        let x = L.head;
        let i = L.level;
        while (true) {
            while (x.forward[i] !== null && x.forward[i].key < k) {
                x = x.forward[i]; // @forward
            }
            update[i] = x;
            if (i === 0) {
                break;
            }
            i--; // @down
        }
        const nxt = x.forward[0];
        if (nxt !== null && nxt.key === k) {
            return; // @present
        }
        const node = { key: k, forward: new Array(lvl).fill(null) };
        for (i = 0; i < lvl; i++) {
            node.forward[i] = update[i].forward[i];
            update[i].forward[i] = node; // @link
        }
        if (lvl - 1 > L.level) {
            L.level = lvl - 1;
        }
    }
  `,
});

export const SL_DELETE = listing('delete', {
  pseudocode: `
    SKIP-LIST-DELETE(L, k)
        let update[0 .. L.maxLevel - 1] be a new array filled with L.head
        x = L.head
        for i = L.level downto 0
            while x.forward[i] != NIL and x.forward[i].key < k
                x = x.forward[i]  // @forward
            update[i] = x
            if i > 0
                drop to level i - 1  // @down
        target = x.forward[0]
        if target == NIL or target.key != k
            return  // @missing
        for i = 0 to target.height - 1
            update[i].forward[i] = target.forward[i]  // @unlink
        while L.level > 0 and L.head.forward[L.level] == NIL
            L.level = L.level - 1
  `,
  python: `
    def skip_list_delete(L, k):
        update = [L.head] * L.max_level
        x = L.head
        for i in range(L.level, -1, -1):
            while x.forward[i] is not None and x.forward[i].key < k:
                x = x.forward[i]  # @forward
            update[i] = x
            if i > 0:
                pass  # @down
        target = x.forward[0]
        if target is None or target.key != k:
            return  # @missing
        for i in range(len(target.forward)):
            update[i].forward[i] = target.forward[i]  # @unlink
        while L.level > 0 and L.head.forward[L.level] is None:
            L.level -= 1
  `,
  cpp: `
    void skipListDelete(SkipList& L, long long k) {
        vector<Node*> update(L.maxLevel, L.head);
        Node* x = L.head;
        int i = L.level;
        while (true) {
            while (x->forward[i] != nullptr && x->forward[i]->key < k) {
                x = x->forward[i]; // @forward
            }
            update[i] = x;
            if (i == 0) {
                break;
            }
            i--; // @down
        }
        Node* target = x->forward[0];
        if (target == nullptr || target->key != k) {
            return; // @missing
        }
        for (i = 0; i < int(target->forward.size()); i++) {
            update[i]->forward[i] = target->forward[i]; // @unlink
        }
        delete target;
        while (L.level > 0 && L.head->forward[L.level] == nullptr) {
            L.level--;
        }
    }
  `,
  java: `
    static void skipListDelete(SkipList L, long k) {
        Node[] update = new Node[L.maxLevel];
        Arrays.fill(update, L.head);
        Node x = L.head;
        int i = L.level;
        while (true) {
            while (x.forward[i] != null && x.forward[i].key < k) {
                x = x.forward[i]; // @forward
            }
            update[i] = x;
            if (i == 0) {
                break;
            }
            i--; // @down
        }
        Node target = x.forward[0];
        if (target == null || target.key != k) {
            return; // @missing
        }
        for (i = 0; i < target.forward.length; i++) {
            update[i].forward[i] = target.forward[i]; // @unlink
        }
        while (L.level > 0 && L.head.forward[L.level] == null) {
            L.level--;
        }
    }
  `,
  javascript: `
    function skipListDelete(L, k) {
        const update = new Array(L.maxLevel).fill(L.head);
        let x = L.head;
        let i = L.level;
        while (true) {
            while (x.forward[i] !== null && x.forward[i].key < k) {
                x = x.forward[i]; // @forward
            }
            update[i] = x;
            if (i === 0) {
                break;
            }
            i--; // @down
        }
        const target = x.forward[0];
        if (target === null || target.key !== k) {
            return; // @missing
        }
        for (i = 0; i < target.forward.length; i++) {
            update[i].forward[i] = target.forward[i]; // @unlink
        }
        while (L.level > 0 && L.head.forward[L.level] === null) {
            L.level--;
        }
    }
  `,
});
