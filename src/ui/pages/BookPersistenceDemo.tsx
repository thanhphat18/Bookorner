import { useEffect, useState, type FormEvent } from "react";
import type { BookRecord } from "../../application/ports/BookPersistenceRepository";
import type { BookPersistenceService } from "../../application/services/BookPersistenceService";

interface BookPersistenceDemoProps {
  readonly service: BookPersistenceService;
}

export function BookPersistenceDemo({ service }: BookPersistenceDemoProps) {
  const [books, setBooks] = useState<BookRecord[] | null>(null);
  const [title, setTitle] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    service.list().then(
      (savedBooks) => {
        if (active) setBooks(savedBooks);
      },
      () => {
        if (active) setError("Could not load saved books. Reopen Bookorner and try again.");
      },
    );
    return () => {
      active = false;
    };
  }, [service]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (books === null || isSaving || !title.trim()) return;

    setIsSaving(true);
    setError("");
    try {
      const book = await service.save(title);
      setBooks([...books, book]);
      setTitle("");
    } catch {
      setError("Could not save the book. Your title is still in the input.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="mx-auto max-w-xl" aria-labelledby="persistence-heading">
      <h2 id="persistence-heading" className="text-xl font-semibold">SQLite persistence demo</h2>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
        Save a test book, then reopen Bookorner to see it in the list.
      </p>

      <form onSubmit={save} className="mt-6">
        <label htmlFor="demo-book-title" className="block text-sm font-semibold">Test book title</label>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <input
            id="demo-book-title"
            className="min-w-0 flex-1 rounded-md border border-slate-400 bg-white px-3 py-2 dark:bg-slate-900"
            placeholder="[TEST] My sample book"
            value={title}
            onChange={(event) => setTitle(event.currentTarget.value)}
            disabled={books === null || isSaving}
            required
          />
          <button
            type="submit"
            className="rounded-md bg-indigo-700 px-4 py-2 font-semibold text-white enabled:hover:bg-indigo-800 disabled:opacity-50"
            disabled={books === null || isSaving || !title.trim()}
          >
            {isSaving ? "Saving…" : "Save test book"}
          </button>
        </div>
      </form>

      {error && <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">{error}</p>}

      <h3 className="mt-8 text-lg font-semibold">Saved books</h3>
      {books === null && !error && <p role="status" className="mt-2 text-sm">Loading saved books…</p>}
      {books?.length === 0 && <p className="mt-2 text-sm">No saved books yet.</p>}
      {books && books.length > 0 && (
        <ul className="mt-2 divide-y divide-slate-200 rounded-md border border-slate-300 dark:divide-slate-700 dark:border-slate-700">
          {books.map((book) => (
            <li key={book.id} className="flex items-baseline gap-3 px-3 py-2">
              <span className="shrink-0 text-sm text-slate-600 dark:text-slate-300">#{book.id}</span>
              <span className="min-w-0 wrap-break-word">{book.title}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
