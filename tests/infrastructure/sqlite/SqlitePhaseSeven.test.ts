import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { expect, test } from "vitest";
import type { LibraryBook } from "../../../src/application/ports/LibraryRepository";
import { libraryPageWindow } from "../../../src/application/services/libraryPagination";
import { LibraryService } from "../../../src/application/services/LibraryService";
import type { LibrarySortKey } from "../../../src/application/strategies/LibrarySort";
import { InvertedIndex } from "../../../src/domain/structures/InvertedIndex";
import { mergeSort, quickSort } from "../../../src/domain/structures/sorting";
import type { Database } from "../../../src/infrastructure/sqlite/Database";
import { SqliteLibraryRepository } from "../../../src/infrastructure/sqlite/SqliteLibraryRepository";
import { libraryQuery } from "../../../src/infrastructure/sqlite/libraryQuery";
import initialSchema from "../../../src/infrastructure/sqlite/migrations/001_initial_schema.sql?raw";
import searchMigration from "../../../src/infrastructure/sqlite/migrations/002_book_search.sql?raw";
import readingMigration from "../../../src/infrastructure/sqlite/migrations/003_reading_mode.sql?raw";
import bookYearsMigration from "../../../src/infrastructure/sqlite/migrations/004_book_years.sql?raw";

function repository(db: DatabaseSync) {
  const select: Database["select"] = async <Row>(sql: string, parameters: unknown[] = []) =>
    db.prepare(sql).all(...parameters as SQLInputValue[]) as Row[];
  return new SqliteLibraryRepository({ select });
}

function ids(books: readonly LibraryBook[]): number[] {
  return books.map(({ id }) => id);
}

test("migration backfills all six fields and synchronizes edits, moves, cascades and rollbacks", async () => {
  const directory = mkdtempSync(join(tmpdir(), "bookorner-search-test-"));
  try {
    const source = new DatabaseSync(join(directory, "original.db"));
    const copyPath = join(directory, "upgrade-copy.db");
    try {
      source.exec(initialSchema);
      source.exec(`
        INSERT INTO books(id, title, summary, context, review)
        VALUES (1, 'Héliotrope', 'archipelago', 'colonial', 'illuminating'), (2, 'Other', NULL, NULL, NULL);
        INSERT INTO authors(id, name) VALUES (1, 'Nguyễn'), (2, 'Second Writer');
        INSERT OR IGNORE INTO book_authors VALUES (1, 1), (2, 1);
        INSERT INTO notes(id, book_id, kind, content) VALUES (7, 1, 'quote', 'sundial <em>markup</em>');
      `);
      source.prepare("VACUUM INTO ?").run(copyPath);
    } finally {
      source.close();
    }

    const db = new DatabaseSync(copyPath);
    try {
      db.exec(`BEGIN; ${searchMigration} ${readingMigration} COMMIT;`);
      const library = repository(db);
      const lookup = async (search: string) => ids(await library.list({ search }));
      for (const term of ["heliot", "archipel", "colonial", "illuminating", "sundial", "archipelago sundial"]) {
        expect(await lookup(term)).toEqual([1]);
      }
      expect(await lookup("nguye\u0302")).toEqual([1, 2]);
      expect(await lookup('"sundial"*')).toEqual([1]);
      expect(await lookup("OR")).toEqual([]);
      expect((await library.list({ search: "sundial" }))[0].snippet).toContain("\x01sundial\x02 <em>markup</em>");
      expect(await lookup("sundial absent")).toEqual([]);
      expect(ids(await library.list({ search: "…" }))).toEqual([1, 2]);

      db.exec(`
        UPDATE books SET title = 'Revised', summary = 'estuary', context = NULL, review = 'dismissive' WHERE id = 1;
        UPDATE authors SET name = 'Renamed' WHERE id = 1;
        UPDATE notes SET book_id = 2, content = 'hourglass' WHERE id = 7;
        INSERT OR IGNORE INTO book_authors VALUES (1, 2);
        INSERT INTO notes(id, book_id, content) VALUES (8, 1, 'moved');
        UPDATE book_authors SET book_id = 2 WHERE book_id = 1 AND author_id = 2;
      `);
      for (const term of ["heliot", "archipelago", "colonial", "illuminating", "sundial", "nguyen"]) {
        expect(await lookup(term)).toEqual([]);
      }
      expect(await lookup("revised estuary dismissive")).toEqual([1]);
      expect(await lookup("renamed")).toEqual([1, 2]);
      expect(await lookup("hourglass second")).toEqual([2]);
      expect(await lookup("moved")).toEqual([1]);

      db.exec("BEGIN; UPDATE notes SET content = 'transient' WHERE id = 8; ROLLBACK;");
      expect(await lookup("transient")).toEqual([]);
      expect(await lookup("moved")).toEqual([1]);

      db.exec("DELETE FROM notes WHERE id = 7; DELETE FROM authors WHERE id = 1; DELETE FROM books WHERE id = 1;");
      expect(await lookup("hourglass")).toEqual([]);
      expect(await lookup("renamed")).toEqual([]);
      expect(await lookup("moved")).toEqual([]);
      expect(await lookup("second")).toEqual([2]);
      expect(db.prepare("SELECT count(*) AS count FROM book_search").get()?.count).toBe(1);
      db.exec("INSERT INTO book_search(book_search) VALUES ('integrity-check')");
    } finally {
      db.close();
    }
    const original = new DatabaseSync(join(directory, "original.db"), { readOnly: true });
    try {
      expect(original.prepare("SELECT COUNT(*) AS count FROM notes").get()?.count).toBe(1);
      expect(original.prepare("SELECT name FROM sqlite_schema WHERE name = 'book_search'").get()).toBeUndefined();
    } finally {
      original.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("search, all seven facets and every sort strategy work through the library service", async () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(initialSchema);
    for (const migration of [searchMigration, readingMigration, bookYearsMigration]) db.exec(migration);
    db.exec(`
      INSERT INTO books (id, title, status, rating, published_year, composed_year, format, source_type, created_at, finished_on)
        VALUES (1, 'Zebra', 'finished', 5, 2020, -480, 'paper', 'library', '2025-01-03', '2025-02-01'),
               (2, 'Bee', 'finished', 5, 2020, -480, 'paper', 'library', '2025-01-01', '2025-02-02'),
               (3, 'Aardvark', 'reading', 4, 2022, 1810, 'ebook', 'gift', '2025-01-02', NULL),
               (4, 'No metadata', 'want_to_read', NULL, NULL, NULL, NULL, NULL, '2025-01-01', NULL);
      INSERT INTO authors (id, name) VALUES (1, 'Ada'), (2, 'Grace'), (3, 'Bert');
      INSERT INTO book_authors VALUES (1, 1), (1, 2), (2, 3);
      INSERT INTO tags (id, name, kind) VALUES (1, 'History', 'genre'), (2, 'Science', 'genre'), (3, 'Research', 'tag');
      INSERT INTO book_tags VALUES (1, 1), (1, 2), (1, 3), (2, 1);
      INSERT INTO notes (book_id, content) VALUES (1, 'expedition'), (2, 'expedition'), (3, 'expedition');
    `);
    const service = new LibraryService(repository(db));
    const filters = { status: "finished", genre: 1, tag: 3, rating: 5, composedYear: -480, format: "paper", source: "library" } as const;
    expect(ids(await service.list({ search: "exped", filters, sort: { key: "title", direction: "asc" } }))).toEqual([1]);
    expect(ids(await service.list({ filters: { genre: 3 } }))).toEqual([]);
    expect(ids(await service.list({ filters: { genre: 2, status: "reading" } }))).toEqual([]);
    expect(ids(await service.list({ filters: { format: "ebook", source: "gift" } }))).toEqual([3]);
    expect((await service.list({ filters }))[0].authorNames).toEqual(["Ada", "Grace"]);
    expect(await service.facetOptions()).toEqual({
      genre: [{ id: 1, label: "History" }, { id: 2, label: "Science" }],
      tag: [{ id: 3, label: "Research" }],
      composedYear: [1810, -480],
    });

    const sorted: Record<LibrarySortKey, number[]> = {
      title: [3, 2, 4, 1], author: [1, 2, 3, 4], dateAdded: [2, 4, 3, 1],
      dateFinished: [1, 2, 3, 4], rating: [3, 1, 2, 4], composedYear: [1, 2, 3, 4], status: [3, 2, 1, 4],
    };
    for (const [key, expected] of Object.entries(sorted)) {
      expect(ids(await service.list({ sort: { key: key as LibrarySortKey, direction: "asc" } }))).toEqual(expected);
    }
    expect(ids(await service.list({ filters: { composedYear: "unknown" } }))).toEqual([4]);
    expect(ids(await service.list({ filters: { composedYear: 2020 } }))).toEqual([]);
    expect(ids(await service.list({ sort: { key: "composedYear", direction: "desc" } }))).toEqual([3, 1, 2, 4]);
    expect(ids(await service.list({ sort: { key: "status", direction: "desc" } }))).toEqual([3, 2, 1, 4]);
    expect(ids(await service.list({ search: "expedition", sort: { key: "dateFinished", direction: "desc" } }))).toEqual([2, 1, 3]);
    expect(ids(await service.list({ sort: { key: "dateAdded", direction: "desc" } }))).toEqual([1, 3, 4, 2]);
  } finally {
    db.close();
  }
});

test("groups coauthors before paginating and orders all filtered results with stable status ties", async () => {
  const db = new DatabaseSync(":memory:");
  try {
    for (const migration of [initialSchema, searchMigration, readingMigration, bookYearsMigration]) db.exec(migration);
    const write = db.prepare("INSERT INTO books(id,title,status,page_count,composed_year) VALUES (?, ?, ?, 210, ?)");
    const statuses = ["reading", "finished", "abandoned", "want_to_read"];
    for (let id = 1; id <= 23; id++) {
      write.run(id, "Matching title", statuses[(id - 1) % 4], id % 2 === 0 ? -480 : null);
    }
    db.exec(`
      INSERT INTO authors VALUES (1, 'Ada', NULL, NULL, NULL, NULL), (2, 'Grace', NULL, NULL, NULL, NULL);
      INSERT INTO book_authors VALUES (1,1), (1,2), (10,1), (10,2), (19,1), (19,2);
      INSERT INTO reading_positions VALUES (1,84,NULL), (2,210,NULL);
      INSERT INTO books (id,title,status) VALUES (24,'Other title','abandoned');
    `);
    const service = new LibraryService(repository(db));
    const books = await service.list({ search: "matching", sort: { key: "status", direction: "desc" } });
    const order = statuses.flatMap((_, group) =>
      Array.from({ length: 23 }, (_, index) => index + 1).filter((id) => (id - 1) % 4 === group));
    const slices = [1, 2, 3].map((page) => {
      const { start, end } = libraryPageWindow(books.length, page);
      return books.slice(start, end);
    });
    expect(slices.map((page) => page.length)).toEqual([9, 9, 5]);
    expect(ids(slices.flat())).toEqual(order);
    expect(books[0]).toMatchObject({ id: 1, authorNames: ["Ada", "Grace"], currentPage: 84, pageCount: 210 });
    expect(books.find(({ id }) => id === 2)).toMatchObject({ currentPage: 210, pageCount: 210 });
    expect(books.find(({ id }) => id === 3)).toMatchObject({ currentPage: null, pageCount: 210 });
    const filtered = await service.list({ search: "matching", filters: { composedYear: -480 }, sort: {key: "status", direction: "asc"} });
    expect(ids(filtered)).toEqual(order.filter((id) => id % 2 === 0));
    expect(libraryPageWindow(filtered.length, 3)).toEqual({ page: 2, pageCount: 2, start: 9, end: 11 });
  } finally {
    db.close();
  }
});

function timings(samples: number[]) {
  const ordered = samples.toSorted((left, right) => left - right);
  const percentile = (p: number) => ordered[Math.ceil(ordered.length * p) - 1].toFixed(3);
  return `median ${percentile(0.5)} ms, p95 ${percentile(0.95)} ms`;
}

// Opt in with BOOKORNER_BENCHMARK=1 npm test -- tests/infrastructure/sqlite/SqlitePhaseSeven.test.ts
test.runIf(process.env.BOOKORNER_BENCHMARK === "1")("benchmarks 1,000 generated books on disposable SQLite", async () => {
  const directory = mkdtempSync(join(tmpdir(), "bookorner-search-bench-"));
  const db = new DatabaseSync(join(directory, "benchmark.db"));
  try {
    // A fresh benchmark schema keeps the timing independent of upgrade and backfill.
    db.exec(`
      PRAGMA journal_mode=WAL;
      CREATE TABLE books(id INTEGER PRIMARY KEY, title TEXT, status TEXT, rating INTEGER, cover_path TEXT, page_count INTEGER);
      CREATE TABLE reading_positions(book_id INTEGER PRIMARY KEY, current_page INTEGER);
      CREATE TABLE authors(id INTEGER PRIMARY KEY, name TEXT);
      CREATE TABLE book_authors(book_id INTEGER, author_id INTEGER, PRIMARY KEY(book_id, author_id));
      CREATE VIRTUAL TABLE book_search USING fts5(
        title, authors, summary, context, review, notes,
        tokenize = 'unicode61 remove_diacritics 2', prefix = '2 3'
      );
    `);
    const writeBook = db.prepare("INSERT INTO books(id, title, status) VALUES (?, ?, 'want_to_read')");
    const writeAuthor = db.prepare("INSERT INTO authors(id, name) VALUES (?, ?)");
    const linkAuthor = db.prepare("INSERT INTO book_authors VALUES (?, ?)");
    const documents: string[][] = [];
    db.exec("BEGIN;");
    for (let id = 1; id <= 1000; id++) {
      const title = `Volume ${id} ${id % 2 === 0 ? "Atlas" : "Journal"}`;
      const author = `Reader ${id}`;
      const summary = "Stories about journeys, seasons, and the people who wrote them.";
      const context = id % 5 === 0 ? "Café society" : "Coastal history";
      const review = "Reflective and engaging";
      const note = id % 7 === 0 ? `A rare sundial note at location ${id}` : `An ordinary note at location ${id}`;
      writeBook.run(id, title);
      writeAuthor.run(id, author);
      linkAuthor.run(id, id);
      documents.push([title, author, summary, context, review, note]);
    }
    db.exec("COMMIT;");

    const insertDocument = db.prepare("INSERT INTO book_search(rowid, title, authors, summary, context, review, notes) VALUES (?, ?, ?, ?, ?, ?, ?)");
    const start = performance.now();
    db.exec("BEGIN;");
    documents.forEach((fields, offset) => insertDocument.run(offset + 1, ...fields));
    db.exec("COMMIT;");
    const sqliteBuild = performance.now() - start;
    const index = new InvertedIndex<number>();
    const memoryStart = performance.now();
    documents.forEach((fields, offset) => index.put(offset + 1, fields.join("\n")));
    const memoryBuild = performance.now() - memoryStart;

    const service = new LibraryService(repository(db));
    const searches = ["sund", "cafe atlas", "reader 13", "atlas", "absentterm"];
    const samples = { fts: [] as number[], memory: [] as number[], library: [] as number[] };
    for (const search of searches) {
      const match = libraryQuery({ search }).parameters[0];
      const statement = db.prepare("SELECT rowid FROM book_search WHERE book_search MATCH ? ORDER BY rowid");
      const sqliteIds = () => statement.all(match).map((row) => Number(row.rowid));
      const memoryIds = () => [...index.search(search, true)].sort((left, right) => left - right);
      const expected = sqliteIds();
      expect(memoryIds()).toEqual(expected);
      expect(ids(await service.list({ search }))).toEqual(expected);

      for (let iteration = -10; iteration < 100; iteration++) {
        let time = performance.now();
        sqliteIds();
        const fts = performance.now() - time;
        time = performance.now();
        memoryIds();
        const memory = performance.now() - time;
        time = performance.now();
        await service.list({ search });
        const library = performance.now() - time;
        if (iteration >= 0) {
          samples.fts.push(fts);
          samples.memory.push(memory);
          samples.library.push(library);
        }
      }
    }

    const numbers = documents.map((_, offset) => (offset * 877) % documents.length);
    const sortEntries = {
      builtIn: () => numbers.toSorted((left, right) => left - right),
      merge: () => mergeSort(numbers, (left, right) => left - right),
      quick: () => quickSort(numbers, (left, right) => left - right),
    };
    const sortTimings = Object.entries(sortEntries).map(([name, run]) => {
      const samples = [];
      for (let iteration = -10; iteration < 100; iteration++) {
        const time = performance.now();
        run();
        if (iteration >= 0) samples.push(performance.now() - time);
      }
      return `${name} ${timings(samples)}`;
    });

    console.log([
      `1,000 books, SQLite ${db.prepare("SELECT sqlite_version() AS version").get()?.version}, ${samples.fts.length} warm queries per path`,
      `FTS5 IDs: ${timings(samples.fts)}; exercise IDs: ${timings(samples.memory)}; Library rows and snippets: ${timings(samples.library)}`,
      `FTS5 document indexing: ${sqliteBuild.toFixed(3)} ms; in-memory index build: ${memoryBuild.toFixed(3)} ms`,
      `1,000-item sort (100 samples each): ${sortTimings.join("; ")}`,
    ].join("\n"));
  } finally {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
