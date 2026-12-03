import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { expect, test, vi } from "vitest";
import { Author } from "../../../src/domain/entities/Author";
import type { Database } from "../../../src/infrastructure/sqlite/Database";
import { SqliteAuthorRepository } from "../../../src/infrastructure/sqlite/SqliteAuthorRepository";
import initialSchema from "../../../src/infrastructure/sqlite/migrations/001_initial_schema.sql?raw";

import migration2 from "../../../src/infrastructure/sqlite/migrations/002_book_search.sql?raw";
import migration3 from "../../../src/infrastructure/sqlite/migrations/003_reading_mode.sql?raw";
import migration4 from "../../../src/infrastructure/sqlite/migrations/004_book_years.sql?raw";
import migration5 from "../../../src/infrastructure/sqlite/migrations/005_author_identity.sql?raw";

test("lists zero and multiple books, reads profiles and edits metadata without affecting book associations", async () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec("PRAGMA foreign_keys = ON;");
    for (const migration of [initialSchema, migration2, migration3, migration4, migration5]) db.exec(migration);
    db.exec(`
      INSERT INTO books(id, title) VALUES (1, 'Zebra'), (2, 'Apple');
      INSERT INTO authors(id, name, born_year) VALUES (1, 'Grace', NULL), (2, 'Ada', 1815);
      INSERT INTO book_authors VALUES (1, 2), (2, 2);
    `);
    const select: Database["select"] = async <Row>(sql: string, parameters: unknown[] = []) =>
      db.prepare(sql).all(...parameters as SQLInputValue[]) as Row[];
    const execute: Database["execute"] = async (sql, parameters = []) => ({
      rowsAffected: Number(db.prepare(sql).run(...parameters as SQLInputValue[]).changes),
    });
    const authors = new SqliteAuthorRepository({ select, execute }, vi.fn());

    expect(await authors.list()).toEqual([
      { author: new Author(2, "Ada", null, 1815), bookCount: 2, exampleBooks: ["Apple", "Zebra"] },
      { author: new Author(1, "Grace"), bookCount: 0, exampleBooks: [] },
    ]);
    expect((await authors.findById(1))?.books).toEqual([]);
    expect(await authors.findById(3)).toBeNull();
    await authors.update(new Author(2, "Grace"));
    expect((await authors.list()).map(({ author }) => author.name)).toEqual(["Grace", "Grace"]);
    const revised = new Author(2, "Ada Lovelace", "Biography", 1815, 1852, "British");
    await authors.update(revised);
    expect(await authors.findById(2)).toMatchObject({
      author: revised, books: [{ id: 2, title: "Apple", authorCount: 1 }, { id: 1, title: "Zebra", authorCount: 1 }],
    });
  } finally {
    db.close();
  }
});

test("validates edits without rejecting legacy values on hydration", () => {
  const input = { name: " Ada ", bio: "   ", nationality: " British ", bornYear: "1815", diedYear: "1852" };
  expect(Author.fromInput(1, input)).toEqual(new Author(1, "Ada", null, 1815, 1852, "British"));
  expect(() => Author.fromInput(1, { ...input, diedYear: "1814" })).toThrow(/death year/i);
  expect(() => Author.fromInput(1, { ...input, bornYear: "18.5" })).toThrow(/enter a year/i);
  expect(() => new Author(2, "Legacy", null, 2001, 1999)).not.toThrow();
});
