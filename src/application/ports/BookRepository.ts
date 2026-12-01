export interface BookRecord {
  readonly id: number;
  readonly title: string;
}

export interface BookRepository {
  insert(title: string): Promise<BookRecord>;
  list(): Promise<BookRecord[]>;
}
