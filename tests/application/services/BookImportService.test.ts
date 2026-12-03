import { expect, test, vi } from "vitest";
import { BookImportAdapter } from "../../../src/application/adapters/BookImportAdapter";
import { BookImportService } from "../../../src/application/services/BookImportService";
import { Book } from "../../../src/domain/entities/Book";

const extras = { genres: [], tags: ["history"], notes: [] };

test("preview performs no writes and save passes edited fields and acknowledged duplicates to the repository", async () => {
  const duplicate = {
    kind: "duplicates",
    matches: [{ id: 1, title: "Existing", authors: ["Édith"], reason: "ISBN" }],
  };
  const insertImported = vi.fn().mockResolvedValueOnce(duplicate).mockResolvedValueOnce({ kind: "saved" });
  const service = new BookImportService(new BookImportAdapter(), { insertImported });
  const draft = service.preview('{"schema_version":1,"title":"Before editing"}');
  expect(draft.book.title).toBe("Before editing");
  expect(insertImported).not.toHaveBeenCalled();

  const edit = { title: "Edited book", authorSelections: [{ kind: "existing" as const, id: 4 }], isbn: "9780306406157" };
  expect(await service.save(edit, extras, undefined)).toEqual(duplicate);
  expect(insertImported).toHaveBeenNthCalledWith(1, Book.create(edit), extras, undefined, []);
  expect(await service.save(edit, extras, undefined, [1])).toEqual({ kind: "saved" });
  expect(insertImported).toHaveBeenNthCalledWith(2, Book.create(edit), extras, undefined, [1]);
});

test("rejects invalid edited book data before any storage calls", async () => {
  const insertImported = vi.fn();
  const service = new BookImportService(new BookImportAdapter(), { insertImported });
  await expect(service.save({ title: "Example", isbn: "broken" }, extras, undefined)).rejects.toThrow(/valid ISBN/);
  expect(insertImported).not.toHaveBeenCalled();
});
