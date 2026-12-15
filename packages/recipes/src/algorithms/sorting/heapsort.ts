/**
 * Heapsort, as in CLRS: BUILD-MAX-HEAP sifts every parent down, from the
 * last one to the root, with MAX-HEAPIFY; then the maximum moves to the end
 * of the heap, the heap shrinks by one, and the root is sifted down again.
 * The array is drawn as the tree it stands for.
 */
import { defineAlgorithm } from '../../algorithm.ts';
import { SAMPLE, SortInput } from './input.ts';

export const heapsort = defineAlgorithm({
  id: 'heapsort',
  title: { en: 'Heapsort', zh: '堆排序' },
  topic: 'sorting',
  summary: {
    en: 'Builds a max-heap in the array, then repeatedly moves the maximum to the end and sifts the new root down.',
    zh: '先在数组中建一个最大堆，再反复把最大值移到末尾，并让新的根下沉。',
  },
  input: SortInput,
  main: 'values',
  examples: [SAMPLE],
  code: {
    pseudocode: `
      HEAPSORT(a, n)
          BUILD-MAX-HEAP(a, n)  // @build
          for last = n - 1 downto 1  // @sorted
              exchange a[0] with a[last]  // @extract
              MAX-HEAPIFY(a, 0, last)

      BUILD-MAX-HEAP(a, n)
          for i = ⌊n / 2⌋ - 1 downto 0
              MAX-HEAPIFY(a, i, n)  // @heapify

      MAX-HEAPIFY(a, i, size)
          l = 2i + 1
          r = 2i + 2
          if l < size and a[l] > a[i]  // @left
              largest = l
          else largest = i
          if r < size and a[r] > a[largest]  // @right
              largest = r
          if largest ≠ i  // @stop
              exchange a[i] with a[largest]  // @swap
              MAX-HEAPIFY(a, largest, size)
    `,
    python: `
      def heapsort(a):
          n = len(a)
          build_max_heap(a, n)  # @build
          for last in range(n - 1, 0, -1):  # @sorted
              a[0], a[last] = a[last], a[0]  # @extract
              max_heapify(a, 0, last)

      def build_max_heap(a, n):
          for i in range(n // 2 - 1, -1, -1):
              max_heapify(a, i, n)  # @heapify

      def max_heapify(a, i, size):
          l, r = 2 * i + 1, 2 * i + 2
          largest = l if l < size and a[l] > a[i] else i  # @left
          if r < size and a[r] > a[largest]:  # @right
              largest = r
          if largest != i:  # @stop
              a[i], a[largest] = a[largest], a[i]  # @swap
              max_heapify(a, largest, size)
    `,
    cpp: `
      void maxHeapify(vector<double>& a, int i, int size) {
          int l = 2 * i + 1, r = 2 * i + 2;
          int largest = l < size && a[l] > a[i] ? l : i;  // @left
          if (r < size && a[r] > a[largest]) {  // @right
              largest = r;
          }
          if (largest != i) {  // @stop
              swap(a[i], a[largest]);  // @swap
              maxHeapify(a, largest, size);
          }
      }

      void buildMaxHeap(vector<double>& a, int n) {
          for (int i = n / 2 - 1; i >= 0; i--) {
              maxHeapify(a, i, n);  // @heapify
          }
      }

      void heapsort(vector<double>& a) {
          int n = static_cast<int>(a.size());
          buildMaxHeap(a, n);  // @build
          for (int last = n - 1; last > 0; last--) {  // @sorted
              swap(a[0], a[last]);  // @extract
              maxHeapify(a, 0, last);
          }
      }
    `,
    java: `
      static void maxHeapify(double[] a, int i, int size) {
          int l = 2 * i + 1, r = 2 * i + 2;
          int largest = l < size && a[l] > a[i] ? l : i;  // @left
          if (r < size && a[r] > a[largest]) {  // @right
              largest = r;
          }
          if (largest != i) {  // @stop
              double temp = a[i];  // @swap
              a[i] = a[largest];
              a[largest] = temp;
              maxHeapify(a, largest, size);
          }
      }

      static void buildMaxHeap(double[] a, int n) {
          for (int i = n / 2 - 1; i >= 0; i--) {
              maxHeapify(a, i, n);  // @heapify
          }
      }

      static void heapsort(double[] a) {
          int n = a.length;
          buildMaxHeap(a, n);  // @build
          for (int last = n - 1; last > 0; last--) {  // @sorted
              double temp = a[0];  // @extract
              a[0] = a[last];
              a[last] = temp;
              maxHeapify(a, 0, last);
          }
      }
    `,
    javascript: `
      function maxHeapify(a, i, size) {
          const l = 2 * i + 1, r = 2 * i + 2;
          let largest = l < size && a[l] > a[i] ? l : i;  // @left
          if (r < size && a[r] > a[largest]) {  // @right
              largest = r;
          }
          if (largest !== i) {  // @stop
              [a[i], a[largest]] = [a[largest], a[i]];  // @swap
              maxHeapify(a, largest, size);
          }
      }

      function buildMaxHeap(a, n) {
          for (let i = Math.floor(n / 2) - 1; i >= 0; i--) {
              maxHeapify(a, i, n);  // @heapify
          }
      }

      function heapsort(a) {
          const n = a.length;
          buildMaxHeap(a, n);  // @build
          for (let last = n - 1; last > 0; last--) {  // @sorted
              [a[0], a[last]] = [a[last], a[0]];  // @extract
              maxHeapify(a, 0, last);
          }
      }
    `,
  },
  run({ values }, trace) {
    const a = [...values];
    const n = a.length;
    // The heap as a tree with the array under it, where the sorted part
    // grows at the end (ADR 0029).
    const heap = trace.add('a', {
      kind: 'array',
      view: 'heap',
      initial: [...values],
    });

    // Sifts a[i] down within a[0..size-1].
    const maxHeapify = (i: number, size: number): void => {
      const l = 2 * i + 1;
      const r = 2 * i + 2;
      if (l >= size) {
        // Both tests fail on a leaf, so largest stays i.
        trace.step('stop', {
          en: `${a[i]} has no children in the heap: stop.`,
          zh: `${a[i]} 在堆中没有孩子：停止。`,
        });
        heap.pointer({ name: 'i', index: null });
        return;
      }
      trace.step(
        'left',
        {
          en: `Compare ${a[i]} with its left child ${a[l]}.`,
          zh: `比较 ${a[i]} 和它的左孩子 ${a[l]}。`,
        },
        {
          vars: { i, l, size },
        },
      );
      heap.pointer({ name: 'i', index: i }).compare({ i, j: l });
      let largest = a[l]! > a[i]! ? l : i;
      if (r < size) {
        trace.step(
          'right',
          {
            en: `Compare the larger so far, ${a[largest]}, with the right child ${a[r]}.`,
            zh: `比较目前较大的 ${a[largest]} 和右孩子 ${a[r]}。`,
          },
          { vars: { i, largest, r } },
        );
        heap.compare({ i: largest, j: r });
        if (a[r]! > a[largest]!) largest = r;
      }
      if (largest === i) {
        trace.step('stop', {
          en: `${a[i]} is at least as large as its children: this subtree is a max-heap.`,
          zh: `${a[i]} 不小于它的孩子：这棵子树是最大堆。`,
        });
        heap.pointer({ name: 'i', index: null });
        return;
      }
      trace.step(
        'swap',
        {
          en: `Swap ${a[i]} with its larger child ${a[largest]}.`,
          zh: `把 ${a[i]} 和它较大的孩子 ${a[largest]} 交换。`,
        },
        {
          vars: { i, largest },
        },
      );
      // The pointer follows the value being sifted down.
      heap.swap({ i, j: largest }).pointer({ name: 'i', index: largest });
      [a[i], a[largest]] = [a[largest]!, a[i]!];
      maxHeapify(largest, size);
    };

    trace.step('build', {
      en: 'Build a max-heap: sift down every parent, from the last one up to the root.',
      zh: '建最大堆：从最后一个父节点往上直到根，让每个父节点下沉。',
    });
    for (let i = Math.floor(n / 2) - 1; i >= 0; i--) {
      trace.step(
        'heapify',
        {
          en: `Sift ${a[i]} down from position ${i}.`,
          zh: `让 ${a[i]} 从位置 ${i} 下沉。`,
        },
        {
          vars: { i },
        },
      );
      heap.pointer({ name: 'i', index: i }).highlight({ indices: [i] });
      maxHeapify(i, n);
    }
    for (let last = n - 1; last >= 1; last--) {
      trace.step(
        'extract',
        {
          en: `Move the maximum ${a[0]} to the end of the heap, position ${last}.`,
          zh: `把最大值 ${a[0]} 移到堆的末尾，位置 ${last}。`,
        },
        { vars: { last } },
      );
      heap
        .pointer({ name: 'i', index: null })
        .swap({ i: 0, j: last })
        .settle({ index: last });
      [a[0], a[last]] = [a[last]!, a[0]!];
      maxHeapify(0, last);
    }
    trace.step('sorted', { en: 'The array is sorted.', zh: '数组已排好序。' });
    heap.pointer({ name: 'i', index: null }).settle({ index: 0 });
  },
});
