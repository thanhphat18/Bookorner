import { useEffect, useState, useSyncExternalStore } from "react";
import type { BookConnectionService } from "../../application/services/BookConnectionService";
import type { ReadNextBook } from "../../application/ports/BookConnectionRepository";

export function ReadNextShelf({ service, onOpen }: {
  readonly service: BookConnectionService;
  readonly onOpen: (id: number) => void;
}) {
  const revision = useSyncExternalStore(service.subscribe, service.getRevision);
  const [books, setBooks] = useState<readonly ReadNextBook[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    service.listReadNext().then(
      (result) => { if (active) { setBooks(result); setError(false); } },
      () => { if (active) setError(true); },
    );
    return () => { active = false; };
  }, [service, revision]);

  return (
    <section aria-labelledby="read-next" className="mt-6 rounded-xl border border-slate-300 p-4 dark:border-slate-700">
      <h3 id="read-next" className="text-lg font-semibold">Read Next</h3>
      {error && <p role="alert" className="mt-2">Could not load Read Next.</p>}
      {!books && !error && <p role="status" className="mt-2">Loading Read Next…</p>}
      {books?.length === 0 && <p className="mt-2">Link a Want to read book to a finished book to see it here.</p>}
      <ul className="mt-2 flex flex-wrap gap-3">
        {books?.map(({ id, title, finishedCount }) => (
          <li key={id} className="rounded-lg bg-indigo-50 p-3 dark:bg-indigo-950">
            <button type="button" className="text-left font-medium underline" onClick={() => onOpen(id)}>{title}</button>
            <p className="text-sm">Linked to {finishedCount} finished {finishedCount === 1 ? "book" : "books"}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
