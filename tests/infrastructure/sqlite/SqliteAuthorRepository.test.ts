import { expect, test, vi } from "vitest";
import { Author } from "../../../src/domain/entities/Author";
import { SqliteAuthorRepository } from "../../../src/infrastructure/sqlite/SqliteAuthorRepository";

test("hydrates ordered saved authors and their nullable metadata", async () => {
  const select = vi.fn().mockResolvedValue([
    { id: 2, name: "Ada", bio: null, born_year: 1815, died_year: null, nationality: null },
    { id: 1, name: "Grace", bio: null, born_year: null, died_year: null, nationality: null },
  ]);
  const authors = await new SqliteAuthorRepository({ select }).list();

  expect(authors).toEqual([
    new Author(2, "Ada", null, 1815),
    new Author(1, "Grace"),
  ]);
  expect(select).toHaveBeenCalledWith(expect.stringContaining("ORDER BY name COLLATE NOCASE, id"));
});
