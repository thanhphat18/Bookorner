import { expect, test } from "vitest";
import { libraryPageWindow } from "../../../src/application/services/libraryPagination";

test.each([
  [0, 0, 0], [1, 1, 1], [9, 1, 9], [10, 2, 1],
  [18, 2, 9], [19, 3, 1], [23, 3, 5],
])("paginates %i grouped books into %i pages with %i books on the last page", (count, pageCount, lastSize) => {
  const books = Array.from({ length: count }, (_, id) => id + 1);
  const pages = Array.from({ length: pageCount }, (_, index) => {
    const { start, end } = libraryPageWindow(count, index + 1);
    return books.slice(start, end);
  });
  expect(pages.flat()).toEqual(books);
  expect(pages.every((page) => page.length <= 9)).toBe(true);
  const last = libraryPageWindow(count, 10);
  expect(last.page).toBe(Math.max(1, pageCount));
  expect(last.pageCount).toBe(pageCount);
  expect(last.end - last.start).toBe(lastSize);
});
