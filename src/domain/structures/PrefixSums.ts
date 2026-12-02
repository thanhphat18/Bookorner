export class PrefixSums {
  private readonly totals: number[] = [0];

  // O(n) construction and space. Half-open range totals take O(1).
  constructor(values: readonly number[]) {
    for (const value of values) {
      this.totals.push(this.totals[this.totals.length - 1] + value);
    }
  }

  sum(start: number, end: number): number {
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start > end || end >= this.totals.length) {
      throw new RangeError("The requested range is outside the totals.");
    }
    return this.totals[end] - this.totals[start];
  }
}
