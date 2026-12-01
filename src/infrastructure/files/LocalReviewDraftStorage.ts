import type { ReviewBook, ReviewDraft, ReviewDraftStorage } from "../../application/ports/ReviewRepository";
import { StorageError } from "../../domain/errors/StorageError";

export class LocalReviewDraftStorage implements ReviewDraftStorage {
  constructor(private readonly getStorage: () => Storage) {}

  read(book: ReviewBook): ReviewDraft | null {
    try {
      const value = this.getStorage().getItem(this.key(book));
      if (value === null) return null;
      const draft: Partial<ReviewDraft> | null = JSON.parse(value);
      if (typeof draft?.text === "string" && typeof draft.keyTakeaway === "string" &&
          (draft.rating === null || (typeof draft.rating === "number" && Number.isInteger(draft.rating) &&
            draft.rating >= 1 && draft.rating <= 5))) {
        return { text: draft.text, keyTakeaway: draft.keyTakeaway, rating: draft.rating };
      }
      throw new Error("Invalid review draft.");
    } catch (cause) {
      throw new StorageError("Could not recover the review draft.", cause);
    }
  }

  write(book: ReviewBook, draft: ReviewDraft): void {
    try {
      this.getStorage().setItem(this.key(book), JSON.stringify(draft));
    } catch (cause) {
      throw new StorageError("Could not keep a recovery copy of this review.", cause);
    }
  }

  clear(book: ReviewBook): void {
    this.getStorage().removeItem(this.key(book));
  }

  private key(book: ReviewBook): string {
    return `bookorner:review-draft:${book.id}:${book.createdAt}`;
  }
}
