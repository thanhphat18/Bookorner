import { useEffect, useState } from "react";
import type { ReadingBook } from "../../application/ports/ReadingRepository";
import type { CoverService } from "../../application/services/CoverService";
import type { ReadingService } from "../../application/services/ReadingService";
import { BookCover } from "./BookCover";
import { ReadingActivityCalendar } from "./ReadingActivityCalendar";
import { ReadingProgressValue } from "./ReadingProgressValue";

export function ReadingProgressShelf({ reading, covers, onRead, onEdit, onPick, showProgress, readingRevision }: {
  readonly reading: ReadingService;
  readonly covers: CoverService;
  readonly onRead: (bookId: number) => void;
  readonly onEdit: (bookId: number) => void;
  readonly onPick: () => void;
  readonly showProgress: boolean;
  readonly readingRevision: number;
}) {
  const [books, setBooks] = useState<readonly ReadingBook[] | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    reading.listReading().then(
      (saved) => { if (active) { setBooks(saved); setError(false); } },
      () => { if (active) setError(true); },
    );
    return () => { active = false; };
  }, [reading, attempt, readingRevision]);

  return (
    <section aria-labelledby="reading-progress-heading" className="my-6 space-y-4">
      <h3 id="reading-progress-heading" className="text-xl font-semibold">Reading Progress</h3>
      {error && <div className="page-state">
        <p role="alert">Could not load books you’re reading.</p>
        <button type="button" className="state-action" onClick={() => { setError(false); setAttempt(attempt + 1); }}>Retry shelf</button>
      </div>}
      {!books && !error && <p role="status" className="page-state">Loading reading progress…</p>}
      {books?.length === 0 && <div className="page-state">
        <p>Books you mark Reading will appear here.</p>
        <button type="button" className="state-action" onClick={onPick}>Browse your library</button>
      </div>}
      {books && books.length > 0 && (
        <ul aria-label="Books you’re reading" className="grid gap-3 lg:grid-cols-2">
          {books.map((book) => (
            <li key={book.id} className="flex min-w-0 items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <BookCover service={covers} path={book.coverPath} title={book.title} size="compact" />
              <div className="min-w-0 flex-1 space-y-2">
                <h4 className="wrap-break-word font-semibold">{book.title}</h4>
                <ReadingProgressValue page={book.currentPage} total={book.pageCount} showProgress={showProgress}
                  bookTitle={book.title} onEdit={() => onEdit(book.id)} />
                <button type="button" aria-label={`Continue reading ${book.title}`}
                  className="rounded-lg bg-indigo-700 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-800"
                  onClick={() => onRead(book.id)}>Continue Reading</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <ReadingActivityCalendar reading={reading} revision={readingRevision} />
    </section>
  );
}
