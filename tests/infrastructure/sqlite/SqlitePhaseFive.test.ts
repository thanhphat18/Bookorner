import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { expect, test } from "vitest";
import { NoteService } from "../../../src/application/services/NoteService";
import { Highlight, IdeaNote, Quote } from "../../../src/domain/entities/Note";
import { NotFoundError } from "../../../src/domain/errors/NotFoundError";
import { ValidationError } from "../../../src/domain/errors/ValidationError";
import { Database } from "../../../src/infrastructure/sqlite/Database";
import { SqliteNoteRepository } from "../../../src/infrastructure/sqlite/SqliteNoteRepository";
import { SqliteReviewRepository } from "../../../src/infrastructure/sqlite/SqliteReviewRepository";

test("persists Markdown, page numbers and reviews through a disposable SQLite reopen", async () => {
  const directory = mkdtempSync(join(tmpdir(), "bookorner-phase5-"));
  const file = join(directory, "bookorner.db");
  let connection = new DatabaseSync(file);
  try {
    const statement = (sql: string) => {
      const query = connection.prepare(sql);
      query.setAllowBareNamedParameters(true);
      return query;
    };
    const bindings = (values: unknown[]) => Object.fromEntries(
      values.map((value, index) => [String(index + 1), value as SQLInputValue]),
    );
    const database = new Database({
      async select<T>(sql: string, values: unknown[] = []) {
        return statement(sql).all(bindings(values)) as T;
      },
      async execute(sql, values = []) {
        const result = statement(sql).run(bindings(values));
        return { lastInsertId: Number(result.lastInsertRowid), rowsAffected: Number(result.changes) };
      },
    });

    connection.exec(readFileSync(new URL("../../../src/infrastructure/sqlite/migrations/001_initial_schema.sql", import.meta.url), "utf8"));
    connection.exec("INSERT INTO books (title) VALUES ('Phase 5 fixture'), ('Other book')");
    const book = connection.prepare("SELECT id, created_at as createdAt FROM books WHERE id = 1").get() as { id: number; createdAt: string };
    const notes = new NoteService(new SqliteNoteRepository(database));
    const quotation = await notes.create(book.id, { content: "It's **quoted**.", kind: "quote", page: 42 });
    await notes.create(book.id, { content: "An idea.", kind: "idea", page: null });
    const ordinary = await notes.create(book.id, { content: "A note.", kind: "note", page: null });
    await notes.update(ordinary, { content: "A highlight.\n  Indentation stays.", kind: "highlight", page: 4 });
    await expect(notes.create(book.id, { content: "Bad page", kind: "note", page: 0 })).rejects.toBeInstanceOf(ValidationError);
    await expect(notes.delete(2, quotation.id)).rejects.toBeInstanceOf(NotFoundError);

    const reviews = new SqliteReviewRepository(database);
    expect(await reviews.save(book, { text: "## Review\n\nIt works.", keyTakeaway: "Keep going", rating: 5 })).toBe(true);
    connection.close();
    connection = new DatabaseSync(file);

    const saved = await notes.list(book.id);
    expect(saved).toEqual([expect.any(Highlight), expect.any(IdeaNote), expect.any(Quote)]);
    expect(saved[0].content).toBe("A highlight.\n  Indentation stays.");
    expect(saved[2]).toMatchObject({ page: { value: 42 }, content: "It's **quoted**." });
    expect(connection.prepare("SELECT review, key_takeaway, rating FROM books WHERE id = 1").get()).toEqual({
      review: "## Review\n\nIt works.", key_takeaway: "Keep going", rating: 5,
    });
    expect(await reviews.save({ ...book, createdAt: "stale" }, { text: "", keyTakeaway: "", rating: null })).toBe(false);
    await notes.delete(book.id, quotation.id);
    expect(await notes.list(book.id)).toHaveLength(2);
  } finally {
    connection.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
