import { expect, test } from "vitest";
import { Author } from "../../../src/domain/entities/Author";
import { normalizeAuthorName, possibleDuplicateIds, searchAuthors } from "../../../src/application/services/authorLookup";

test("finds normalized, accent-insensitive and approximate names without resolving an identity", () => {
  const people = [
    { author: new Author(7, "Édith   Taylor"), bookCount: 2, exampleBooks: ["My story"] },
    { author: new Author(8, "Édith Taylor"), bookCount: 1, exampleBooks: [] },
    { author: new Author(9, "Edith Tayler"), bookCount: 0, exampleBooks: [] },
    { author: new Author(10, "Different name"), bookCount: 0, exampleBooks: [] },
  ];
  expect(normalizeAuthorName("  E\u0301DITH\tTaylor ")).toBe("édith taylor");
  expect(searchAuthors(people, "E\u0301DITH Taylor").map(({ author }) => author.id)).toEqual([7, 8, 9]);
  expect(searchAuthors(people, "My story").map(({ author }) => author.id)).toEqual([7]);
  expect(possibleDuplicateIds(people)).toEqual(new Set([7, 8, 9]));
  expect(people.map(({ author }) => author.id)).toEqual([7, 8, 9, 10]);
});
