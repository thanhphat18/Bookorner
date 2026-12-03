import { expect, test, vi } from "vitest";
import { Book } from "../../../src/domain/entities/Book";
import { StorageError } from "../../../src/domain/errors/StorageError";
import { SqliteBookRepository } from "../../../src/infrastructure/sqlite/SqliteBookRepository";

function setup() {
  const database = { select: vi.fn() };
  const write = vi.fn();
  const remove = vi.fn();
  return { database, write, remove, repository: new SqliteBookRepository(database, write, remove, { receipt: vi.fn(), review: vi.fn(), save: vi.fn() }) };
}

const identity = { id: 7, createdAt: "2026-12-02", updatedAt: "2026-12-02" };

test("sends validated details to the atomic writer and maps the returned identity", async () => {
  const { repository, write } = setup();
  const book = Book.create({ title: "Reader's guide", authorSelections: [{ kind: "existing", id: 1 }] });
  write.mockResolvedValue({ ...identity, coverPath: null, authors: [{ id: 1, name: "Ada" }] });

  await expect(repository.insert(book)).resolves.toMatchObject({ identity, details: { ...book.details, authorNames: ["Ada"] } });
  expect(write).toHaveBeenCalledWith(null, book.details, undefined);
  await expect(repository.update(identity.id, book)).resolves.toMatchObject({ identity });
  expect(write).toHaveBeenLastCalledWith(identity.id, book.details, undefined);
});

test("reads title-only legacy rows and uses a bound ID for details", async () => {
  const { repository, database } = setup();
  database.select.mockResolvedValue([{
    ...identity, title: "Earlier book", publishedYear: 1980, composedYear: null,
    editionYearConfirmed: 0, authorsJson: "[]",
  }]);

  await expect(repository.findById(identity.id)).resolves.toMatchObject({
    identity,
    details: {
      title: "Earlier book", authorNames: [], rating: null, status: "want_to_read",
      publishedYear: 1980, composedYear: null, editionYearConfirmed: false,
    },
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

test("uses the native deleter and reports when the row is missing", async () => {
  const { repository, remove } = setup();
  remove.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  await expect(repository.delete(7)).resolves.toBe(true);
  await expect(repository.delete(7)).resolves.toBe(false);
  expect(remove).toHaveBeenCalledWith(7);
});

test("passes a replacement to the native writer and restores its persisted path", async () => {
  const { repository, write } = setup();
  const book = Book.create({ title: "Cover test", coverPath: "legacy.jpg" });
  const coverChange = { kind: "replace", source: "/photos/cover.png" } as const;
  write.mockResolvedValue({ ...identity, coverPath: "managed/front.jpg", authors: [] });

  await expect(repository.update(identity.id, book, coverChange)).resolves.toMatchObject({
    identity, details: { coverPath: "managed/front.jpg" },
  });
  expect(write).toHaveBeenCalledWith(identity.id, book.details, coverChange);
});
