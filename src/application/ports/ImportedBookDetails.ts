import type { NoteInput } from "../../domain/entities/Note";

export interface ImportedAuthor {
  readonly name: string;
  readonly bio: string | null;
  readonly nationality: string | null;
  readonly bornYear: number | null;
  readonly diedYear: number | null;
}

export interface ImportedBookDetails {
  readonly authors: readonly ImportedAuthor[];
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
