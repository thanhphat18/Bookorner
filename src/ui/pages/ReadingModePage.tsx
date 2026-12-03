import { useEffect, useRef, useState, type FormEvent } from "react";
import type { BookService } from "../../application/services/BookService";
import type { NoteService } from "../../application/services/NoteService";
import type { ReadingService } from "../../application/services/ReadingService";
import type { Book } from "../../domain/entities/Book";
import { ValidationError } from "../../domain/errors/ValidationError";
import { localDate } from "../../lib/localDate";
import type { CapturePreferences, PomodoroPreferences } from "../../lib/readingPreferences";
import { NotesPanel } from "../components/NotesPanel";
import { ReadingTimerPanel } from "../components/ReadingTimerPanel";
import { ReadingProgressValue } from "../components/ReadingProgressValue";

interface Props {
  readonly books: BookService;
  readonly reading: ReadingService;
  readonly notes: NoteService;
  readonly bookId: number;
  readonly shortcuts: CapturePreferences;
  readonly durations: PomodoroPreferences;
  readonly onOpenBook: (id: number) => void;
  readonly fromLibrary: boolean;
  readonly onBack: () => void;
  readonly onEdit: () => void;
  readonly onProgressSaved: () => void;
}

const panel = "rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900";
const primary = "rounded-lg bg-indigo-700 px-3 py-2 font-semibold text-white enabled:hover:bg-indigo-800 disabled:opacity-50";

export default function ReadingModePage({ books, reading, notes, bookId, shortcuts, durations, fromLibrary, onBack, onEdit, onOpenBook, onProgressSaved }: Props) {
  const back = useRef<HTMLButtonElement>(null);
  const [book, setBook] = useState<Book | null>(null);
  const [page, setPage] = useState<number | null>(null);
  const [field, setField] = useState("");
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => { back.current?.focus(); }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      const savedBook = await books.get(bookId);
      const position = await reading.open(bookId);
      if (!active) return;
      setBook(savedBook);
      setPage(position.currentPage);
      setField(position.currentPage?.toString() ?? "");
    }
    void load().catch(() => { if (active) setLoadError(true); });
    return () => { active = false; };
  }, [bookId, books, reading, attempt]);

  async function savePage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!book || saving) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const saved = await reading.savePosition(bookId, field, book.details.pageCount);
      setPage(saved);
      setField(String(saved));
      setMessage(`Page ${saved} saved.`);
      onProgressSaved();
    } catch (cause) {
      setError(cause instanceof ValidationError ? cause.message : "Could not save your page. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function markFinished() {
    if (!book || saving) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      setBook(await books.update(bookId, {
        title: book.details.title, status: "finished", finishedOn: localDate(new Date()),
      }));
      setMessage("Book marked Finished.");
    } catch (cause) {
      setError(cause instanceof ValidationError ? cause.message : "Could not mark this book Finished. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="reading-heading" className="space-y-5">
      <button ref={back} type="button" onClick={onBack} className="state-action">{fromLibrary ? "Back to Library" : "Back to Book Board"}</button>
      <header>
        <h2 id="reading-heading" className="text-3xl font-semibold tracking-tight">Reading Mode</h2>
        {book && <p className="mt-1 wrap-break-word text-lg">{book.details.title}</p>}
      </header>
      {loadError && <div className="page-state">
        <p role="alert">Could not open Reading Mode.</p>
        <button type="button" className="state-action" onClick={() => { setLoadError(false); setAttempt(attempt + 1); }}>Retry</button>
      </div>}
      {!book && !loadError && <p className="page-state" role="status">Opening book…</p>}
      {book && <>
        <section aria-labelledby="reading-page-heading" className={panel}>
          <h3 id="reading-page-heading" className="mb-2 font-semibold">Your page</h3>
          <ReadingProgressValue page={page} total={book.details.pageCount} onEdit={onEdit} />
          <form onSubmit={savePage} className="mt-3 flex flex-wrap items-end gap-2">
            <label className="grid gap-1 text-sm">Current page
              <input className="w-32 rounded-lg border border-slate-400 px-3 py-2" inputMode="numeric"
                value={field} disabled={saving} onChange={(event) => setField(event.target.value)} />
            </label>
            <button className={primary} disabled={saving}>Save page</button>
          </form>
          {page !== null && page === book.details.pageCount && book.details.status !== "finished" &&
            <button type="button" disabled={saving} className="state-action" onClick={markFinished}>Mark Finished</button>}
          {error && <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">{error}</p>}
          {message && <p role="status" className="mt-2 text-sm">{message}</p>}
        </section>
        <ReadingTimerPanel reading={reading} bookId={bookId} title={book.details.title} page={page}
          total={book.details.pageCount} durations={durations} onOpenBook={onOpenBook} onSessionSaved={(saved) => {
            if (saved !== null) {
              setPage(saved);
              setField(String(saved));
            }
            onProgressSaved();
          }} />
        <section aria-labelledby="reading-captures-heading" className={panel}>
          <h3 id="reading-captures-heading" className="mb-3 font-semibold">Captures</h3>
          <NotesPanel service={notes} bookId={bookId} shortcuts={shortcuts} currentPage={page} />
        </section>
      </>}
    </section>
  );
}
