import { Book, type BookInput } from "../../domain/entities/Book";
import { Note } from "../../domain/entities/Note";
import type { BookImportAdapter } from "../adapters/BookImportAdapter";
import type { BookImportRepository } from "../ports/BookImportRepository";
import type { CoverChange } from "../ports/CoverStorage";
import type { ImportedBookDetails } from "../ports/ImportedBookDetails";

export class BookImportService {
  constructor(
    private readonly adapter: BookImportAdapter,
    private readonly books: BookImportRepository,
  ) {}

  preview(paste: string) {
    return this.adapter.parse(paste);
  }

  async save(
    input: BookInput, extras: ImportedBookDetails, cover: CoverChange | undefined,
    acknowledgedIds: readonly number[] = [],
  ) {
    // Use the same factory as manual Add Book so the edited fields follow the same domain rules.
    const book = Book.create(input);
    const authorNames = new Set(book.details.authorNames);
    const details = {
      ...extras,
      authors: extras.authors.filter(({ name }) => authorNames.has(name)),
      notes: extras.notes.map((note) => Note.validate(note)),
    };
    return this.books.insertImported(book, details, cover, acknowledgedIds);
  }
}
