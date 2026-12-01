import type { ReviewBook, ReviewDraft, ReviewDraftStorage, ReviewRepository } from "../ports/ReviewRepository";
import { NotFoundError } from "../../domain/errors/NotFoundError";
import { Rating } from "../../domain/value-objects/Rating";

export class ReviewService {
  private readonly unsaved = new Map<string, ReviewDraft>();
  private readonly pending = new Map<number, Promise<ReviewDraft>>();

  constructor(private readonly repository: ReviewRepository, private readonly drafts: ReviewDraftStorage) {}

  recover(book: ReviewBook): ReviewDraft | null {
    return this.unsaved.get(this.draftKey(book)) ?? this.drafts.read(book);
  }

  remember(book: ReviewBook, draft: ReviewDraft): void {
    this.unsaved.set(this.draftKey(book), draft);
    this.drafts.write(book, draft);
  }

  async save(book: ReviewBook, draft: ReviewDraft): Promise<ReviewDraft> {
    if (draft.rating !== null) Rating.of(draft.rating);
    // Serialize saves per book, including across separate visits to its board.
    const previous = this.pending.get(book.id) ?? Promise.resolve();
    const save = previous.catch(() => undefined).then(async () => {
      const saved = { ...draft, keyTakeaway: draft.keyTakeaway.trim() };
      if (!await this.repository.save(book, saved)) throw new NotFoundError("This book no longer exists.");
      this.clearSavedDraft(book, draft);
      return saved;
    });
    this.pending.set(book.id, save);
    try {
      return await save;
    } finally {
      if (this.pending.get(book.id) === save) this.pending.delete(book.id);
    }
  }

  discard(book: ReviewBook): void {
    this.unsaved.delete(this.draftKey(book));
    try {
      this.drafts.clear(book);
    } catch {
      // Deleting a book has already committed independently of draft storage.
    }
  }

  private clearSavedDraft(book: ReviewBook, saved: ReviewDraft): void {
    try {
      const pending = this.recover(book);
      if (pending?.text === saved.text && pending.keyTakeaway === saved.keyTakeaway && pending.rating === saved.rating) {
        this.drafts.clear(book);
        this.unsaved.delete(this.draftKey(book));
      }
    } catch {
      // The review is committed even when the recovery copy cannot be removed.
    }
  }

  private draftKey(book: ReviewBook): string {
    return `${book.id}:${book.createdAt}`;
  }
}
