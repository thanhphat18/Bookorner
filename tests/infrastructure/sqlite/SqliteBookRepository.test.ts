import { expect, test, vi } from "vitest";
import { StorageError } from "../../../src/domain/errors/StorageError";
import type { Database } from "../../../src/infrastructure/sqlite/Database";
import { SqliteBookRepository } from "../../../src/infrastructure/sqlite/SqliteBookRepository";

function createSubject() {
  const database = {
    execute: vi.fn<Database["execute"]>(),
    select: vi.fn(),
  };
  return { database, repository: new SqliteBookRepository(database) };
}

test("binds the title separately and returns the inserted book record", async () => {
  const { database, repository } = createSubject();
  const title = "The Reader's Guide";
  database.execute.mockResolvedValue({ rowsAffected: 1, lastInsertId: 42 });

  await expect(repository.insert(title)).resolves.toEqual({ id: 42, title });
  expect(database.execute).toHaveBeenCalledWith("INSERT INTO books (title) VALUES ($1)", [title]);
});

test("lists book records in ID order", async () => {
  const { database, repository } = createSubject();
  const books = [{ id: 42, title: "Bookorner" }];
  database.select.mockResolvedValue(books);

  await expect(repository.list()).resolves.toEqual(books);
  expect(database.select).toHaveBeenCalledWith("SELECT id, title FROM books ORDER BY id");
});

test("reports a storage error when SQLite supplies no inserted ID", async () => {
  const { database, repository } = createSubject();
  database.execute.mockResolvedValue({ rowsAffected: 1 });

  await expect(repository.insert("Bookorner")).rejects.toBeInstanceOf(StorageError);
});
