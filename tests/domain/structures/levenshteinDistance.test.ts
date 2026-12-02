import { expect, test } from "vitest";
import { levenshteinDistance } from "../../../src/domain/structures/levenshteinDistance";

test.each([
  ["kitten", "sitting", 3],
  ["sitting", "kitten", 3],
  ["", "three", 5],
  ["", "", 0],
  ["book", "book", 0],
  ["Book", "book", 1],
  ["📚book", "book", 1],
])("compares %s and %s in %i edits", (left, right, edits) => {
  expect(levenshteinDistance(left, right)).toBe(edits);
});
