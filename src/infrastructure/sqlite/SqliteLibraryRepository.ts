import type { LibraryBook, LibraryFacetOptions, LibraryQuery, LibraryRepository } from "../../application/ports/LibraryRepository";
import type { Database } from "./Database";
import { libraryQuery } from "./libraryQuery";

interface LibraryRow {
  readonly id: number;
  readonly title: string;
  readonly status: LibraryBook["status"];
  readonly cover_path: string | null;
  readonly rating: number | null;
  readonly current_page: number | null;
  readonly page_count: number | null;
  readonly author_name: string | null;
  readonly snippet?: string;
}

type GroupedBook = Omit<LibraryBook, "authorNames"> & { readonly authorNames: string[] };

export class SqliteLibraryRepository implements LibraryRepository {
  constructor(private readonly database: Pick<Database, "select">) {}

  async list(query?: LibraryQuery): Promise<readonly LibraryBook[]> {
    const { sql, parameters } = libraryQuery(query);
    const rows = await this.database.select<LibraryRow>(sql, parameters);

    const books = new Map<number, GroupedBook>();
    for (const row of rows) {
      let book = books.get(row.id);
      if (!book) {
        book = {
          id: row.id,
          title: row.title,
          status: row.status,
          rating: row.rating,
          currentPage: row.current_page,
          pageCount: row.page_count,
          coverPath: row.cover_path,
          authorNames: [],
          ...(row.snippet === undefined ? {} : { snippet: row.snippet }),
        };
        books.set(row.id, book);
      }

      if (row.author_name !== null) book.authorNames.push(row.author_name);
    }

    return [...books.values()];
  }

  async facetOptions(): Promise<LibraryFacetOptions> {
    const rows = await this.database.select<{ kind: "genre" | "tag" | "composedYear"; value: number; label: string | null }>(
      `SELECT tags.kind AS kind, tags.id AS value, tags.name AS label FROM tags
       UNION ALL
       SELECT DISTINCT 'composedYear', composed_year, NULL FROM books WHERE composed_year IS NOT NULL
       ORDER BY kind, label COLLATE NOCASE, value DESC`,
    );
    const genre = [];
    const tag = [];
    const composedYear = [];
    for (const { kind, value, label } of rows) {
      if (kind === "composedYear") composedYear.push(value);
      if (kind === "genre" && label !== null) genre.push({ id: value, label });
      if (kind === "tag" && label !== null) tag.push({ id: value, label });
    }
    return { genre, tag, composedYear };
  }
}
