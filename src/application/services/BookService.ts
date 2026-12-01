import { Book, type BookInput } from "../../domain/entities/Book";
import { NotFoundError } from "../../domain/errors/NotFoundError";
import type { BookRepository } from "../ports/BookRepository";

export class BookService {
  constructor(private readonly books: BookRepository) {}

  list(): Promise<readonly Book[]> {
    return this.books.list();
  }

  async get(id: number): Promise<Book> {
    const book = await this.books.findById(id);
    if (book === null) throw new NotFoundError("This book could not be found.");
    return book;
  }

  async create(input: BookInput): Promise<Book> {
    return this.books.insert(Book.create(input));
  }

  async update(id: number, changes: BookInput): Promise<Book> {
    const book = await this.get(id);
    const updated = await this.books.update(id, book.revise(changes));
    if (updated === null) throw new NotFoundError("This book could not be found.");
    return updated;
  }

  async delete(id: number): Promise<void> {
    if (!(await this.books.delete(id))) throw new NotFoundError("This book could not be found.");
  }
}
