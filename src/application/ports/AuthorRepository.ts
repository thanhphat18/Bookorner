import type { Author } from "../../domain/entities/Author";

export interface AuthorSummary {
  readonly author: Author;
  readonly bookCount: number;
}

export interface AuthorProfile {
  readonly author: Author;
  readonly books: readonly { readonly id: number; readonly title: string }[];
}

export interface AuthorRepository {
  list(): Promise<readonly AuthorSummary[]>;
  findById(id: number): Promise<AuthorProfile | null>;
  update(author: Author): Promise<void>;
  merge(sourceId: number, targetId: number): Promise<void>;
}
