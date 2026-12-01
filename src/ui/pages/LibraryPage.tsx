import { useEffect, useState } from "react";
import type { LibraryBook } from "../../application/ports/LibraryRepository";
import type { LibraryService } from "../../application/services/LibraryService";
import { LibraryBookCard } from "../components/LibraryBookCard";

export type LibraryView = "grid" | "list";

interface LibraryPageProps {
  readonly service: LibraryService;
  readonly view: LibraryView;
  readonly onViewChange: (view: LibraryView) => void;
  readonly onOpen: (id: number) => void;
  readonly onEdit: (id: number) => void;
  readonly onAdd: () => void;
}

const addButton = "rounded-lg bg-indigo-700 px-4 py-2 font-semibold text-white hover:bg-indigo-800";

export function LibraryPage({ service, view, onViewChange, onAdd, onOpen, onEdit }: LibraryPageProps) {
  const [books, setBooks] = useState<readonly LibraryBook[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    service.list().then(
      (savedBooks) => { if (active) setBooks(savedBooks); },
      () => { if (active) setError(true); },
    );
    return () => { active = false; };
  }, [service]);

  return (
    <section aria-labelledby="library-heading">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="library-heading" className="text-3xl font-semibold tracking-tight">Library</h2>
          {books !== null && (
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              {books.length} {books.length === 1 ? "book" : "books"}
            </p>
          )}
        </div>
        {books && books.length > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            <div role="group" aria-label="Library view" className="flex rounded-lg border border-slate-300 p-1 dark:border-slate-700">
              {(["grid", "list"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={view === option}
                  onClick={() => onViewChange(option)}
                  className="rounded-md px-3 py-1.5 text-sm font-medium capitalize hover:bg-slate-100 aria-pressed:bg-indigo-100 aria-pressed:text-indigo-900 dark:hover:bg-slate-800 dark:aria-pressed:bg-indigo-950 dark:aria-pressed:text-indigo-100"
                >
                  {option}
                </button>
              ))}
            </div>
            <button type="button" onClick={onAdd} className={addButton}>Add book</button>
          </div>
        )}
      </div>

      {error && <p role="alert" className="mt-6">Could not load your books. Reopen Bookorner and try again.</p>}
      {books === null && !error && <p role="status" className="mt-6">Loading books…</p>}
      {books?.length === 0 && (
        <div className="mt-6 rounded-2xl border border-dashed border-slate-300 p-8 text-center dark:border-slate-700">
          <h3 className="text-lg font-semibold">Your library is empty</h3>
          <button type="button" className={`mt-4 ${addButton}`} onClick={onAdd}>Add your first book</button>
        </div>
      )}
      {books && books.length > 0 && (
        <ul
          aria-label={view === "grid" ? "Book grid" : "Compact book list"}
          className={view === "grid"
            ? "mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
            : "mt-6 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900"}
        >
          {books.map((book) => (
            <LibraryBookCard
              key={book.id}
              book={book}
              compact={view === "list"}
              onOpen={() => onOpen(book.id)}
              onEdit={() => onEdit(book.id)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
