import { expect, test } from "vitest";
import { LruCache } from "../../../src/domain/structures/LruCache";

test("evicts the least recently used entry and promotes hits", () => {
  const cache = new LruCache<string, number>(3);
  cache.set("a", 1);
  cache.set("b", 2);
  cache.set("c", 3);

  expect(cache.get("missing")).toBeUndefined();
  expect(cache.get("b")).toBe(2);
  cache.set("d", 4);
  expect(cache.get("a")).toBeUndefined();
  expect(cache.get("c")).toBe(3);
  cache.set("e", 5);

  expect(cache.get("b")).toBeUndefined();
  expect(cache.get("c")).toBe(3);
  expect(cache.get("d")).toBe(4);
  expect(cache.get("e")).toBe(5);
  expect(cache.size).toBe(3);
});

test("updating a key replaces its value and moves it to the newest end", () => {
  const cache = new LruCache<string, number>(2);
  cache.set("a", 1);
  cache.set("b", 2);
  cache.set("a", 0);
  cache.set("c", 3);
  expect(cache.get("a")).toBe(0);
  expect(cache.get("b")).toBeUndefined();
  expect(cache.get("c")).toBe(3);
  expect(cache.size).toBe(2);
});

test("supports one entry and a disabled cache", () => {
  const single = new LruCache<object, boolean>(1);
  const first = {};
  const second = {};
  single.set(first, false);
  expect(single.get(first)).toBe(false);
  single.set(second, true);
  expect(single.get(first)).toBeUndefined();
  expect(single.get(second)).toBe(true);

  const empty = new LruCache<string, number>(0);
  empty.set("a", 1);
  expect(empty.get("a")).toBeUndefined();
  expect(empty.size).toBe(0);
});

test.each([-1, 1.5, Infinity])("rejects invalid capacity %s", (capacity) => {
  expect(() => new LruCache(capacity)).toThrow(RangeError);
});
