export class BinaryHeap<T> {
  private readonly items: T[] = [];

  constructor(private readonly compare: (left: T, right: T) => number) {}

  get size(): number {
    return this.items.length;
  }

  peek(): T | undefined {
    return this.items[0];
  }

  // Both insert and remove restore the heap in O(log n) time and O(1) extra space.
  push(item: T): void {
    let index = this.items.length;
    this.items.push(item);
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (this.compare(item, this.items[parent]) >= 0) break;
      this.items[index] = this.items[parent];
      index = parent;
    }
    this.items[index] = item;
  }

  pop(): T | undefined {
    if (this.items.length === 0) return undefined;
    const first = this.items[0];
    const last = this.items[this.items.length - 1];
    this.items.pop();
    if (!this.items.length) return first;

    let index = 0;
    while (index * 2 + 1 < this.items.length) {
      let child = index * 2 + 1;
      const right = child + 1;
      if (right < this.items.length && this.compare(this.items[right], this.items[child]) < 0) child = right;
      if (this.compare(last, this.items[child]) <= 0) break;
      this.items[index] = this.items[child];
      index = child;
    }
    this.items[index] = last;
    return first;
  }
}

// Keep the best k items in O(n log k) time and O(k) space for k >= 2.
export function topK<T>(items: Iterable<T>, k: number, compare: (left: T, right: T) => number): T[] {
  if (!Number.isInteger(k) || k <= 0) return [];
  const heap = new BinaryHeap(compare);
  for (const item of items) {
    if (heap.size < k) {
      heap.push(item);
    } else if (compare(item, heap.peek() as T) > 0) {
      heap.pop();
      heap.push(item);
    }
  }
  const result: T[] = [];
  while (heap.size) result.push(heap.pop() as T);
  return result.reverse();
}
