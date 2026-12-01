import type { Book } from "../../domain/entities/Book";

import type { CoverChange } from "./CoverStorage";

export interface BookRepository {
  list(): Promise<readonly Book[]>;
  findById(id: number): Promise<Book | null>;
  insert(book: Book, coverChange?: CoverChange): Promise<Book>;
  update(id: number, book: Book, coverChange?: CoverChange): Promise<Book | null>;
  delete(id: number): Promise<boolean>;
}
