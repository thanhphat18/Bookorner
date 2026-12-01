import type { ReadingStatusValue } from "../../domain/value-objects/ReadingStatus";

export interface LibraryBook {
  readonly id: number;
  readonly title: string;
  readonly authorNames: readonly string[];
  readonly status: ReadingStatusValue;
  readonly rating: number | null;
}

export interface LibraryRepository {
  list(): Promise<readonly LibraryBook[]>;
}
