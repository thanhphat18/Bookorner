import type { ReadingStatsBook, ReadingStatsRepository } from "../../application/ports/ReadingStatsRepository";
import type { Database } from "./Database";

interface StatsRow {
  status: string;
  finished_on: string | null;
  page_count: number | null;
  rating: number | null;
  authors: string;
  genres: string;
}

export class SqliteReadingStatsRepository implements ReadingStatsRepository {
  constructor(private readonly database: Pick<Database, "select">) {}

  async listBooks(): Promise<ReadingStatsBook[]> {
    const rows = await this.database.select<StatsRow>(`
      SELECT b.status, b.finished_on, b.page_count, b.rating,
        (SELECT json_group_array(a.name)
         FROM book_authors ba JOIN authors a ON a.id = ba.author_id
         WHERE ba.book_id = b.id) AS authors,
        (SELECT json_group_array(t.name)
         FROM book_tags bt JOIN tags t ON t.id = bt.tag_id
         WHERE bt.book_id = b.id AND t.kind = 'genre') AS genres
      FROM books b
      WHERE b.status = 'finished' OR b.rating IS NOT NULL
    `);
    return rows.map((row) => ({
      finished: row.status === "finished",
      finishedOn: row.finished_on,
      pages: row.page_count,
      rating: row.rating,
      authors: JSON.parse(row.authors),
      genres: JSON.parse(row.genres),
    }));
  }
}
