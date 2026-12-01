import type { Note, NoteInput } from "../../domain/entities/Note";

export interface NoteRepository {
  listByBookId(bookId: number): Promise<readonly Note[]>;
  insert(bookId: number, createdAt: string, input: NoteInput): Promise<Note>;
  update(note: Note): Promise<boolean>;
  delete(bookId: number, noteId: number): Promise<boolean>;
}
