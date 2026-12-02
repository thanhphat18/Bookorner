export interface ReadingStatsBook {
  readonly finished: boolean;
  readonly finishedOn: string | null;
  readonly pages: number | null;
  readonly rating: number | null;
  readonly authors: readonly string[];
  readonly genres: readonly string[];
}

export interface ReadingStatsRepository {
  listBooks(): Promise<readonly ReadingStatsBook[]>;
}
