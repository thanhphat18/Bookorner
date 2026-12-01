type Compare<T> = (left: T, right: T) => number;

// Stable. O(n log n) time and O(n) auxiliary space.
export function mergeSort<T>(values: readonly T[], compare: Compare<T>): T[] {
  if (values.length < 2) return [...values];
  const middle = Math.floor(values.length / 2);
  const left = mergeSort(values.slice(0, middle), compare);
  const right = mergeSort(values.slice(middle), compare);
  const merged: T[] = [];
  let leftIndex = 0;
  let rightIndex = 0;

  while (leftIndex < left.length && rightIndex < right.length) {
    if (compare(left[leftIndex], right[rightIndex]) <= 0) {
      merged.push(left[leftIndex++]);
    } else {
      merged.push(right[rightIndex++]);
    }
  }
  return merged.concat(left.slice(leftIndex), right.slice(rightIndex));
}

// O(n log n) average and O(n²) worst-case time. O(n) for the copy and O(log n) stack.
export function quickSort<T>(values: readonly T[], compare: Compare<T>): T[] {
  const sorted = [...values];

  function sort(first: number, last: number): void {
    while (first < last) {
      const pivot = sorted[first + Math.floor((last - first) / 2)];
      let lower = first;
      let current = first;
      let upper = last;

      while (current <= upper) {
        const order = compare(sorted[current], pivot);
        if (order < 0) {
          [sorted[lower], sorted[current]] = [sorted[current], sorted[lower]];
          lower++;
          current++;
        } else if (order > 0) {
          [sorted[current], sorted[upper]] = [sorted[upper], sorted[current]];
          upper--;
        } else {
          current++;
        }
      }

      // Recurse on the smaller partition to bound stack depth.
      if (lower - first < last - upper) {
        sort(first, lower - 1);
        first = upper + 1;
      } else {
        sort(upper + 1, last);
        last = lower - 1;
      }
    }
  }

  sort(0, sorted.length - 1);
  return sorted;
}

// O(log n) time and O(1) space. Returns the first match in a sorted sequence.
export function binarySearch<T>(values: readonly T[], target: T, compare: Compare<T>): number {
  let first = 0;
  let end = values.length;
  while (first < end) {
    const middle = first + Math.floor((end - first) / 2);
    if (compare(values[middle], target) < 0) first = middle + 1;
    else end = middle;
  }
  return first < values.length && compare(values[first], target) === 0 ? first : -1;
}
