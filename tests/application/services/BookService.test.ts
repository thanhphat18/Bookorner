import { expect, test, vi } from "vitest";
import type { BookRepository } from "../../../src/application/ports/BookRepository";
import { BookService } from "../../../src/application/services/BookService";
import { Book } from "../../../src/domain/entities/Book";
import { NotFoundError } from "../../../src/domain/errors/NotFoundError";
import { ValidationError } from "../../../src/domain/errors/ValidationError";

const identity = { id: 7, createdAt: "2026-12-02", updatedAt: "2026-12-02" };

function setup() {
  const repository = {
    list: vi.fn<BookRepository["list"]>(),
    findById: vi.fn<BookRepository["findById"]>(),
    insert: vi.fn<BookRepository["insert"]>(),
    update: vi.fn<BookRepository["update"]>(),
    delete: vi.fn<BookRepository["delete"]>(),
  };
  return { repository, service: new BookService(repository) };
}

test("sends a validated draft to the injected repository", async () => {
  const { repository, service } = setup();
  repository.insert.mockImplementation(async (draft) => Book.restore(identity, draft.details));

  const inserted = await service.create({ title: "  First book  ", rating: 5 });

  expect(inserted.identity).toEqual(identity);
  expect(inserted.details.title).toBe("First book");
  await expect(service.create({ title: " " })).rejects.toBeInstanceOf(ValidationError);
  expect(repository.insert).toHaveBeenCalledTimes(1);
});

test("lists books through the repository", async () => {
  const { repository, service } = setup();
  const book = Book.restore(identity, { title: "Saved book" });
  repository.list.mockResolvedValue([book]);
  await expect(service.list()).resolves.toEqual([book]);
});

test("retains existing details during an edit and reports a disappeared record", async () => {
  const { repository, service } = setup();
  repository.findById.mockResolvedValue(Book.restore(identity, { title: "Old", review: "Keep" }));
  repository.update.mockImplementationOnce(async (_id, book) => book).mockResolvedValueOnce(null);

  const updated = await service.update(7, { title: "New" });
  expect(updated.details).toMatchObject({ title: "New", review: "Keep" });
  await expect(service.update(7, { title: "Again" })).rejects.toBeInstanceOf(NotFoundError);
});

test("reports missing records for read and delete", async () => {
  const { repository, service } = setup();
  repository.findById.mockResolvedValue(null);
  repository.delete.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

  await expect(service.get(7)).rejects.toBeInstanceOf(NotFoundError);
  await expect(service.delete(7)).resolves.toBeUndefined();
  await expect(service.delete(7)).rejects.toBeInstanceOf(NotFoundError);
  expect(repository.delete).toHaveBeenCalledWith(7);
});
