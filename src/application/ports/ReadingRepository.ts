import type { ReadingDay, ReadingTimer } from "../../domain/reading/timer";

export interface ReadingPosition {
  readonly currentPage: number | null;
  readonly lastOpenedAt: string | null;
}

export interface StoredReadingTimer {
  readonly timer: ReadingTimer;
  readonly title: string;
  readonly serialized: string;
}

export interface ReadingSession {
  readonly id: string;
  readonly bookId: number;
  readonly startedAt: string;
  readonly endedAt: string;
  readonly startPage: number | null;
  readonly endPage: number | null;
  readonly days: readonly ReadingDay[];
}

export interface ReadingBook extends ReadingPosition {
  readonly id: number;
  readonly title: string;
  readonly coverPath: string | null;
  readonly pageCount: number | null;
}

export interface ReadingActivity {
  readonly sessionId: string;
  readonly bookId: number;
  readonly title: string;
  readonly focusSeconds: number;
  readonly startPage: number | null;
  readonly endPage: number | null;
}

export interface ReadingRepository {
  listReading(): Promise<readonly ReadingBook[]>;
  dailyTotals(from: string, to: string): Promise<readonly ReadingDay[]>;
  activity(date: string): Promise<readonly ReadingActivity[]>;
  position(bookId: number): Promise<ReadingPosition>;
  open(bookId: number, openedAt: string): Promise<ReadingPosition>;
  savePosition(bookId: number, page: number): Promise<void>;
  timer(): Promise<StoredReadingTimer | null>;
  changeTimer(previous: StoredReadingTimer | null, next: ReadingTimer | null): Promise<boolean>;
  saveSession(session: ReadingSession): Promise<number | null>;
}
