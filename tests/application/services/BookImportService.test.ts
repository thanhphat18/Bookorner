import { expect, test, vi } from "vitest";
import { BookImportAdapter } from "../../../src/application/adapters/BookImportAdapter";
import { BookImportService } from "../../../src/application/services/BookImportService";
import type { ReviewedImport } from "../../../src/application/ports/ImportedBookDetails";

const entry: ReviewedImport = {
  key: 0, book: { title: "Edited book", authorSelections: [{kind: "existing", id: 4}] },
  genres: [], tags: ["history"], notes: [], links: [], acknowledgements: ["confirmed-token"],
};

test("previews without writes, prepares a bounded payload, and replays the exact request on retry", async () => {
  const reviewImport = vi.fn().mockResolvedValue([]);
  const saveImport = vi.fn().mockRejectedValueOnce(new Error("Reply lost"))
    .mockResolvedValueOnce({ kind: "saved", created: 1, skipped: 1 });
  const service = new BookImportService(new BookImportAdapter(), { importReceipt: vi.fn(), reviewImport, saveImport });
  expect(service.preview('{"schema_version":1,"title":"Before editing"}')[0].draft?.book.title).toBe("Before editing");
  expect(saveImport).not.toHaveBeenCalled();
  await service.review([entry]);
  expect(reviewImport).toHaveBeenCalledOnce();
  expect(saveImport).not.toHaveBeenCalled();

  const request = service.prepare([entry], 1);
  expect(request.id).toMatch(/^[a-f0-9]{32}$/);
  expect(request.payload).toMatchObject({ entries: [entry], skipped: 1 });
  await expect(service.save(request)).rejects.toThrow("Reply lost");
  await expect(service.save(request)).resolves.toEqual({ kind: "saved", created: 1, skipped: 1 });
  expect(saveImport).toHaveBeenNthCalledWith(1, request.id, request.payload);
  expect(saveImport).toHaveBeenNthCalledWith(2, request.id, request.payload);
});

test("rejects invalid edited data before any storage call", () => {
  const saveImport = vi.fn();
  const service = new BookImportService(new BookImportAdapter(), { importReceipt: vi.fn(), reviewImport: vi.fn(), saveImport });
  expect(() => service.prepare([{ ...entry, book: { title: "Example", composedYear: 0 } }], 0)).toThrow(/Composed year/);
  expect(() => service.prepare([], 0)).toThrow(/1 and 50/);
  expect(saveImport).not.toHaveBeenCalled();
});


test("recovers a previous committed request by ID without retaining its draft", async () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
  const books = {
    reviewImport: vi.fn(),
    saveImport: vi.fn().mockRejectedValue(new Error("Lost reply")),
    importReceipt: vi.fn().mockResolvedValue({ kind: "saved", created: 1, skipped: 0 }),
  };
  const service = new BookImportService(new BookImportAdapter(), books, () => storage);
  const request = service.prepare([entry], 0);
  await expect(service.save(request)).rejects.toThrow();
  expect([...values.values()]).toEqual([request.id]);
  const reopened = new BookImportService(new BookImportAdapter(), books, () => storage);
  expect(reopened.pendingRequest()).toBe(request.id);
  await expect(reopened.recover(request.id)).resolves.toMatchObject({ created: 1 });
  expect(reopened.pendingRequest()).toBeNull();
  expect(books.saveImport).toHaveBeenCalledOnce();
});
