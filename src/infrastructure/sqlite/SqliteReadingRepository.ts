import type { ReadingActivity, ReadingBook, ReadingPosition, ReadingRepository, ReadingSession, StoredReadingTimer } from "../../application/ports/ReadingRepository";
import type { ReadingDay, ReadingTimer } from "../../domain/reading/timer";
import type { Database } from "./Database";

export class SqliteReadingRepository implements ReadingRepository {
  constructor(
    private readonly database: Pick<Database, "execute" | "select">,
    private readonly writePosition: (bookId: number, page: number) => Promise<void>,
    private readonly writeSession: (session: ReadingSession) => Promise<number | null>,
  ) {}

  listReading(): Promise<ReadingBook[]> {
    return this.database.select<ReadingBook>(`
      SELECT books.id, books.title, books.cover_path AS coverPath, books.page_count AS pageCount,
        reading_positions.current_page AS currentPage, reading_positions.last_opened_at AS lastOpenedAt
      FROM books LEFT JOIN reading_positions ON reading_positions.book_id = books.id
      WHERE books.status = 'reading'
      ORDER BY reading_positions.last_opened_at DESC, books.title COLLATE NOCASE, books.id
    `);
  }

  dailyTotals(from: string, to: string): Promise<ReadingDay[]> {
    return this.database.select<ReadingDay>(`
      SELECT activity_date AS date, SUM(focus_seconds) AS focusSeconds
      FROM reading_session_days WHERE activity_date BETWEEN $1 AND $2
      GROUP BY activity_date ORDER BY activity_date
    `, [from, to]);
  }

  activity(date: string): Promise<ReadingActivity[]> {
    return this.database.select<ReadingActivity>(`
      SELECT reading_sessions.id AS sessionId, books.id AS bookId, books.title,
        reading_session_days.focus_seconds AS focusSeconds,
        reading_sessions.start_page AS startPage, reading_sessions.end_page AS endPage
      FROM reading_session_days
      JOIN reading_sessions ON reading_sessions.id = reading_session_days.session_id
      JOIN books ON books.id = reading_sessions.book_id
      WHERE reading_session_days.activity_date = $1
      ORDER BY books.title COLLATE NOCASE, books.id, reading_sessions.started_at, reading_sessions.id
    `, [date]);
  }

  async open(bookId: number, openedAt: string): Promise<ReadingPosition> {
    await this.database.execute(`
      INSERT INTO reading_positions (book_id, last_opened_at) VALUES ($1, $2)
      ON CONFLICT(book_id) DO UPDATE SET last_opened_at =
        MAX(COALESCE(reading_positions.last_opened_at, excluded.last_opened_at), excluded.last_opened_at)
    `, [bookId, openedAt]);
    return this.position(bookId);
  }

  async position(bookId: number): Promise<ReadingPosition> {
    const [position] = await this.database.select<ReadingPosition>(`
      SELECT current_page AS currentPage, last_opened_at AS lastOpenedAt
      FROM reading_positions WHERE book_id = $1
    `, [bookId]);
    return position ?? { currentPage: null, lastOpenedAt: null };
  }

  async timer(): Promise<StoredReadingTimer | null> {
    const [row] = await this.database.select<{ draft: string; title: string }>(`
      SELECT reading_timer.draft, books.title
      FROM reading_timer JOIN books ON books.id = reading_timer.book_id WHERE slot = 1
    `);
    if (!row) return null;
    return { timer: JSON.parse(row.draft) as ReadingTimer, title: row.title, serialized: row.draft };
  }

  async changeTimer(previous: StoredReadingTimer | null, next: ReadingTimer | null): Promise<boolean> {
    if (!next && !previous) return true;
    const result = next
      ? previous
        ? await this.database.execute("UPDATE reading_timer SET draft = $1 WHERE slot = 1 AND draft = $2",
          [JSON.stringify(next), previous.serialized])
        : await this.database.execute("INSERT INTO reading_timer (slot, book_id, draft) VALUES (1, $1, $2) ON CONFLICT(slot) DO NOTHING",
          [next.bookId, JSON.stringify(next)])
      : await this.database.execute("DELETE FROM reading_timer WHERE slot = 1 AND draft = $1", [previous?.serialized]);
    return result.rowsAffected > 0;
  }

  saveSession(session: ReadingSession): Promise<number | null> {
    return this.writeSession(session);
  }

  savePosition(bookId: number, page: number): Promise<void> {
    return this.writePosition(bookId, page);
  }
}
