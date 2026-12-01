import { expect, test } from "vitest";
import { InvertedIndex } from "../../../src/domain/structures/InvertedIndex";
import { Trie } from "../../../src/domain/structures/Trie";
import { difference, intersection, union } from "../../../src/domain/structures/setOperations";
import { binarySearch, mergeSort, quickSort } from "../../../src/domain/structures/sorting";

test("Trie completes Unicode prefixes, deduplicates entries and handles missing and empty prefixes", () => {
  const titles = new Trie();
  for (const title of ["Đêm", "Đêm dài", "Đường", "Đêm", "🌙 Nights"]) titles.insert(title);
  expect(titles.complete("Đêm").sort()).toEqual(["Đêm", "Đêm dài"]);
  expect(titles.complete("🌙")).toEqual(["🌙 Nights"]);
  expect(titles.complete("A")).toEqual([]);
  expect(titles.complete("")).toHaveLength(4);
});

const numeric = (left: number, right: number) => left - right;

test.each([mergeSort, quickSort])("%j matches built-in sorting without changing the input", (sort) => {
  for (const values of [[], [5], [3, 2, 1], [1, 2, 3], [3, 0, 3, -2, 1], Array(1000).fill(5)]) {
    const original = [...values];
    expect(sort(values, numeric)).toEqual([...values].sort(numeric));
    expect(values).toEqual(original);
  }
});

test("merge sort retains the order of equal keys", () => {
  const books = [{ id: 3, rating: 5 }, { id: 1, rating: 1 }, { id: 2, rating: 5 }];
  expect(mergeSort(books, (left, right) => left.rating - right.rating).map(({ id }) => id)).toEqual([1, 3, 2]);
});

test("binary search finds the first duplicate and returns -1 for absent values", () => {
  expect(binarySearch([1, 3, 3, 5], 3, numeric)).toBe(1);
  expect(binarySearch([1, 3, 3, 5], 5, numeric)).toBe(3);
  expect(binarySearch([1, 3, 3, 5], 7, numeric)).toBe(-1);
  expect(binarySearch([], 3, numeric)).toBe(-1);
});

test("set operations retain left/right semantics and preserve their inputs", () => {
  const left = new Set([1, 2]);
  const right = new Set([2, 3]);
  expect(union(left, right)).toEqual(new Set([1, 2, 3]));
  expect(intersection(left, right)).toEqual(new Set([2]));
  expect(difference(left, right)).toEqual(new Set([1]));
  expect(difference(right, left)).toEqual(new Set([3]));
  expect(intersection(left, new Set())).toEqual(new Set());
  expect(left).toEqual(new Set([1, 2]));
});

test("inverted index intersects words, matches prefixes and removes stale postings", () => {
  const index = new InvertedIndex<number>();
  index.put(1, "Café fauna fauna");
  index.put(2, "Cafe trails");
  index.put(3, "Fauna");
  expect(index.search("cafe fauna")).toEqual(new Set([1]));
  expect(index.search("caf fa", true)).toEqual(new Set([1]));
  expect(index.search("caf fa")).toEqual(new Set());
  index.put(1, "mountains");
  index.remove(3);
  index.remove(4);
  expect(index.search("cafe")).toEqual(new Set([2]));
  expect(index.search("fa", true)).toEqual(new Set());
  expect(index.search("")).toEqual(new Set());
});
