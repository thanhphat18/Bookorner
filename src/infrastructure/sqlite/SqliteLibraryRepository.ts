import type { LibraryBook, LibraryRepository } from "../../application/ports/LibraryRepository";
import type { Database } from "./Database";

interface LibraryRow {
  readonly id: number;
  readonly title: string;
  readonly status: LibraryBook["status"];
  readonly rating: number | null;
  readonly author_name: string | null;
}

type GroupedBook = Omit<LibraryBook, "authorNames"> & { readonly authorNames: string[] };

export class SqliteLibraryRepository implements LibraryRepository {
  constructor(private readonly database: Pick<Database, "select">) {}

  async list(): Promise<readonly LibraryBook[]> {
    const rows = await this.database.select<LibraryRow>(
      `SELECT books.id, books.title, books.status, books.rating, authors.name AS author_name
       FROM books
       LEFT JOIN book_authors ON book_authors.book_id = books.id
       LEFT JOIN authors ON authors.id = book_authors.author_id
       ORDER BY books.id, authors.name COLLATE NOCASE, authors.id`,
    );

    const books = new Map<number, GroupedBook>();
    for (const row of rows) {
      let book = books.get(row.id);
      if (!book) {
        book = {
          id: row.id,
          title: row.title,
          status: row.status,
          rating: row.rating,
          authorNames: [],
        };
        books.set(row.id, book);
      }

      if (row.author_name !== null) book.authorNames.push(row.author_name);
    }

    return [...books.values()];
  }
}
