import { useEffect, useState } from "react";
import type { AuthorService } from "../../application/services/AuthorService";
import type { AuthorSummary } from "../../application/ports/AuthorRepository";

export function AuthorsPage({ service, onOpen }: {
  readonly service: AuthorService;
  readonly onOpen: (id: number) => void;
}) {
  const [authors, setAuthors] = useState<readonly AuthorSummary[] | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    service.list().then(
      (result) => { if (active) setAuthors(result); },
      () => { if (active) setError(true); },
    );
    return () => { active = false; };
  }, [service, attempt]);

  return (
    <section aria-labelledby="authors-heading">
      <h2 id="authors-heading" className="text-3xl font-semibold tracking-tight">Authors</h2>
      {error && <div className="page-state mt-4">
        <p role="alert">Could not load authors.</p>
        <button type="button" className="state-action" onClick={() => {
          setError(false);
          setAttempt((previous) => previous + 1);
        }}>Retry loading authors</button>
      </div>}
      {authors === null && !error && <p role="status" className="page-state mt-4">Loading authors…</p>}
      {authors?.length === 0 && <p className="page-state mt-4">Authors appear here when you save a book with an author.</p>}
      {authors && authors.length > 0 && (
        <ul className="mt-5 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-700 dark:border-slate-800 dark:bg-slate-900">
          {authors.map(({ author, bookCount }) => (
            <li key={author.id} className="flex items-center justify-between gap-4 px-4 py-3">
              <button type="button" onClick={() => onOpen(author.id)} className="wrap-break-word text-left font-medium underline">
                {author.name}
              </button>
              <span className="shrink-0 text-sm">{bookCount} {bookCount === 1 ? "book" : "books"}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
