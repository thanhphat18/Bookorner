import { useEffect, useState } from "react";
import type { AuthorService } from "../../application/services/AuthorService";
import { possibleDuplicateIds, searchAuthors } from "../../application/services/authorLookup";
import type { AuthorSummary } from "../../application/ports/AuthorRepository";
import { AuthorContext } from "../components/AuthorLookup";

export function AuthorsPage({ service, onOpen }: {
  readonly service: AuthorService;
  readonly onOpen: (id: number, action?: "edit" | "merge" | "delete") => void;
}) {
  const [authors, setAuthors] = useState<readonly AuthorSummary[] | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  const [onlyDuplicates, setOnlyDuplicates] = useState(false);

  useEffect(() => {
    let active = true;
    service.list().then(
      (result) => { if (active) setAuthors(result); },
      () => { if (active) setError(true); },
    );
    return () => { active = false; };
  }, [service, attempt]);

  const duplicateIds = onlyDuplicates && authors ? possibleDuplicateIds(authors) : null;
  const visible = authors && searchAuthors(authors, query).filter(({ author }) => !duplicateIds || duplicateIds.has(author.id));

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
      {authors && authors.length > 0 && <>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="block text-sm font-medium">Search authors
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)}
              className="mt-1 block rounded-lg border border-slate-400 bg-transparent px-3 py-2" />
          </label>
          <button type="button" className="rounded-lg border border-slate-400 px-3 py-2 text-sm font-semibold aria-pressed:bg-indigo-100 dark:aria-pressed:bg-indigo-900"
            aria-pressed={onlyDuplicates} onClick={() => setOnlyDuplicates((previous) => !previous)}>Possible duplicates</button>
        </div>
        {onlyDuplicates && <p className="mt-2 text-sm">Similar spellings suggest a review. Open each author to compare their profile and books.</p>}
        {!visible?.length && <p role="status" className="page-state mt-4">No authors match these filters.</p>}
        {!!visible?.length && <ul className="mt-5 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-700 dark:border-slate-800 dark:bg-slate-900">
          {visible.map((entry) => (
            <li key={entry.author.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
              <div>
                <button type="button" onClick={() => onOpen(entry.author.id)} className="wrap-break-word text-left font-semibold underline">
                  {entry.author.name}
                </button>
                <AuthorContext entry={entry} />
              </div>
              <div className="flex gap-3">
                {(["edit", "merge", "delete"] as const).map((action) => <button key={action} type="button"
                  className="state-action capitalize" aria-label={`${action} ${entry.author.name} (#${entry.author.id})`}
                  onClick={() => onOpen(entry.author.id, action)}>{action}</button>)}
              </div>
            </li>
          ))}
        </ul>}
      </>}
    </section>
  );
}
