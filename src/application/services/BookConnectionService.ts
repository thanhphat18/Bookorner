import { ValidationError } from "../../domain/errors/ValidationError";
import type { BookConnectionRepository } from "../ports/BookConnectionRepository";

export class BookConnectionService {
  private revision = 0;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly connections: BookConnectionRepository) {}

  // Related Books and Read Next subscribe to committed changes and re-query their own views.
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  getRevision = (): number => this.revision;

  bookDeleted(): void {
    this.notify();
  }

  listRelated(bookId: number) {
    return this.connections.listRelated(bookId);
  }

  listCandidates(bookId: number) {
    return this.connections.listCandidates(bookId);
  }

  listReadNext() {
    return this.connections.listReadNext();
  }

  async add(bookId: number, relatedBookId: number, label: string): Promise<void> {
    const relationship = label.trim();
    if (bookId === relatedBookId) throw new ValidationError("Choose a different book.");
    if (!relationship) throw new ValidationError("Enter a relationship label.");
    if (!(await this.connections.add(bookId, relatedBookId, relationship))) {
      throw new ValidationError("These books are already linked.");
    }
    this.notify();
  }

  async remove(sourceId: number, targetId: number): Promise<void> {
    if (await this.connections.remove(sourceId, targetId)) this.notify();
  }

  private notify(): void {
    this.revision++;
    for (const listener of this.listeners) listener();
  }
}
