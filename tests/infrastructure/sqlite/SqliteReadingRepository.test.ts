import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { expect, test, vi } from "vitest";
import type { Database } from "../../../src/infrastructure/sqlite/Database";
import { SqliteReadingRepository } from "../../../src/infrastructure/sqlite/SqliteReadingRepository";
import initialSchema from "../../../src/infrastructure/sqlite/migrations/001_initial_schema.sql?raw";
import readingMigration from "../../../src/infrastructure/sqlite/migrations/003_reading_mode.sql?raw";

test("reads a specific book's saved position without creating or opening a position", async () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(initialSchema);
    db.exec(readingMigration);
    db.exec(`
      INSERT INTO books (id,title) VALUES (42,'First'), (43,'Second'), (44,'Unopened');
      INSERT INTO reading_positions VALUES (42,84,'2026-12-02T00:00:00Z'), (43,210,NULL);
    `);
    const select: Database["select"] = async <Row>(sql: string, parameters: unknown[] = []) =>
      db.prepare(sql).all(Object.fromEntries(parameters.map((value, index) => [`$${index + 1}`, value as SQLInputValue]))) as Row[];
    const execute = vi.fn();
    const repository = new SqliteReadingRepository({ select, execute }, vi.fn(), vi.fn());
    expect(await repository.position(42)).toEqual({ currentPage: 84, lastOpenedAt: "2026-12-02T00:00:00Z" });
    expect(await repository.position(43)).toEqual({ currentPage: 210, lastOpenedAt: null });
    expect(await repository.position(44)).toEqual({ currentPage: null, lastOpenedAt: null });
    expect(execute).not.toHaveBeenCalled();
    expect(db.prepare("SELECT count(*) AS count FROM reading_positions").get()?.count).toBe(2);
  } finally {
    db.close();
  }
});
