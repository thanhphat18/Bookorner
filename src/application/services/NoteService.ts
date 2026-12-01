import { Note, type NoteInput } from "../../domain/entities/Note";
import { NotFoundError } from "../../domain/errors/NotFoundError";
import type { NoteRepository } from "../ports/NoteRepository";

export class NoteService {
  constructor(private readonly notes: NoteRepository) {}

  list(bookId: number): Promise<readonly Note[]> {
    return this.notes.listByBookId(bookId);
  }

  async create(bookId: number, input: NoteInput): Promise<Note> {
    const createdAt = new Date().toISOString().slice(0, 19).replace("T", " ");
    return this.notes.insert(bookId, createdAt, Note.validate(input));
  }

  async update(original: Note, input: NoteInput): Promise<Note> {
    const note = Note.restore(original.id, original.bookId, original.createdAt, input);
    if (!(await this.notes.update(note))) throw new NotFoundError("This note could not be found.");
    return note;
  }

  async delete(bookId: number, noteId: number): Promise<void> {
    if (!(await this.notes.delete(bookId, noteId))) throw new NotFoundError("This note could not be found.");
  }
}
