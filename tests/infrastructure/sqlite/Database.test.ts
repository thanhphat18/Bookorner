import type TauriDatabase from "@tauri-apps/plugin-sql";
import { expect, test, vi } from "vitest";
import { StorageError } from "../../../src/domain/errors/StorageError";
import { Database } from "../../../src/infrastructure/sqlite/Database";

function createSubject() {
  const client = {
    execute: vi.fn<TauriDatabase["execute"]>(),
    select: vi.fn(),
  };
  return { client, database: new Database(client) };
}

test("forwards bound values and returns typed rows", async () => {
  const { client, database } = createSubject();
  const sql = "SELECT title FROM books WHERE id = $1";
  const rows = [{ title: "Bookorner" }];
  client.select.mockResolvedValue(rows);

  await expect(database.select<{ title: string }>(sql, [7])).resolves.toEqual(rows);
  expect(client.select).toHaveBeenCalledWith(sql, [7]);
});

test("returns the write result from the client", async () => {
  const { client, database } = createSubject();
  const sql = "INSERT INTO books (title) VALUES ($1)";
  const result = { rowsAffected: 1, lastInsertId: 7 };
  client.execute.mockResolvedValue(result);

  await expect(database.execute(sql, ["Bookorner"])).resolves.toEqual(result);
  expect(client.execute).toHaveBeenCalledWith(sql, ["Bookorner"]);
});

test.each(["select", "execute"] as const)("wraps %s failures with the original cause", async (operation) => {
  const { client, database } = createSubject();
  const cause = "SQLite connection unavailable";
  client[operation].mockRejectedValue(cause);

  const result = database[operation]("SELECT 1");
  await expect(result).rejects.toBeInstanceOf(StorageError);
  await expect(result).rejects.toHaveProperty("cause", cause);
});
