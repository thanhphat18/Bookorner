import type { Book } from "../../domain/entities/Book";

export interface BookRepository {
  list(): Promise<readonly Book[]>;
  findById(id: number): Promise<Book | null>;
  insert(book: Book): Promise<Book>;
  update(id: number, book: Book): Promise<Book | null>;
  delete(id: number): Promise<boolean>;
}
