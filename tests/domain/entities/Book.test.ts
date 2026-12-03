import { expect, test } from "vitest";
import { Author } from "../../../src/domain/entities/Author";
import { Book, type BookInput } from "../../../src/domain/entities/Book";
import { Note } from "../../../src/domain/entities/Note";
import { Tag } from "../../../src/domain/entities/Tag";
import { ValidationError } from "../../../src/domain/errors/ValidationError";
import { Isbn } from "../../../src/domain/value-objects/Isbn";

test("normalizes a title and exact author duplicates and defaults to want to read", () => {
  const authorNames = [" Ursula K. Le Guin ", "Ursula K. Le Guin", "", "Octavia Butler"];
  const book = Book.create({ title: "  Sample title ", authorNames });
  authorNames.push("Changed externally");

  expect(book.details).toMatchObject({
    title: "Sample title",
    authorNames: ["Ursula K. Le Guin", "Octavia Butler"],
    status: "want_to_read",
    rating: null,
  });
  expect(Object.isFrozen(book.details.authorNames)).toBe(true);
});

test("revises validated details without mutating saved identity or hidden fields", () => {
  const identity = { id: 4, createdAt: "2026-12-01 09:00:00", updatedAt: "2026-12-01 09:00:00" };
  const book = Book.restore(identity, {
    title: "Old title",
    coverPath: "thumbs/front.webp",
    review: "  Markdown  ",
    publisher: "Publisher",
  });
  const revised = book.revise({ title: "New title", publisher: null });

  expect(book.details.title).toBe("Old title");
  expect(revised.identity).toEqual(identity);
  expect(revised.details).toMatchObject({
    title: "New title", coverPath: "thumbs/front.webp", review: "  Markdown  ", publisher: null,
  });
});

const invalidInputs: BookInput[] = [
  { title: " " },
  { title: "Book", rating: 3.5 },
  { title: "Book", rating: 6 },
  { title: "Book", pageCount: -1 },
  { title: "Book", seriesNumber: Infinity },
  { title: "Book", publishedYear: 0 },
  { title: "Book", startedOn: "2026-02-30" },
  { title: "Book", startedOn: "2026-04-02", finishedOn: "2026-04-01" },
  { title: "Book", coverPath: "../secret.webp" },
];

test.each(invalidInputs)("rejects invalid book details %j", (input) => {
  expect(() => Book.create(input)).toThrow(ValidationError);
});

test("validates both ISBN formats including a check digit of X", () => {
  expect(Isbn.of("0-8044-2957-x").value).toBe("080442957X");
  expect(Isbn.of("978-0-11-000222-4").value).toBe("9780110002224");
  expect(() => Isbn.of("978-0-11-000222-5")).toThrow(ValidationError);
});

test("guards names and note pages and preserves their defaults", () => {
  expect(() => new Author(1, " ")).toThrow(ValidationError);
  expect(new Tag(1, " Fiction ").kind).toBe("tag");
  expect(new Note(1, 3, "Note", "2026-12-02").kind).toBe("note");
  expect(() => new Note(1, 3, "Note", "2026-12-02", "note", 1.5)).toThrow(ValidationError);
});

test("keeps older edition years unconfirmed until explicitly reviewed or changed", () => {
  const id = { id: 1, createdAt: "2026-12-01", updatedAt: "2026-12-01" };
  const legacy = Book.restore(id, { title: "Legacy", publishedYear: 1970 });
  expect(legacy.details).toMatchObject({ publishedYear: 1970, composedYear: null, editionYearConfirmed: false });
  expect(legacy.revise({ title: "Edited", composedYear: -420 }).details).toMatchObject({
    publishedYear: 1970, composedYear: -420, editionYearConfirmed: false,
  });
  expect(legacy.revise({ title: "Edited", editionYearConfirmed: true }).details.editionYearConfirmed).toBe(true);
  expect(legacy.revise({ title: "Edited", publishedYear: -100 }).details.editionYearConfirmed).toBe(true);
  expect(legacy.revise({ title: "Edited", publishedYear: null }).details.editionYearConfirmed).toBe(false);

  const irregular = Book.restore(id, { title: "Legacy", publishedYear: 0 });
  expect(irregular.revise({ title: "Renamed" }).details.publishedYear).toBe(0);
  expect(irregular.revise({ title: "Legacy", editionYearConfirmed: true }).details.editionYearConfirmed).toBe(false);
  expect(() => irregular.revise({ title: "Legacy", publishedYear: 0.5 })).toThrow(/Published year/);
});

test("validates signed years and allows missing years", () => {
  expect(Book.create({ title: "Early work", composedYear: -9999, publishedYear: 9999 }).details).toMatchObject({
    composedYear: -9999, publishedYear: 9999, editionYearConfirmed: true,
  });
  expect(Book.create({ title: "Unknown", composedYear: null, publishedYear: null }).details).toMatchObject({
    composedYear: null, publishedYear: null, editionYearConfirmed: false,
  });
  for (const composedYear of [0, 2.5, -10000, 10000, NaN, Infinity]) {
    expect(() => Book.create({ title: "Invalid", composedYear })).toThrow(/Composed year/);
  }
});
