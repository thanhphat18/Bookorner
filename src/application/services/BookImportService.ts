import { Book } from "../../domain/entities/Book";
import { Note } from "../../domain/entities/Note";
import { ValidationError } from "../../domain/errors/ValidationError";
import { maxImportBooks } from "../../lib/bookImportSchema";
import type { BookImportAdapter } from "../adapters/BookImportAdapter";
import type { BookImportRepository, ImportBatchPayload } from "../ports/BookImportRepository";
import type { ReviewedImport } from "../ports/ImportedBookDetails";

const pendingImportKey = "bookorner.ai-import.pending-request";

export class BookImportService {
  constructor(
    private readonly adapter: BookImportAdapter,
    private readonly books: BookImportRepository,
    private readonly storage?: () => Pick<Storage, "getItem" | "setItem" | "removeItem">,
  ) {}

  pendingRequest(): string | null {
    return this.storage?.().getItem(pendingImportKey) ?? null;
  }

  async recover(requestId: string) {
    const receipt = await this.books.importReceipt(requestId);
    if (this.pendingRequest() === requestId) this.storage?.().removeItem(pendingImportKey);
    return receipt;
  }

  preview(paste: string) {
    return this.adapter.parse(paste);
  }

  revalidate(key: number, version: 1 | 2, source: string) {
    return this.adapter.validate(key, version, source);
  }

  review(entries: readonly ReviewedImport[]) {
    return this.books.reviewImport(this.payload(entries));
  }

  prepare(entries: readonly ReviewedImport[], skipped: number) {
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
    return { id, payload: this.payload(entries, skipped) };
  }

  async save(request: { readonly id: string; readonly payload: ImportBatchPayload }) {
    this.storage?.().setItem(pendingImportKey, request.id);
    const result = await this.books.saveImport(request.id, request.payload);
    if (this.pendingRequest() === request.id) this.storage?.().removeItem(pendingImportKey);
    return result;
  }

  private payload(entries: readonly ReviewedImport[], skipped = 0): ImportBatchPayload {
    if (!entries.length || entries.length + skipped > maxImportBooks) throw new ValidationError("Select between 1 and 50 books.");
    return {
      skipped,
      entries: entries.map((entry) => ({
        ...entry,
        book: Book.create(entry.book).details,
        notes: entry.notes.map((note) => Note.validate(note)),
      })),
    };
  }
}
