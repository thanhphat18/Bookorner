export interface BookReference {
  readonly id: number;
  readonly title: string;
}

export interface RelatedBook extends BookReference {
  readonly sourceId: number;
  readonly targetId: number;
  readonly label: string | null;
}

export interface ReadNextBook extends BookReference {
  readonly finishedCount: number;
}

export interface BookConnectionRepository {
  listRelated(bookId: number): Promise<readonly RelatedBook[]>;
  listCandidates(bookId: number): Promise<readonly BookReference[]>;
  listReadNext(): Promise<readonly ReadNextBook[]>;
  add(bookId: number, relatedBookId: number, label: string): Promise<boolean>;
  remove(sourceId: number, targetId: number): Promise<boolean>;
}
