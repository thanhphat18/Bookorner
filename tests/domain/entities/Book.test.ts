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
