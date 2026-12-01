// Expected O(a + b) time and O(a + b) result space.
export function union<T>(left: ReadonlySet<T>, right: ReadonlySet<T>): Set<T> {
  return new Set([...left, ...right]);
}

// Expected O(min(a, b)) time and at most that much result space.
export function intersection<T>(left: ReadonlySet<T>, right: ReadonlySet<T>): Set<T> {
  const [smaller, larger] = left.size <= right.size ? [left, right] : [right, left];
  const result = new Set<T>();
  for (const value of smaller) {
    if (larger.has(value)) result.add(value);
  }
  return result;
}

// Expected O(a) time and O(a) result space.
export function difference<T>(left: ReadonlySet<T>, right: ReadonlySet<T>): Set<T> {
  const result = new Set<T>();
  for (const value of left) {
    if (!right.has(value)) result.add(value);
  }
  return result;
}
