import { expect, test, vi } from "vitest";
import { SqliteLibraryRepository } from "../../../src/infrastructure/sqlite/SqliteLibraryRepository";

test("groups author rows by book ID and retains books without authors", async () => {
  const select = vi.fn().mockResolvedValue([
    { id: 1, title: "Same title", status: "reading", rating: 4, cover_path: "front.webp", author_name: "Ada", current_page: 84, page_count: 210 },
    { id: 1, title: "Same title", status: "reading", rating: 4, cover_path: "front.webp", author_name: "Grace", current_page: 84, page_count: 210 },
    { id: 2, title: "Same title", status: "want_to_read", rating: null, cover_path: null, author_name: null, current_page: null, page_count: null },
  ]);
  const repository = new SqliteLibraryRepository({ select });

  await expect(repository.list()).resolves.toEqual([
    { id: 1, title: "Same title", status: "reading", rating: 4, coverPath: "front.webp", authorNames: ["Ada", "Grace"], currentPage: 84, pageCount: 210 },
    { id: 2, title: "Same title", status: "want_to_read", rating: null, coverPath: null, authorNames: [], currentPage: null, pageCount: null },
  ]);
  expect(select).toHaveBeenCalledOnce();
});

test("reports an empty library when the database returns no rows", async () => {
  const select = vi.fn().mockResolvedValue([]);
  await expect(new SqliteLibraryRepository({ select }).list()).resolves.toEqual([]);
});
