import type { LibraryQuery } from "../../application/ports/LibraryRepository";
import type { LibrarySort, LibrarySortKey, SortDirection } from "../../application/strategies/LibrarySort";
import type { BookFilters } from "../../domain/specifications/BookSpecification";

const tagCondition = `EXISTS (
  SELECT 1 FROM book_tags JOIN tags ON tags.id = book_tags.tag_id
  WHERE book_tags.book_id = books.id AND tags.id = ? AND tags.kind = ?
)`;

const fields: Record<keyof BookFilters, string> = {
  status: "books.status = ?",
  genre: tagCondition,
  tag: tagCondition,
  rating: "books.rating = ?",
  composedYear: "books.composed_year IS ?",
  format: "books.format = ?",
  source: "books.source_type = ?",
};

// Each strategy orders books by one field, leaving author rows contiguous per book.
type OrderStrategy = (direction: SortDirection) => string;

function orderBy(expression: string): OrderStrategy {
  return (direction) => `${expression} ${direction === "desc" ? "DESC" : "ASC"} NULLS LAST`;
}

const sortStrategies: Record<LibrarySortKey, OrderStrategy> = {
  title: orderBy("books.title COLLATE NOCASE"),
  author: orderBy(`(
    SELECT MIN(sort_author.name COLLATE NOCASE)
    FROM book_authors AS sort_link JOIN authors AS sort_author ON sort_author.id = sort_link.author_id
    WHERE sort_link.book_id = books.id
  ) COLLATE NOCASE`),
  dateAdded: orderBy("books.created_at"),
  dateFinished: orderBy("books.finished_on"),
  rating: orderBy("books.rating"),
  composedYear: orderBy("books.composed_year"),
  status: () => `CASE books.status
    WHEN 'reading' THEN 0
    WHEN 'finished' THEN 1
    WHEN 'abandoned' THEN 2
    WHEN 'want_to_read' THEN 3
    ELSE 4 END, books.title COLLATE NOCASE ASC`,
};

function bookOrder(sort: LibrarySort | undefined): string {
  const strategy = sort && sortStrategies[sort.key];
  if (!strategy) return "books.id";
  // New additions saved in the same second sort by insertion order.
  const tieBreaker = sort.key === "dateAdded" && sort.direction === "desc" ? "books.id DESC" : "books.id";
  return `${strategy(sort.direction)}, ${tieBreaker}`;
}

export function libraryQuery({ search, specification, sort }: LibraryQuery = {}) {
  const terms = search?.normalize("NFC").match(/[\p{L}\p{N}\p{Co}][\p{L}\p{N}\p{Co}\p{M}]*/gu) ?? [];
  const conditions: string[] = [];
  const parameters: (string | number | null)[] = [];

  if (terms.length > 0) {
    conditions.push("book_search MATCH ?");
    // Treat pasted punctuation and operators as plain text. Prefix matching supports typing.
    parameters.push(terms.map((term) => `"${term}"*`).join(" AND "));
  }

  for (const { field, value } of specification?.criteria ?? []) {
    conditions.push(fields[field]);
    parameters.push(field === "composedYear" && value === "unknown" ? null : value);
    if (field === "genre" || field === "tag") parameters.push(field);
  }

  const matchColumns = terms.length > 0
    ? ", snippet(book_search, -1, char(1), char(2), ' … ', 18) AS snippet"
    : "";
  const searchJoin = terms.length > 0 ? "JOIN book_search ON book_search.rowid = books.id" : "";
  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  return {
    sql: `SELECT books.id, books.title, books.status, books.rating, books.cover_path, books.page_count,
            reading_positions.current_page, authors.name AS author_name${matchColumns}
          FROM books
          ${searchJoin}
          LEFT JOIN reading_positions ON reading_positions.book_id = books.id
          LEFT JOIN book_authors ON book_authors.book_id = books.id
          LEFT JOIN authors ON authors.id = book_authors.author_id
          ${where}
          ORDER BY ${bookOrder(sort)}, authors.name COLLATE NOCASE, authors.id`,
    parameters,
  };
}
