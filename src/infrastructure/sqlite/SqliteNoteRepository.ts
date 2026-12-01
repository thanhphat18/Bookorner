import type { NoteRepository } from "../../application/ports/NoteRepository";
import { Note, type NoteInput, type NoteKind } from "../../domain/entities/Note";
import { StorageError } from "../../domain/errors/StorageError";
import type { Database } from "./Database";

interface NoteRow {
  readonly id: number;
  readonly book_id: number;
  readonly content: string;
  readonly kind: NoteKind;
  readonly page: number | null;
  readonly created_at: string;
}

export class SqliteNoteRepository implements NoteRepository {
  constructor(private readonly database: Pick<Database, "select" | "execute">) {}

  async listByBookId(bookId: number): Promise<readonly Note[]> {
    const rows = await this.database.select<NoteRow>(
      "SELECT id, book_id, content, kind, page, created_at FROM notes WHERE book_id = $1 ORDER BY created_at DESC, id DESC",
      [bookId],
    );
    return rows.map((row) => Note.restore(row.id, row.book_id, row.created_at, row));
  }

  async insert(bookId: number, createdAt: string, input: NoteInput): Promise<Note> {
    const { lastInsertId } = await this.database.execute(
      "INSERT INTO notes (book_id, kind, content, page, created_at) VALUES ($1, $2, $3, $4, $5)",
      [bookId, input.kind, input.content, input.page, createdAt],
    );
    if (typeof lastInsertId !== "number") throw new StorageError("SQLite did not return the inserted note.");
    return Note.restore(lastInsertId, bookId, createdAt, input);
  }

  async update(note: Note): Promise<boolean> {
    const result = await this.database.execute(
      "UPDATE notes SET kind = $1, content = $2, page = $3 WHERE book_id = $4 AND id = $5",
      [note.kind, note.content, note.page?.value ?? null, note.bookId, note.id],
    );
    return result.rowsAffected > 0;
  }

  async delete(bookId: number, noteId: number): Promise<boolean> {
    const result = await this.database.execute("DELETE FROM notes WHERE book_id = $1 AND id = $2", [bookId, noteId]);
    return result.rowsAffected > 0;
  }
}
