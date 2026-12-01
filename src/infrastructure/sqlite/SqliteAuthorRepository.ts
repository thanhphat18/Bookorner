import type { AuthorProfile, AuthorRepository, AuthorSummary } from "../../application/ports/AuthorRepository";
import { Author } from "../../domain/entities/Author";
import { NotFoundError } from "../../domain/errors/NotFoundError";
import { ValidationError } from "../../domain/errors/ValidationError";
import type { Database } from "./Database";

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

export type MergeAuthorResult = "merged" | "missing" | "conflict";

export class SqliteAuthorRepository implements AuthorRepository {
  constructor(
    private readonly database: Pick<Database, "select" | "execute">,
    private readonly mergeAuthors: (sourceId: number, targetId: number) => Promise<MergeAuthorResult>,
  ) {}

  async list(): Promise<readonly AuthorSummary[]> {
    const rows = await this.database.select<AuthorRow & { book_count: number }>(
      `SELECT authors.*, COUNT(book_authors.book_id) AS book_count
       FROM authors LEFT JOIN book_authors ON book_authors.author_id = authors.id
       GROUP BY authors.id ORDER BY name COLLATE NOCASE, authors.id`,
    );
    return rows.map((row) => ({ author: hydrate(row), bookCount: row.book_count }));
  }

  async findById(id: number): Promise<AuthorProfile | null> {
    const rows = await this.database.select<AuthorRow & { book_id: number | null; title: string | null }>(
      `SELECT authors.*, books.id AS book_id, books.title
       FROM authors LEFT JOIN book_authors ON book_authors.author_id = authors.id
       LEFT JOIN books ON books.id = book_authors.book_id
       WHERE authors.id = ?1 ORDER BY books.title COLLATE NOCASE, books.id`,
      [id],
    );
    if (!rows[0]) return null;
    return {
      author: hydrate(rows[0]),
      books: rows.flatMap(({ book_id, title }) =>
        book_id !== null && title !== null ? [{ id: book_id, title }] : []),
    };
  }

  async update(author: Author): Promise<void> {
    const result = await this.database.execute(
      `UPDATE authors SET name = ?2, bio = ?3, born_year = ?4, died_year = ?5, nationality = ?6
       WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM authors WHERE id <> ?1 AND name = ?2)`,
      [author.id, author.name, author.bio, author.bornYear, author.diedYear, author.nationality],
    );
    if (result.rowsAffected) return;
    if (!(await this.findById(author.id))) throw new NotFoundError("This author could not be found.");
    throw new ValidationError("That author name is already in use. Use Merge duplicate to combine the authors.");
  }

  async merge(sourceId: number, targetId: number): Promise<void> {
    const result = await this.mergeAuthors(sourceId, targetId);
    if (result === "missing") throw new NotFoundError("One of these authors could not be found.");
    if (result === "conflict") {
      throw new ValidationError("The profiles have conflicting details or life dates. Reconcile those details before merging.");
    }
  }
}
