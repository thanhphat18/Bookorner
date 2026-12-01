import type TauriDatabase from "@tauri-apps/plugin-sql";
import type { QueryResult } from "@tauri-apps/plugin-sql";
import { StorageError } from "../../domain/errors/StorageError";

export class Database {
  constructor(private readonly client: Pick<TauriDatabase, "execute" | "select">) {}

  async execute(sql: string, parameters: unknown[] = []): Promise<QueryResult> {
    try {
      return await this.client.execute(sql, parameters);
    } catch (cause) {
      throw new StorageError("Could not execute the database statement.", cause);
    }
  }

  async select<Row>(sql: string, parameters: unknown[] = []): Promise<Row[]> {
    try {
      return await this.client.select<Row[]>(sql, parameters);
    } catch (cause) {
      throw new StorageError("Could not read from the database.", cause);
    }
  }
}
