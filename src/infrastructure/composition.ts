import TauriDatabase from "@tauri-apps/plugin-sql";
import type { BookPersistenceRepository } from "../application/ports/BookPersistenceRepository";
import { BookPersistenceService } from "../application/services/BookPersistenceService";
import { Database } from "./sqlite/Database";
import { SqliteBookRepository } from "./sqlite/SqliteBookRepository";

export function createBookRepository(): BookPersistenceRepository {
  // Tauri preloads this connection and applies its migrations at startup.
  const client = TauriDatabase.get("sqlite:bookorner.db");
  return new SqliteBookRepository(new Database(client));
}

export function createBookPersistenceService(): BookPersistenceService {
  return new BookPersistenceService(createBookRepository());
}
