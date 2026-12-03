import { useEffect, useState } from "react";
import { authorProfileFields, type AuthorBook, type AuthorProfile, type AuthorProfileChoices, type AuthorProfileField, type AuthorSummary } from "../../application/ports/AuthorRepository";
import type { AuthorService } from "../../application/services/AuthorService";
import { formatBookYear } from "../../lib/bookYear";
import { AuthorLookup } from "./AuthorLookup";

const captions: Record<AuthorProfileField, string> = {
  name: "Name", bio: "Biography", nationality: "Nationality", bornYear: "Birth year", diedYear: "Death year",
};
const button = "rounded-lg border border-slate-400 px-3 py-2 text-sm font-semibold disabled:opacity-50";

function display(value: string | number | null) {
  return typeof value === "number" ? formatBookYear(value) : value ?? "Unknown";
}

function Books({ label, books }: { readonly label: string; readonly books: readonly AuthorBook[] }) {
  return <section>
    <h3 className="font-semibold">{label} ({books.length})</h3>
    {books.length > 0 ? <ul className="list-disc pl-5">
      {books.map(({ id, title }) => <li key={id}>{title}</li>)}
    </ul> : <p>No linked books.</p>}
  </section>;
}

export function AuthorChanges({ service, mode, source, onCancel, onSaved }: {
  readonly service: AuthorService;
  readonly mode: "merge" | "delete";
  readonly source: AuthorProfile;
  readonly onCancel: () => void;
  readonly onSaved: (targetId: number | null) => void;
}) {
  const [options, setOptions] = useState<readonly AuthorSummary[] | null>(null);
  const [target, setTarget] = useState<AuthorProfile | null>(null);
  const [detach, setDetach] = useState(false);
  const [choices, setChoices] = useState<Partial<AuthorProfileChoices>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (mode === "delete" && source.books.length === 0) return;
    let active = true;
    service.list().then(
      (items) => { if (active) setOptions(items.filter(({ author }) => author.id !== source.author.id)); },
      () => { if (active) setError("Could not load saved authors."); },
    );
    return () => { active = false; };
  }, [mode, service, source, attempt]);

  async function chooseTarget(id: number) {
    setBusy(true);
    setError("");
    try {
      setTarget(await service.get(id));
      setChoices({});
      setDetach(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load the selected author.");
    } finally {
      setBusy(false);
    }
  }

  const conflicts = target ? authorProfileFields.filter((field) =>
    source.author[field] !== target.author[field] && source.author[field] != null && target.author[field] != null) : [];
  const ready = mode === "merge"
    ? target !== null && conflicts.every((field) => choices[field])
    : source.books.length === 0 || detach || target !== null;
  const distinct = target ? new Set([...source.books, ...target.books].map(({ id }) => id)).size : 0;
  const authorless = detach ? source.books.filter(({ authorCount }) => authorCount === 1) : [];

  async function confirm() {
    if (!ready || busy) return;
    setBusy(true);
    setError("");
    try {
      if (mode === "merge" && target) {
        const use = (field: AuthorProfileField) => choices[field]
          ?? (target.author[field] == null && source.author[field] != null ? "source" : "target");
        await service.merge(source, target, {
          name: use("name"), bio: use("bio"), nationality: use("nationality"),
          bornYear: use("bornYear"), diedYear: use("diedYear"),
        });
        onSaved(target.author.id);
      } else if (mode === "delete") {
        await service.delete(source, target);
        onSaved(null);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save these changes.");
    } finally {
      setBusy(false);
    }
  }

  function resetTarget() {
    setTarget(null);
    setDetach(false);
    setError("");
  }

  return (
    <fieldset disabled={busy} className="mt-5 space-y-4 rounded-xl border border-slate-300 p-4 dark:border-slate-700">
      <legend className="font-semibold">{mode === "merge" ? "Merge duplicate" : "Delete author"}</legend>
      {error && <p role="alert">{error} {!options && (mode === "merge" || source.books.length > 0) && <button type="button" className="state-action"
        onClick={() => { setError(""); setAttempt((value) => value + 1); }}>Retry</button>}</p>}
      <Books label={`${source.author.name} (#${source.author.id})`} books={source.books} />
      {mode === "delete" && source.books.length > 0 && !target && !detach && (
        <button type="button" className={button} onClick={() => { setError(""); setDetach(true); }}>Detach this author from the listed books</button>
      )}
      {!target && !detach && (mode === "merge" || source.books.length > 0) && (
        <section>
          <h3 className="mb-2 font-semibold">{mode === "merge" ? "Choose the surviving author" : "Or reassign these books to an existing author"}</h3>
          {options ? <AuthorLookup authors={options} initialQuery={mode === "merge" ? source.author.name : ""}
            onPick={({ author }) => void chooseTarget(author.id)} /> : !error && <p role="status">Loading authors…</p>}
        </section>
      )}
      {target && <>
        <Books label={`${target.author.name} (#${target.author.id})`} books={target.books} />
        <p>{target.author.name} (#{target.author.id}) will have {distinct} distinct {distinct === 1 ? "book" : "books"}.</p>
        <button type="button" className="state-action" onClick={resetTarget}>Change selected author</button>
      </>}
      {target && mode === "merge" && <>
        <h3 className="font-semibold">Profile to keep</h3>
        <dl className="grid gap-2">
          {authorProfileFields.map((field) => {
            const sourceValue = source.author[field];
            const targetValue = target.author[field];
            const differs = conflicts.includes(field);
            return <div key={field}>
              <dt className="font-medium">{captions[field]}{differs && " differs"}</dt>
              <dd className="wrap-break-word">{differs ? (
                <fieldset className="mt-1 space-y-1">
                  <legend className="sr-only">{captions[field]} to keep</legend>
                  {(["source", "target"] as const).map((side) => <label key={side} className="flex items-start gap-2">
                    <input className="mt-1" type="radio" name={`keep-${field}`} checked={choices[field] === side}
                      onChange={() => setChoices((current) => ({ ...current, [field]: side }))} />
                    <span>#{side === "source" ? source.author.id : target.author.id} {display(side === "source" ? sourceValue : targetValue)}</span>
                  </label>)}
                </fieldset>
              ) : display(targetValue ?? sourceValue)}</dd>
            </div>;
          })}
        </dl>
      </>}
      {detach && <>
        <p>This author will be removed from {source.books.length} {source.books.length === 1 ? "book" : "books"}.</p>
        {authorless.length > 0 && <div role="alert" className="rounded border border-amber-500 p-2">
          <Books label="Books that will have no authors" books={authorless} />
        </div>}
        <button type="button" className="state-action" onClick={resetTarget}>Change deletion choice</button>
      </>}
      <div className="flex gap-3">
        <button type="button" className={button} disabled={!ready} onClick={() => void confirm()}>
          {mode === "merge" ? "Confirm merge" : "Confirm delete author"}
        </button>
        <button type="button" className={button} onClick={onCancel}>Cancel</button>
      </div>
    </fieldset>
  );
}
