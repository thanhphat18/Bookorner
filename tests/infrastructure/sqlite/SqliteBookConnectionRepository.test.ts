import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { expect, test, vi } from "vitest";
import { BookConnectionService } from "../../../src/application/services/BookConnectionService";
import type { Database } from "../../../src/infrastructure/sqlite/Database";
import { SqliteBookConnectionRepository } from "../../../src/infrastructure/sqlite/SqliteBookConnectionRepository";
import initialSchema from "../../../src/infrastructure/sqlite/migrations/001_initial_schema.sql?raw";

test("reads labels from either endpoint, handles legacy links, ranks unique finished neighbors and observes changes", async () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(initialSchema);
    db.exec(`
      INSERT INTO books(id, title, status) VALUES
        (1, 'One', 'finished'), (2, 'Two', 'want_to_read'), (3, 'Three', 'finished'),
        (4, 'Four', 'reading'), (5, 'Five', 'want_to_read'), (6, 'Six', 'abandoned');
      INSERT INTO book_links VALUES (3, 2, 'Inspiration'), (2, 3, 'Legacy reciprocal'),
        (5, 1, NULL), (3, 4, 'Other'), (5, 6, 'Another');
    `);
    const select: Database["select"] = async <Row>(sql: string, parameters: unknown[] = []) =>
      db.prepare(sql).all(...parameters as SQLInputValue[]) as Row[];
    const execute: Database["execute"] = async (sql, parameters = []) => ({
      rowsAffected: Number(db.prepare(sql).run(...parameters as SQLInputValue[]).changes),
    });
    const service = new BookConnectionService(new SqliteBookConnectionRepository({ select, execute }));
    const notified = vi.fn();
    const unsubscribe = service.subscribe(notified);

    await expect(service.add(1, 1, "self")).rejects.toThrow("different");
    await expect(service.add(1, 2, "  ")).rejects.toThrow("label");
    await expect(service.add(1, 5, "duplicate")).rejects.toThrow("already linked");
    expect(service.getRevision()).toBe(0);
    expect(notified).not.toHaveBeenCalled();
    expect((await service.listCandidates(2)).map(({ id }) => id)).toEqual([5, 4, 1, 6]);

    await service.add(2, 1, "  Companion  ");
    expect(notified).toHaveBeenCalledTimes(1);
    expect(await service.listRelated(1)).toContainEqual({
      id: 2, title: "Two", sourceId: 1, targetId: 2, label: "Companion",
    });
    expect(await service.listRelated(2)).toContainEqual({
      id: 1, title: "One", sourceId: 1, targetId: 2, label: "Companion",
    });
    expect(await service.listReadNext()).toEqual([
      { id: 2, title: "Two", finishedCount: 2 }, { id: 5, title: "Five", finishedCount: 1 },
    ]);

    await service.remove(1, 2);
    expect(notified).toHaveBeenCalledTimes(2);
    unsubscribe();
    db.exec("DELETE FROM books WHERE id = 1; UPDATE books SET status = 'reading' WHERE id = 2");
    service.bookDeleted();
    expect(await service.listReadNext()).toEqual([]);
    expect(notified).toHaveBeenCalledTimes(2);
    expect(service.getRevision()).toBe(3);
  } finally {
    db.close();
  }
});
