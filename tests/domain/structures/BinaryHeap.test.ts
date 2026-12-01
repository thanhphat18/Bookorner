import { expect, test } from "vitest";
import { BinaryHeap, topK } from "../../../src/domain/structures/BinaryHeap";

const byNumber = (left: number, right: number) => left - right;

test("heap preserves priority through mixed inserts and removals", () => {
  const heap = new BinaryHeap(byNumber);
  expect(heap.pop()).toBeUndefined();
  [8, 3, 1, 9, 3, -1].forEach((value) => heap.push(value));
  expect(heap.peek()).toBe(-1);
  expect(heap.pop()).toBe(-1);
  heap.push(2);
  expect(Array.from({ length: heap.size }, () => heap.pop())).toEqual([1, 2, 3, 3, 8, 9]);
  expect(heap.peek()).toBeUndefined();
});

test("top K returns the largest values, preserving duplicate ranks", () => {
  const values = [4, -1, 8, 0, 8, 2];
  expect(topK(values, 3, byNumber)).toEqual([8, 8, 4]);
  expect(topK(values, 10, byNumber)).toEqual([8, 8, 4, 2, 0, -1]);
  expect(topK(values, 1, byNumber)).toEqual([8]);
  expect(topK(values, 0, byNumber)).toEqual([]);
});
