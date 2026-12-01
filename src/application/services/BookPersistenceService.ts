import { ValidationError } from "../../domain/errors/ValidationError";
import type { BookRecord, BookRepository } from "../ports/BookRepository";

export class BookPersistenceService {
  constructor(private readonly books: BookRepository) {}

  async save(title: string): Promise<BookRecord> {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      throw new ValidationError("Enter a book title.");
    }

    return this.books.insert(trimmedTitle);
  }

  list(): Promise<BookRecord[]> {
    return this.books.list();
  }
}
