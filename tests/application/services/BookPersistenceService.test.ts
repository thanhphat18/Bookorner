import { expect, test, vi } from "vitest";
import type { BookRepository } from "../../../src/application/ports/BookRepository";
import { BookPersistenceService } from "../../../src/application/services/BookPersistenceService";
import { StorageError } from "../../../src/domain/errors/StorageError";
import { ValidationError } from "../../../src/domain/errors/ValidationError";

function createSubject() {
  const books = {
    insert: vi.fn<BookRepository["insert"]>(),
    list: vi.fn<BookRepository["list"]>(),
  };
  return { books, service: new BookPersistenceService(books) };
}

test("saves a trimmed title and returns the repository's record", async () => {
  const { books, service } = createSubject();
  const book = { id: 1, title: "[TEST] Persistence" };
  books.insert.mockResolvedValue(book);

  await expect(service.save("  [TEST] Persistence  ")).resolves.toEqual(book);
  expect(books.insert).toHaveBeenCalledWith(book.title);
});

test("rejects a blank title before calling storage", async () => {
  const { books, service } = createSubject();

  await expect(service.save("  \t ")).rejects.toBeInstanceOf(ValidationError);
  expect(books.insert).not.toHaveBeenCalled();
});

test("loads saved books from the repository", async () => {
  const { books, service } = createSubject();
  const savedBooks = [{ id: 1, title: "[TEST] Persistence" }];
  books.list.mockResolvedValue(savedBooks);

  await expect(service.list()).resolves.toEqual(savedBooks);
  expect(books.list).toHaveBeenCalledOnce();
});

test("propagates a failed save to the caller", async () => {
  const { books, service } = createSubject();
  const failure = new StorageError("Database is unavailable.");
  books.insert.mockRejectedValue(failure);

  await expect(service.save("[TEST] Persistence")).rejects.toBe(failure);
});
