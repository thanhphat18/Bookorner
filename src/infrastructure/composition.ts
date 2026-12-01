import TauriDatabase from "@tauri-apps/plugin-sql";
import type { BookPersistenceRepository } from "../application/ports/BookPersistenceRepository";
import { BookPersistenceService } from "../application/services/BookPersistenceService";
import { LibraryService } from "../application/services/LibraryService";
import { Database } from "./sqlite/Database";
import { SqliteBookRepository } from "./sqlite/SqliteBookRepository";
import { SqliteLibraryRepository } from "./sqlite/SqliteLibraryRepository";

function createDatabase(): Database {
  // Tauri preloads this connection and applies its migrations at startup.
  const client = TauriDatabase.get("sqlite:bookorner.db");
  return new Database(client);
}

export function createBookRepository(): BookPersistenceRepository {
  return new SqliteBookRepository(createDatabase());
}

export function createBookPersistenceService(): BookPersistenceService {
  return new BookPersistenceService(createBookRepository());
}

export function createLibraryService(): LibraryService {
  return new LibraryService(new SqliteLibraryRepository(createDatabase()));
}
