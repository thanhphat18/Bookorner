import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, expect, test, vi } from "vitest";
import { createBookService, createLibraryService } from "../../src/infrastructure/composition";

afterEach(() => {
  clearMocks();
  vi.unstubAllGlobals();
});

test("wires book writes to the native transaction and library reads to the preloaded SQLite connection", async () => {
  const book = { id: 7, title: "Bookorner" };
  vi.stubGlobal("window", {});
  const invoke = vi.fn()
    .mockReturnValueOnce({ id: book.id, createdAt: "2026-12-02", updatedAt: "2026-12-02", coverPath: null, authors: [] })
    .mockReturnValueOnce([{ ...book, status: "want_to_read", rating: null, cover_path: null, author_name: null, current_page: null, page_count: null }]);
  mockIPC(invoke);

  await expect(createBookService().create({ title: book.title })).resolves.toMatchObject({
    identity: { id: book.id }, details: { title: book.title },
  });
  await expect(createLibraryService().list()).resolves.toEqual([
    { ...book, status: "want_to_read", rating: null, coverPath: null, authorNames: [], currentPage: null, pageCount: null },
  ]);
  expect(invoke).toHaveBeenNthCalledWith(1, "save_book", expect.objectContaining({
    id: null, details: expect.objectContaining({ title: book.title, authorNames: [] }),
  }));
  expect(invoke).toHaveBeenNthCalledWith(2, "plugin:sql|select", expect.objectContaining({
    db: "sqlite:bookorner.db", values: [],
  }));
});
