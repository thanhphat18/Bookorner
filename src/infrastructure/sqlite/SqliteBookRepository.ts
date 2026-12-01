import type { BookRecord, BookPersistenceRepository } from "../../application/ports/BookPersistenceRepository";
import { StorageError } from "../../domain/errors/StorageError";
import type { Database } from "./Database";

export class SqliteBookRepository implements BookPersistenceRepository {
  constructor(private readonly database: Pick<Database, "execute" | "select">) {}

  async insert(title: string): Promise<BookRecord> {
    const { lastInsertId } = await this.database.execute(
      "INSERT INTO books (title) VALUES ($1)",
      [title],
    );

    if (typeof lastInsertId !== "number") {
      throw new StorageError("SQLite did not return the inserted book ID.");
    }

    return { id: lastInsertId, title };
  }

  list(): Promise<BookRecord[]> {
    return this.database.select<BookRecord>("SELECT id, title FROM books ORDER BY id");
  }
}
