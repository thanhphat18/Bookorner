import type { AuthorBook, AuthorChange, AuthorProfile, AuthorRepository, AuthorSummary } from "../../application/ports/AuthorRepository";
import { Author } from "../../domain/entities/Author";
import { NotFoundError } from "../../domain/errors/NotFoundError";
import { ValidationError } from "../../domain/errors/ValidationError";
import type { Database } from "./Database";
import readProfile from "./author-queries/profile.sql?raw";

interface AuthorRow {
  readonly id: number;
  readonly name: string;
  readonly bio: string | null;
  readonly born_year: number | null;
  readonly died_year: number | null;
  readonly nationality: string | null;
}

function hydrate(row: AuthorRow): Author {
  return new Author(row.id, row.name, row.bio, row.born_year, row.died_year, row.nationality);
}

export type AuthorChangeResult = "saved" | "stale" | "invalid_dates";

export class SqliteAuthorRepository implements AuthorRepository {
  constructor(
    private readonly database: Pick<Database, "select" | "execute">,
    private readonly changeAuthor: (change: AuthorChange) => Promise<AuthorChangeResult>,
  ) {}

  async list(): Promise<readonly AuthorSummary[]> {
    const rows = await this.database.select<AuthorRow & { book_count: number; titles: string }>(
      `SELECT authors.*, COUNT(book_authors.book_id) AS book_count,
         (SELECT json_group_array(title) FROM (
            SELECT books.title FROM book_authors JOIN books ON books.id = book_authors.book_id
            WHERE book_authors.author_id = authors.id ORDER BY books.title COLLATE NOCASE, books.id LIMIT 3
         )) AS titles
       FROM authors LEFT JOIN book_authors ON book_authors.author_id = authors.id
       GROUP BY authors.id ORDER BY name COLLATE NOCASE, authors.id`,
    );
    return rows.map((row) => ({
      author: hydrate(row),
      bookCount: row.book_count,
      exampleBooks: JSON.parse(row.titles),
    }));
  }

  async findById(id: number): Promise<AuthorProfile | null> {
    const [row] = await this.database.select<AuthorRow & { books_json: string }>(readProfile, [id]);
    if (!row) return null;
    const books: AuthorBook[] = JSON.parse(row.books_json);
    const revision = JSON.stringify([row.name, row.bio, row.nationality, row.born_year, row.died_year, books]);
    return { author: hydrate(row), books, revision };
  }

  async update(author: Author): Promise<void> {
    const result = await this.database.execute(
      `UPDATE authors SET name = ?2, bio = ?3, born_year = ?4, died_year = ?5, nationality = ?6 WHERE id = ?1`,
      [author.id, author.name, author.bio, author.bornYear, author.diedYear, author.nationality],
    );
    if (!result.rowsAffected) throw new NotFoundError("This author could not be found.");
  }

  async apply(change: AuthorChange): Promise<void> {
    const result = await this.changeAuthor(change);
    if (result === "stale") throw new ValidationError("The authors or their book links changed. Open a fresh preview before confirming.");
    if (result === "invalid_dates") throw new ValidationError("Choose a death year on or after the birth year.");
  }
}
