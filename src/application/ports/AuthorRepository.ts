import type { Author } from "../../domain/entities/Author";
import type { AuthorDetails } from "../../domain/entities/AuthorSelection";

export interface AuthorSummary {
  readonly author: Author;
  readonly bookCount: number;
  readonly exampleBooks: readonly string[];
}

export interface AuthorBook {
  readonly id: number;
  readonly title: string;
  readonly authorCount: number;
}

export interface AuthorProfile {
  readonly author: Author;
  readonly books: readonly AuthorBook[];
  readonly revision: string;
}

export interface AuthorRevision {
  readonly id: number;
  readonly revision: string;
}

export const authorProfileFields = ["name", "bio", "nationality", "bornYear", "diedYear"] as const;
export type AuthorProfileField = (typeof authorProfileFields)[number];
export type AuthorProfileChoices = Readonly<Record<keyof AuthorDetails, "source" | "target">>;

export type AuthorChange =
  | { readonly kind: "merge"; readonly source: AuthorRevision; readonly target: AuthorRevision; readonly choices: AuthorProfileChoices }
  | { readonly kind: "delete"; readonly source: AuthorRevision; readonly target: AuthorRevision | null };

export interface AuthorRepository {
  list(): Promise<readonly AuthorSummary[]>;
  findById(id: number): Promise<AuthorProfile | null>;
  update(author: Author): Promise<void>;
  apply(change: AuthorChange): Promise<void>;
}
