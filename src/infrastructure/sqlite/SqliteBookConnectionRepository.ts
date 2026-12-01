import type {
  BookConnectionRepository, BookReference, ReadNextBook, RelatedBook,
} from "../../application/ports/BookConnectionRepository";
import type { Database } from "./Database";

const neighbors = `
  SELECT book_id AS sourceId, related_book_id AS targetId, related_book_id AS neighbor, relation AS label
  FROM book_links WHERE book_id = ?1
  UNION ALL
  SELECT book_id, related_book_id, book_id, relation
  FROM book_links WHERE related_book_id = ?1 AND book_id <> ?1`;

export class SqliteBookConnectionRepository implements BookConnectionRepository {
  constructor(private readonly database: Pick<Database, "select" | "execute">) {}

  listRelated(bookId: number): Promise<RelatedBook[]> {
    return this.database.select<RelatedBook>(
      `WITH neighbors AS (${neighbors})
       SELECT books.id, books.title, neighbors.sourceId, neighbors.targetId, neighbors.label
       FROM neighbors JOIN books ON books.id = neighbors.neighbor
       ORDER BY books.title COLLATE NOCASE, books.id, neighbors.sourceId`,
      [bookId],
    );
  }

  listCandidates(bookId: number): Promise<BookReference[]> {
    return this.database.select<BookReference>(
      `WITH neighbors AS (${neighbors})
       SELECT id, title FROM books
       WHERE id <> ?1 AND id NOT IN (SELECT neighbor FROM neighbors)
       ORDER BY title COLLATE NOCASE, id`,
      [bookId],
    );
  }

  listReadNext(): Promise<ReadNextBook[]> {
    return this.database.select<ReadNextBook>(
      `WITH neighbors(book_id, related_id) AS (
         SELECT book_id, related_book_id FROM book_links
         UNION ALL
         SELECT related_book_id, book_id FROM book_links
       )
       SELECT candidate.id, candidate.title, COUNT(DISTINCT finished.id) AS finishedCount
       FROM neighbors
       JOIN books AS finished ON finished.id = neighbors.book_id AND finished.status = 'finished'
       JOIN books AS candidate ON candidate.id = neighbors.related_id AND candidate.status = 'want_to_read'
       GROUP BY candidate.id
       ORDER BY finishedCount DESC, candidate.title COLLATE NOCASE, candidate.id`,
    );
  }

  async add(bookId: number, relatedBookId: number, label: string): Promise<boolean> {
    const [source, target] = bookId < relatedBookId ? [bookId, relatedBookId] : [relatedBookId, bookId];
    const result = await this.database.execute(
      `INSERT INTO book_links (book_id, related_book_id, relation)
       SELECT ?1, ?2, ?3 WHERE ?1 <> ?2 AND NOT EXISTS (
         SELECT 1 FROM book_links
         WHERE (book_id = ?1 AND related_book_id = ?2)
            OR (book_id = ?2 AND related_book_id = ?1)
       )`,
      [source, target, label],
    );
    return result.rowsAffected > 0;
  }

  async remove(sourceId: number, targetId: number): Promise<boolean> {
    const result = await this.database.execute(
      "DELETE FROM book_links WHERE book_id = ?1 AND related_book_id = ?2",
      [sourceId, targetId],
    );
    return result.rowsAffected > 0;
  }
}
