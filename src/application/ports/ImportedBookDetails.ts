import type { BookInput } from "../../domain/entities/Book";
import type { NoteInput } from "../../domain/entities/Note";

export interface ConfirmedBookLink {
  readonly targetId: number;
  readonly relation: string | null;
}

export interface ImportedBookDetails {
  readonly genres: readonly string[];
  readonly tags: readonly string[];
  readonly notes: readonly NoteInput[];
  readonly links: readonly ConfirmedBookLink[];
}

export interface ReviewedImport extends ImportedBookDetails {
  readonly key: number;
  readonly book: BookInput;
  readonly acknowledgements: readonly string[];
}

export interface ImportDuplicate {
  readonly token: string;
  readonly bookId: number | null;
  readonly entryKey: number | null;
  readonly title: string;
  readonly authors: readonly string[];
  readonly editionYear: number | null;
  readonly language: string | null;
  readonly publisher: string | null;
  readonly reason: "ISBN" | "title and authors" | "title only";
}

export interface ImportReview {
  readonly key: number;
  readonly warnings: readonly ImportDuplicate[];
  readonly errors: readonly string[];
}

export type ImportResult =
  | { readonly kind: "review"; readonly entries: readonly ImportReview[] }
  | { readonly kind: "rejected"; readonly message: string }
  | { readonly kind: "saved"; readonly created: number; readonly skipped: number };
