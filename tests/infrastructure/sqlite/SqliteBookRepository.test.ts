import { expect, test, vi } from "vitest";
import { Book } from "../../../src/domain/entities/Book";
import { StorageError } from "../../../src/domain/errors/StorageError";
import { SqliteBookRepository } from "../../../src/infrastructure/sqlite/SqliteBookRepository";

function setup() {
  const database = { execute: vi.fn(), select: vi.fn() };
  const write = vi.fn();
  return { database, write, repository: new SqliteBookRepository(database, write) };
}

const identity = { id: 7, createdAt: "2026-12-02", updatedAt: "2026-12-02" };

test("sends validated details to the atomic writer and maps the returned identity", async () => {
  const { repository, write } = setup();
  const book = Book.create({ title: "Reader's guide", authorNames: ["Ada", "Ada"] });
  write.mockResolvedValue(identity);

  await expect(repository.insert(book)).resolves.toMatchObject({ identity, details: book.details });
  expect(write).toHaveBeenCalledWith(null, book.details);
  await expect(repository.update(identity.id, book)).resolves.toMatchObject({ identity });
  expect(write).toHaveBeenLastCalledWith(identity.id, book.details);
});

test("reads title-only legacy rows and uses a bound ID for details", async () => {
  const { repository, database } = setup();
  database.select.mockResolvedValue([{ ...identity, title: "Earlier book", authorNamesJson: "[]" }]);

  await expect(repository.findById(identity.id)).resolves.toMatchObject({
    identity,
    details: { title: "Earlier book", authorNames: [], rating: null, status: "want_to_read" },
  });
  expect(database.select).toHaveBeenCalledWith(expect.stringContaining("WHERE books.id = $1"), [identity.id]);
});

test("wraps transaction errors without losing the cause", async () => {
  const { repository, write } = setup();
  const error = new Error("Transaction did not commit");
  write.mockRejectedValue(error);
  const result = repository.insert(Book.create({ title: "Book" }));
  await expect(result).rejects.toBeInstanceOf(StorageError);
  await expect(result).rejects.toHaveProperty("cause", error);
});

test("uses a bound ID for deletion and reports when the row is missing", async () => {
  const { repository, database } = setup();
  database.execute.mockResolvedValueOnce({ rowsAffected: 1 }).mockResolvedValueOnce({ rowsAffected: 0 });
  await expect(repository.delete(7)).resolves.toBe(true);
  await expect(repository.delete(7)).resolves.toBe(false);
  expect(database.execute).toHaveBeenCalledWith("DELETE FROM books WHERE id = $1", [7]);
});
