import type { AuthorRepository } from "../../application/ports/AuthorRepository";
import { Author } from "../../domain/entities/Author";
import type { Database } from "./Database";

interface AuthorRow {
  readonly id: number;
  readonly name: string;
  readonly bio: string | null;
  readonly born_year: number | null;
  readonly died_year: number | null;
  readonly nationality: string | null;
}

export class SqliteAuthorRepository implements AuthorRepository {
  constructor(private readonly database: Pick<Database, "select">) {}

  async list(): Promise<readonly Author[]> {
    const rows = await this.database.select<AuthorRow>(
      "SELECT id, name, bio, born_year, died_year, nationality FROM authors ORDER BY name COLLATE NOCASE, id",
    );
    return rows.map((row) => new Author(
      row.id, row.name, row.bio, row.born_year, row.died_year, row.nationality,
    ));
  }
}
