import type { NoteInput } from "../../domain/entities/Note";

export interface ImportedBookDetails {
  readonly genres: readonly string[];
  readonly tags: readonly string[];
  readonly notes: readonly NoteInput[];
}

export interface ImportDuplicate {
  readonly id: number;
  readonly title: string;
  readonly authors: readonly string[];
  readonly reason: "ISBN" | "title and author";
}

export type ImportResult =
  | { readonly kind: "duplicates"; readonly matches: readonly ImportDuplicate[] }
  | { readonly kind: "saved" };
