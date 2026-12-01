import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import type { BookReference, RelatedBook } from "../../application/ports/BookConnectionRepository";
import type { BookConnectionService } from "../../application/services/BookConnectionService";

interface RelatedBooksProps {
  readonly service: BookConnectionService;
  readonly bookId: number;
  readonly onOpen: (id: number) => void;
}

export function RelatedBooks({ service, bookId, onOpen }: RelatedBooksProps) {
  const revision = useSyncExternalStore(service.subscribe, service.getRevision);
  const [data, setData] = useState<{
    related: readonly RelatedBook[];
    candidates: readonly BookReference[];
  } | null>(null);
  const [target, setTarget] = useState("");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([service.listRelated(bookId), service.listCandidates(bookId)]).then(
      ([related, candidates]) => { if (active) setData({ related, candidates }); },
      () => { if (active) setError("Could not load related books."); },
    );
    return () => { active = false; };
  }, [service, bookId, revision]);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!target) return;
    setBusy(true);
    setError("");
    try {
      await service.add(bookId, Number(target), label);
      setLabel("");
      setTarget("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not link these books.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(book: RelatedBook) {
    setBusy(true);
    setError("");
    try {
      await service.remove(book.sourceId, book.targetId);
    } catch {
      setError("Could not remove this link.");
    } finally {
      setBusy(false);
    }
  }

  const field = "rounded-lg border border-slate-400 bg-transparent px-2 py-1";

  return (
    <section aria-labelledby="related-books">
      <h3 id="related-books" className="font-semibold">Related books</h3>
      {error && <p role="alert" className="mt-2">{error}</p>}
      {!data && !error && <p role="status" className="mt-2">Loading related books…</p>}
      {data?.related.length === 0 && <p className="mt-2">No linked books yet.</p>}
      <ul className="mt-2 space-y-2">
        {data?.related.map((book) => (
          <li key={`${book.sourceId}-${book.targetId}`} className="flex flex-wrap items-baseline gap-x-3">
            <button type="button" className="text-left underline" onClick={() => onOpen(book.id)}>{book.title}</button>
            <span className="wrap-break-word text-sm">{book.label || "Related"}</span>
            <button type="button" className="text-sm underline" onClick={() => remove(book)}
              aria-label={`Remove link to ${book.title}`} disabled={busy}>Remove link</button>
          </li>
        ))}
      </ul>
      {!!data?.candidates.length && (
        <form onSubmit={add} className="mt-3">
          <fieldset disabled={busy} className="flex flex-wrap items-end gap-2">
            <label className="grid min-w-0 gap-1 text-sm">Book to link
              <select value={target} onChange={(event) => setTarget(event.target.value)} className={`${field} max-w-xs`} required>
                <option value="">Choose a book</option>
                {data.candidates.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm">Relationship label
              <input value={label} onChange={(event) => setLabel(event.target.value)} className={field} required />
            </label>
            <button type="submit" className={`${field} text-sm font-semibold`}>Link books</button>
          </fieldset>
        </form>
      )}
    </section>
  );
}
