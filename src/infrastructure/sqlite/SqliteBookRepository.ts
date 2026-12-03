import type { BookImportRepository, ImportBatchPayload } from "../../application/ports/BookImportRepository";
import type { ImportResult, ImportReview } from "../../application/ports/ImportedBookDetails";
import type { CoverChange } from "../../application/ports/CoverStorage";
import type { BookRepository } from "../../application/ports/BookRepository";
import { Book, type BookDetails, type BookIdentity } from "../../domain/entities/Book";
import { StorageError } from "../../domain/errors/StorageError";
import type { Database } from "./Database";

type BookRow = BookIdentity & Omit<BookDetails, "authorNames" | "authorSelections" | "editionYearConfirmed"> & {
  authorsJson: string;
  editionYearConfirmed: number;
};
type SavedBook = BookIdentity & Pick<BookDetails, "coverPath"> & {
  readonly authors: readonly { readonly id: number; readonly name: string }[];
};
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
       books.composed_year AS "composedYear",
       books.edition_year_confirmed AS "editionYearConfirmed",
       CASE WHEN books.page_count > 0 THEN books.page_count END AS "pageCount",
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
       (SELECT json_group_array(json_object('id', id, 'name', name)) FROM (
           SELECT authors.id, authors.name FROM book_authors
           JOIN authors ON authors.id = book_authors.author_id
           WHERE book_authors.book_id = books.id
           ORDER BY authors.name COLLATE NOCASE, authors.id
       )) AS "authorsJson"
FROM books
`;

function fromRow(row: BookRow): Book {
  const { id, createdAt, updatedAt, authorsJson, ...details } = row;
  try {
    const authors: { id: number; name: string }[] = JSON.parse(authorsJson);
    if (!Array.isArray(authors) || !authors.every(({ id, name }) => Number.isSafeInteger(id) && typeof name === "string")) {
      throw new Error("Invalid stored authors.");
    }
    return Book.restore({ id, createdAt, updatedAt }, {
      ...details, authorNames: authors.map(({ name }) => name), editionYearConfirmed: details.editionYearConfirmed === 1,
      authorSelections: authors.map(({ id }) => ({ kind: "existing", id })),
    });
  } catch (cause) {
    throw new StorageError("Could not read the saved book details.", cause);
  }
}

export class SqliteBookRepository implements BookRepository, BookImportRepository {
  constructor(
    private readonly database: Pick<Database, "select">,
    private readonly saveBook: SaveBook,
    private readonly deleteBook: DeleteBook,
    private readonly importCommands: {
      readonly receipt: (requestId: string) => Promise<Extract<ImportResult, { kind: "saved" }> | null>;
      readonly review: (payload: ImportBatchPayload) => Promise<readonly ImportReview[]>;
      readonly save: (requestId: string, payload: ImportBatchPayload) => Promise<ImportResult>;
    },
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

  importReceipt(requestId: string): Promise<Extract<ImportResult, { kind: "saved" }> | null> {
    return this.importCommands.receipt(requestId);
  }

  reviewImport(payload: ImportBatchPayload): Promise<readonly ImportReview[]> {
    return this.importCommands.review(payload);
  }

  saveImport(requestId: string, payload: ImportBatchPayload): Promise<ImportResult> {
    return this.importCommands.save(requestId, payload);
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
      const { coverPath, authors, ...identity } = saved;
      return Book.restore(identity, {
        ...book.details, coverPath, authorNames: authors.map(({ name }) => name),
        authorSelections: authors.map(({ id }) => ({ kind: "existing", id })),
      });
    } catch (cause) {
      throw new StorageError("Could not save this book.", cause);
    }
  }
}
