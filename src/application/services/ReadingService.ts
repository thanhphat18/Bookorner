import { StorageError } from "../../domain/errors/StorageError";
import { allocateFocusDays, type ReadingTimer } from "../../domain/reading/timer";
import type { ReadingRepository, StoredReadingTimer } from "../ports/ReadingRepository";
import { readPage } from "../../domain/reading/progress";

export class ReadingService {
  constructor(private readonly repository: ReadingRepository) {}

  listReading() {
    return this.repository.listReading();
  }

  dailyTotals(from: string, to: string) {
    return this.repository.dailyTotals(from, to);
  }

  activity(date: string) {
    return this.repository.activity(date);
  }

  position(bookId: number) {
    return this.repository.position(bookId);
  }

  open(bookId: number) {
    return this.repository.open(bookId, new Date().toISOString());
  }

  timer() {
    return this.repository.timer();
  }

  async changeTimer(previous: StoredReadingTimer | null, next: ReadingTimer | null, title: string): Promise<StoredReadingTimer | null> {
    if (!(await this.repository.changeTimer(previous, next))) {
      throw new StorageError("The timer changed. Reload Reading Mode to recover the current session.");
    }
    return next ? { timer: next, title, serialized: JSON.stringify(next) } : null;
  }

  async saveSession(timer: ReadingTimer, total: number | null): Promise<number | null> {
    if (timer.phase.kind !== "review") throw new StorageError("End the session before saving.");
    const endPage = timer.phase.endingPage.trim() ? readPage(timer.phase.endingPage, total) : null;
    return this.repository.saveSession({
      id: timer.id, bookId: timer.bookId, startPage: timer.startPage, endPage,
      startedAt: new Date(timer.startedAt).toISOString(), endedAt: new Date(timer.phase.at).toISOString(),
      days: allocateFocusDays(timer.segments),
    });
  }

  async savePosition(bookId: number, value: string, total: number | null): Promise<number> {
    const page = readPage(value, total);
    await this.repository.savePosition(bookId, page);
    return page;
  }
}
