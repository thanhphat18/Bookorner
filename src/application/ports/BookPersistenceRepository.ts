export interface BookRecord {
  readonly id: number;
  readonly title: string;
}

export interface BookPersistenceRepository {
  insert(title: string): Promise<BookRecord>;
  list(): Promise<BookRecord[]>;
}
