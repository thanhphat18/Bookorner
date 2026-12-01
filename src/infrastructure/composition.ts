import TauriDatabase from "@tauri-apps/plugin-sql";
import type { BookRepository } from "../application/ports/BookRepository";
import { Database } from "./sqlite/Database";
import { SqliteBookRepository } from "./sqlite/SqliteBookRepository";

export function createBookRepository(): BookRepository {
  // Tauri preloads this connection and applies its migrations at startup.
  const client = TauriDatabase.get("sqlite:bookorner.db");
  return new SqliteBookRepository(new Database(client));
}
