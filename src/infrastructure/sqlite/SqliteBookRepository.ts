import type { CoverChange } from "../../application/ports/CoverStorage";
import type { BookRepository } from "../../application/ports/BookRepository";
import { Book, type BookDetails, type BookIdentity } from "../../domain/entities/Book";
import { StorageError } from "../../domain/errors/StorageError";
import type { Database } from "./Database";

type BookRow = BookIdentity & Omit<BookDetails, "authorNames"> & { authorNamesJson: string };
type SavedBook = BookIdentity & Pick<BookDetails, "coverPath">;
type SaveBook = (id: number | null, details: BookDetails, coverChange?: CoverChange) => Promise<SavedBook | null>;
type DeleteBook = (id: number) => Promise<boolean>;

const selectBooks = `SELECT books.id, books.created_at AS "createdAt", books.updated_at AS "updatedAt",
       books.review, books.cover_path AS "coverPath",
       books.title,
       books.subtitle,
       books.isbn,
       books.language,
       books.publisher,
       books.published_year AS "publishedYear",
       books.page_count AS "pageCount",
       books.series_name AS "seriesName",
       books.series_number AS "seriesNumber",
       books.status,
       books.rating,
       books.started_on AS "startedOn",
       books.finished_on AS "finishedOn",
       books.format,
       books.source_type AS "sourceType",
       books.source_detail AS "sourceDetail",
       books.location,
       books.summary,
       books.context,
       books.key_takeaway AS "keyTakeaway",
       (SELECT json_group_array(name) FROM (
           SELECT authors.name FROM book_authors
           JOIN authors ON authors.id = book_authors.author_id
           WHERE book_authors.book_id = books.id
           ORDER BY authors.name COLLATE NOCASE, authors.id
       )) AS "authorNamesJson"
FROM books
`;

function fromRow(row: BookRow): Book {
  const { id, createdAt, updatedAt, authorNamesJson, ...details } = row;
  try {
    const names: unknown = JSON.parse(authorNamesJson);
    if (!Array.isArray(names) || !names.every((name) => typeof name === "string")) {
      throw new Error("Invalid stored author names.");
    }
    return Book.restore({ id, createdAt, updatedAt }, { ...details, authorNames: names });
  } catch (cause) {
    throw new StorageError("Could not read the saved book details.", cause);
  }
}

export class SqliteBookRepository implements BookRepository {
  constructor(
    private readonly database: Pick<Database, "select">,
    private readonly saveBook: SaveBook,
    private readonly deleteBook: DeleteBook,
  ) {}

  async list(): Promise<readonly Book[]> {
    const rows = await this.database.select<BookRow>(`${selectBooks} ORDER BY books.id`);
    return rows.map(fromRow);
  }

  async findById(id: number): Promise<Book | null> {
    const [row] = await this.database.select<BookRow>(`${selectBooks} WHERE books.id = $1`, [id]);
    return row ? fromRow(row) : null;
  }

  async insert(book: Book, coverChange?: CoverChange): Promise<Book> {
    const saved = await this.write(null, book, coverChange);
    if (saved === null) throw new StorageError("SQLite did not return the inserted book.");
    return saved;
  }

  update(id: number, book: Book, coverChange?: CoverChange): Promise<Book | null> {
    return this.write(id, book, coverChange);
  }

  delete(id: number): Promise<boolean> {
    return this.deleteBook(id);
  }

  private async write(id: number | null, book: Book, coverChange?: CoverChange): Promise<Book | null> {
    try {
      const saved = await this.saveBook(id, book.details, coverChange);
      if (saved === null) return null;
      const { coverPath, ...identity } = saved;
      return Book.restore(identity, { ...book.details, coverPath });
    } catch (cause) {
      throw new StorageError("Could not save this book.", cause);
    }
  }
}
