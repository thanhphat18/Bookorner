import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vitest";
import { StatsService } from "../../../src/application/services/StatsService";
import type { Database } from "../../../src/infrastructure/sqlite/Database";
import { SqliteReadingStatsRepository } from "../../../src/infrastructure/sqlite/SqliteReadingStatsRepository";
import initialSchema from "../../../src/infrastructure/sqlite/migrations/001_initial_schema.sql?raw";

test("uses one row per book and groups finished dates, pages, distinct genres and authors", async () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(initialSchema);
    const database: Pick<Database, "select"> = {
      select: async <Row>(sql: string): Promise<Row[]> => db.prepare(sql).all() as Row[],
    };
    const service = new StatsService(new SqliteReadingStatsRepository(database));
    expect(await service.summarize()).toEqual({
      totalFinished: 0, totalPages: 0, averageRating: null, topAuthors: [], topGenres: [], years: [],
    });

    db.exec(`
      INSERT INTO books(id, title, status, finished_on, page_count, rating) VALUES
        (1, 'First', 'finished', '2024-02-29', 120, 5),
        (2, 'Second', 'finished', '2025-12-31', 80, 3),
        (3, 'Undated', 'finished', NULL, 40, NULL),
        (4, 'In progress', 'reading', '2025-01-01', 900, 4),
        (5, 'Legacy date', 'finished', '2025-02-30', NULL, NULL),
        (6, 'Earlier', 'finished', '2025-01-02', 60, NULL);
      INSERT INTO authors(id, name) VALUES (1, 'Zora'), (2, 'Ada, Jr.');
      INSERT INTO book_authors VALUES (1, 1), (1, 2), (2, 1), (4, 2);
      INSERT INTO tags(id, name, kind) VALUES (1, 'History', 'genre'), (2, 'Fiction', 'genre'), (3, 'Ideas', 'tag');
      INSERT INTO book_tags VALUES (1, 1), (1, 2), (1, 3), (2, 1), (4, 2);
    `);
    const summary = await service.summarize();
    expect(summary).toMatchObject({
      totalFinished: 5,
      totalPages: 300,
      averageRating: 4,
      topAuthors: [{ name: "Zora", count: 2 }, { name: "Ada, Jr.", count: 1 }],
      topGenres: [{ name: "History", count: 2 }, { name: "Fiction", count: 1 }],
    });
    expect(summary.years.map(({ year, count, pages }) => [year, count, pages])).toEqual([
      [2025, 2, 140], [2024, 1, 120],
    ]);
    expect(summary.years[0].months).toHaveLength(12);
    expect(summary.years[0].months[0]).toEqual({ count: 1, pages: 60 });
    expect(summary.years[0].months[1]).toEqual({ count: 0, pages: 0 });
    expect(summary.years[0].months[11]).toEqual({ count: 1, pages: 80 });
  } finally {
    db.close();
  }
});
