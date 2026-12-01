import type { BookIdentity } from "../../domain/entities/Book";

export type ReviewBook = Pick<BookIdentity, "id" | "createdAt">;

export interface ReviewDraft {
  readonly text: string;
  readonly keyTakeaway: string;
  readonly rating: number | null;
}

export interface ReviewRepository {
  save(book: ReviewBook, draft: ReviewDraft): Promise<boolean>;
}

export interface ReviewDraftStorage {
  read(book: ReviewBook): ReviewDraft | null;
  write(book: ReviewBook, draft: ReviewDraft): void;
  clear(book: ReviewBook): void;
}
