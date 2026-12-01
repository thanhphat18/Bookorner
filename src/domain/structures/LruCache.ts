interface Entry<K, V> {
  readonly key: K;
  value: V;
  older?: Entry<K, V>;
  newer?: Entry<K, V>;
}

/**
 * A map provides expected O(1) lookup. A doubly linked list provides O(1)
 * promotion and eviction. Space is O(capacity).
 */
export class LruCache<K, V> {
  private readonly entries = new Map<K, Entry<K, V>>();
  private oldest?: Entry<K, V>;
  private newest?: Entry<K, V>;

  constructor(private readonly capacity: number) {
    if (!Number.isSafeInteger(capacity) || capacity < 0) {
      throw new RangeError("Capacity must be a non-negative safe integer.");
    }
  }

  get size(): number {
    return this.entries.size;
  }

  get(key: K): V | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    this.unlink(entry);
    this.append(entry);
    return entry.value;
  }

  set(key: K, value: V): void {
    if (this.capacity === 0) return;
    const existing = this.entries.get(key);
    if (existing) {
      existing.value = value;
      this.unlink(existing);
      this.append(existing);
      return;
    }

    if (this.oldest && this.entries.size === this.capacity) {
      this.entries.delete(this.oldest.key);
      this.unlink(this.oldest);
    }
    const entry = { key, value };
    this.entries.set(key, entry);
    this.append(entry);
  }

  private unlink(entry: Entry<K, V>): void {
    if (entry.older) entry.older.newer = entry.newer;
    else this.oldest = entry.newer;
    if (entry.newer) entry.newer.older = entry.older;
    else this.newest = entry.older;
  }

  private append(entry: Entry<K, V>): void {
    entry.older = this.newest;
    entry.newer = undefined;
    if (this.newest) this.newest.newer = entry;
    else this.oldest = entry;
    this.newest = entry;
  }
}
