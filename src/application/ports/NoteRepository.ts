import type { Note } from "../../domain/entities/Note";

export interface NoteRepository {
  listByBookId(bookId: number): Promise<readonly Note[]>;
}
