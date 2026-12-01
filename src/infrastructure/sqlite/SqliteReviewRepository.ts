import type { ReviewBook, ReviewDraft, ReviewRepository } from "../../application/ports/ReviewRepository";
import type { Database } from "./Database";

export class SqliteReviewRepository implements ReviewRepository {
  constructor(private readonly database: Database) {}

  async save(book: ReviewBook, draft: ReviewDraft): Promise<boolean> {
    const result = await this.database.execute(
      "UPDATE books SET review = $1, key_takeaway = $2, rating = $3, updated_at = datetime('now') WHERE id = $4 AND created_at = $5",
      [draft.text || null, draft.keyTakeaway || null, draft.rating, book.id, book.createdAt],
    );
    return result.rowsAffected === 1;
  }
}
