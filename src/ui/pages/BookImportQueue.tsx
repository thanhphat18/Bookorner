import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { ImportEntry } from "../../application/adapters/BookImportAdapter";
import type { AuthorSummary } from "../../application/ports/AuthorRepository";
import type { ImportDuplicate, ImportReview, ReviewedImport } from "../../application/ports/ImportedBookDetails";
import type { AuthorService } from "../../application/services/AuthorService";
import type { BookImportService } from "../../application/services/BookImportService";
import type { BookService } from "../../application/services/BookService";
import type { LibraryService } from "../../application/services/LibraryService";
import type { Book } from "../../domain/entities/Book";
import { formatBookYear } from "../../lib/bookYear";
import { importConfidenceFields, type ImportConfidenceField } from "../../lib/importConfidenceFields";
import { BookImportFields, ImportedAuthors, readImportFields, type PendingImportAuthor } from "../components/BookImportFields";
import { RelatedImportBook } from "../components/RelatedImportBook";

interface QueueRow {
  readonly entry: ImportEntry;
  readonly selected: boolean;
  readonly editing: boolean;
  readonly reviewed?: ReviewedImport;
}

const action = "rounded-lg border border-slate-400 px-3 py-2 text-sm font-semibold disabled:opacity-50";

function message(cause: unknown, fallback: string) {
  return cause instanceof Error ? cause.message : fallback;
}

function signature(warnings: readonly ImportDuplicate[]) {
  return warnings.map(({ token }) => token).sort().join(",");
}

function pendingAuthors(rows: readonly QueueRow[]) {
  const profiles = new Map<string, PendingImportAuthor>();
  for (const row of rows) {
    for (const author of row.reviewed?.book.authorSelections ?? []) {
      if (author.kind === "new" && author.batchKey && !profiles.has(author.batchKey)) {
        profiles.set(author.batchKey, { key: author.batchKey, profile: author.profile });
      }
    }
  }
  return [...profiles.values()];
}

export function BookImportQueue({ entries, service, authors, library, books, onCancel, onDone, onPending }: {
  readonly entries: readonly ImportEntry[];
  readonly service: BookImportService;
  readonly authors: AuthorService;
  readonly library: LibraryService;
  readonly books: BookService;
  readonly onCancel: () => void;
  readonly onDone: () => void;
  readonly onPending: (pending: boolean) => void;
}) {
  const [rows, setRows] = useState<readonly QueueRow[]>(() => entries.map((entry) => ({
    entry, selected: !!entry.draft, editing: false,
  })));
  const [directory, setDirectory] = useState<readonly AuthorSummary[]>();
  const [directoryError, setDirectoryError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [checked, setChecked] = useState<{
    readonly requested: readonly ReviewedImport[];
    readonly results: Map<number, ImportReview>;
  }>();
  const [checkError, setCheckError] = useState("");
  const [approvals, setApprovals] = useState<ReadonlyMap<number, string>>(() => new Map());
  const [busy, setBusy] = useState(false);
  const [undelivered, setUndelivered] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<{ readonly created: number; readonly skipped: number }>();
  const [existing, setExisting] = useState<number>();
  const inFlight = useRef(false);
  const pending = useRef<ReturnType<BookImportService["prepare"]> | null>(null);
  const selected = rows.filter((row) => row.selected);
  const reviewed = useMemo(() => rows.flatMap((row) => row.selected && row.reviewed ? [row.reviewed] : []), [rows]);
  const candidates = useMemo(() => rows.flatMap(({ entry, selected, editing, reviewed }): ReviewedImport[] => {
    if (!selected || editing || !entry.draft) return [];
    return [reviewed ?? {
      key: entry.key, book: entry.draft.book, notes: [], genres: [], tags: [], links: [], acknowledgements: [],
    }];
  }), [rows]);
  const batchAuthors = useMemo(() => pendingAuthors(rows), [rows]);
  const reports = checked?.requested === candidates ? checked.results : undefined;

  useEffect(() => {
    let active = true;
    setDirectoryError(false);
    authors.list().then(
      (result) => { if (active) setDirectory(result); },
      () => { if (active) setDirectoryError(true); },
    );
    return () => { active = false; };
  }, [authors, attempt]);

  useEffect(() => {
    if (!candidates.length) return;
    let active = true;
    setCheckError("");
    Promise.resolve().then(() => service.review(candidates)).then(
      (results) => {
        if (active) setChecked({ requested: candidates, results: new Map(results.map((item) => [item.key, item])) });
      },
      (cause) => { if (active) setCheckError(message(cause, "Could not check the imported books.")); },
    );
    return () => { active = false; };
  }, [service, candidates, attempt]);

  function updateRow(key: number, update: (row: QueueRow) => QueueRow) {
    setRows((current) => current.map((row) => row.entry.key === key ? update(row) : row));
  }

  const canSave = reviewed.length > 0 && reviewed.length === selected.length && selected.every(({ entry }) => {
    const report = reports?.get(entry.key);
    return report && !report.errors.length
      && (!report.warnings.length || approvals.get(entry.key) === signature(report.warnings));
  });

  async function save() {
    if (inFlight.current || (!pending.current && !canSave)) return;
    inFlight.current = true;
    setBusy(true);
    onPending(true);
    setError("");
    try {
      pending.current ??= service.prepare(reviewed.map((entry) => ({
        ...entry, acknowledgements: reports?.get(entry.key)?.warnings.map(({ token }) => token) ?? [],
      })), rows.length - reviewed.length);
      const result = await service.save(pending.current);
      pending.current = null;
      setUndelivered(false);
      onPending(false);
      if (result.kind === "saved") setSaved(result);
      else if (result.kind === "review") {
        setChecked({ requested: candidates, results: new Map(result.entries.map((item) => [item.key, item])) });
        setError("Review the current author, link, or duplicate warnings before saving.");
      } else {
        setError(`The batch was rolled back. ${result.message}`);
      }
    } catch (cause) {
      if (pending.current) {
        setUndelivered(true);
        setError("The save result could not be confirmed. Retry this request to recover the result without adding any books twice.");
      } else {
        onPending(false);
        setError(message(cause, "Could not validate the selected books."));
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  if (saved) return (
    <section aria-labelledby="import-complete">
      <h2 id="import-complete" className="text-3xl font-semibold">Import complete</h2>
      <p className="mt-4" role="status">Created {saved.created} {saved.created === 1 ? "book" : "books"}. Skipped {saved.skipped}.</p>
      <button type="button" className={`mt-4 ${action}`} onClick={onDone}>Back to Library</button>
    </section>
  );

  return (
    <>
      <section aria-labelledby="import-review" hidden={existing !== undefined}>
        <h2 id="import-review" className="text-3xl font-semibold">Review imported books</h2>
        <p className="mt-3" role="status">{selected.length} of {rows.length} selected</p>
        {directoryError && <p role="alert">Could not load authors. <button type="button" className="state-action" disabled={busy || undelivered}
          onClick={() => setAttempt((current) => current + 1)}>Retry loading authors</button></p>}
        {checkError && candidates.length > 0 && <p role="alert">{checkError} <button type="button" className="state-action"
          disabled={busy || undelivered} onClick={() => setAttempt((current) => current + 1)}>Retry duplicate check</button></p>}
        <fieldset disabled={busy || undelivered} className="mt-4 space-y-3">
          {rows.map((row) => (
            <ReviewRow key={row.entry.key} row={row} report={reports?.get(row.entry.key)} authors={directory}
              pendingAuthors={batchAuthors} library={library} approved={approvals.get(row.entry.key)}
              onUpdate={(update) => updateRow(row.entry.key, update)}
              onValidate={(source) => service.revalidate(row.entry.key, row.entry.version, source)}
              onApprove={(value) => setApprovals((current) => new Map(current).set(row.entry.key, value))}
              onOpen={setExisting} />
          ))}
        </fieldset>
        {error && <p role="alert" className="mt-4">{error}</p>}
        <div className="mt-5 flex gap-3">
          <button type="button" className={`${action} bg-indigo-700 text-white`}
            disabled={busy || (!undelivered && !canSave)} onClick={() => void save()}>
            {busy ? "Saving…" : undelivered ? "Retry save" : "Save selected books"}
          </button>
          <button type="button" className={action} disabled={busy || undelivered} onClick={onCancel}>Cancel import</button>
        </div>
      </section>
      {existing !== undefined && <ExistingBook id={existing} books={books} onBack={() => setExisting(undefined)} />}
    </>
  );
}

function ReviewRow({ row, report, authors, pendingAuthors, library, approved, onUpdate, onValidate, onApprove, onOpen }: {
  readonly row: QueueRow;
  readonly report?: ImportReview;
  readonly authors?: readonly AuthorSummary[];
  readonly pendingAuthors: readonly PendingImportAuthor[];
  readonly library: LibraryService;
  readonly approved?: string;
  readonly onUpdate: (update: (row: QueueRow) => QueueRow) => void;
  readonly onValidate: (source: string) => ImportEntry;
  readonly onApprove: (value: string) => void;
  readonly onOpen: (id: number) => void;
}) {
  const { entry } = row;
  const draft = entry.draft;
  const [formDraft, setFormDraft] = useState(draft);
  const [source, setSource] = useState(entry.source);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [open, setOpen] = useState(entry.key === 0 || !draft);
  const [opened, setOpened] = useState(open);
  const warnings = report?.warnings ?? [];
  const status = !draft ? "Invalid" : !row.reviewed || !report || report.errors.length ? "Needs review"
    : warnings.length && approved !== signature(warnings) ? "Possible duplicate" : "Ready";
  const pending = pendingAuthors.filter(({ key }) => !key.startsWith(`${entry.key}-`));
  const confidence = importConfidenceFields(draft?.confidenceNotes ?? "");
  const label = (caption: string, ...fields: ImportConfidenceField[]) =>
    fields.some((field) => confidence.has(field)) ? <>{caption} <strong className="text-amber-700 dark:text-amber-300">Verify me</strong></> : caption;

  function markDirty() {
    if (row.reviewed) onUpdate((current) => ({ ...current, reviewed: undefined }));
  }

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || row.editing) return;
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      const { authorSelections, details } = readImportFields(form, draft, entry.key, pending);
      const links = draft.relatedBooks.flatMap((suggestion, index) => {
        const choice = form.get(`related-target-${index}`);
        return choice ? [{ targetId: Number(choice), relation: suggestion.relation?.trim() || null }] : [];
      });
      const reviewed = {
        ...details, links, key: entry.key, book: { ...draft.book, authorSelections }, acknowledgements: [],
      };
      onUpdate((current) => ({ ...current, reviewed }));
    } catch (cause) {
      setError(message(cause, "Could not review this entry."));
    }
  }

  return (
    <div className="rounded-xl border border-slate-300 p-3 dark:border-slate-700">
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={row.selected} disabled={!draft || (row.editing && !row.selected)}
          onChange={(event) => onUpdate((current) => ({ ...current, selected: event.target.checked }))} />
        Select entry {entry.key + 1}
      </label>
      <details className="mt-2" open={open} onToggle={(event) => {
        const next = event.currentTarget.open;
        setOpen(next);
        if (next) setOpened(true);
      }}>
        <summary className="cursor-pointer font-semibold">{draft?.book.title ?? `Entry ${entry.key + 1}`} · {status}</summary>
        {(opened || open) && <div className="mt-3 space-y-3">
          {!!entry.errors.length && <ul className="list-disc pl-5 text-sm" role="alert">
            {entry.errors.map((issue) => <li key={issue}>{issue}</li>)}
          </ul>}
          <details open={!draft || row.editing}>
            <summary className="cursor-pointer font-medium">Edit book fields (JSON)</summary>
            <label className="block">Entry {entry.key + 1} JSON
              <textarea aria-label={`Entry ${entry.key + 1} JSON`} className="mt-1 block w-full rounded border border-slate-400 bg-transparent p-2 font-mono text-sm"
                rows={8} spellCheck={false} value={source} onChange={(event) => {
                  setSource(event.target.value);
                  onUpdate((current) => ({ ...current, editing: true, reviewed: undefined }));
                }} />
            </label>
            <button type="button" className={`mt-2 ${action}`} onClick={() => {
              const next = onValidate(source);
              if (next.draft) {
                const suggestions = (draft: typeof formDraft) => draft && [
                  draft.authors, draft.genres, draft.tags, draft.ideaNote, draft.quotes, draft.relatedBooks,
                ];
                if (JSON.stringify(suggestions(next.draft)) !== JSON.stringify(suggestions(formDraft))) {
                  setRevision((previous) => previous + 1);
                }
                setFormDraft(next.draft);
              }
              setError("");
              onUpdate((current) => ({
                entry: next, selected: current.selected && !!next.draft, editing: false,
              }));
            }}>Revalidate entry {entry.key + 1}</button>
          </details>
          {draft && <>
            <dl className="grid gap-2 sm:grid-cols-2">
              {([
                ["title", "Title", draft.book.title],
                ["composedYear", "Composed year", formatBookYear(draft.book.composedYear ?? null)],
                ["publishedYear", "Published year (edition)", formatBookYear(draft.book.publishedYear ?? null)],
                ["publisher", "Publisher", draft.book.publisher],
                ["language", "Language", draft.book.language],
                ["pageCount", "Page count", draft.book.pageCount],
                ["summary", "Summary", draft.book.summary],
                ["context", "Context", draft.book.context],
              ] as const).map(([field, caption, value]) => <div key={field}>
                <dt className="font-medium">{label(caption, field)}</dt>
                <dd className="whitespace-pre-wrap wrap-break-word">{value ?? "Unknown"}</dd>
              </div>)}
            </dl>
            {!!draft.confidenceNotes && <p className="whitespace-pre-wrap wrap-break-word text-sm"><strong>Confidence notes </strong>{draft.confidenceNotes}</p>}
            {[draft.book.subtitle, draft.book.isbn, draft.book.seriesName, draft.book.seriesNumber].some((value) => value != null)
              && <p className="text-sm">The legacy subtitle, ISBN, and series fields supplied in this entry will be kept in archives.</p>}
            {draft.omittedRelatedBooks && <p className="text-sm">Some older related-book suggestions could not be read and will remain unlinked. Check the entry JSON.</p>}
          </>}
          {formDraft && <form hidden={!draft} key={revision} className="space-y-3" onSubmit={review} onChange={markDirty}>
            {!!formDraft.authors.length && (authors ? <ImportedAuthors draft={formDraft} label={label} authors={authors}
              pending={pending} onChange={markDirty} /> : <p>Load saved authors before reviewing this entry.</p>)}
            <BookImportFields draft={formDraft} label={label} />
            {!!formDraft.relatedBooks.length && <fieldset>
              <legend className="font-medium">{label("Related-book suggestions", "relatedBooks")}</legend>
              <ul className="space-y-3">{formDraft.relatedBooks.map((suggestion, index) => (
                <RelatedImportBook key={index} suggestion={suggestion} index={index} library={library} />
              ))}</ul>
            </fieldset>}
            {error && <p role="alert">{error}</p>}
            <button type="submit" disabled={!draft || row.editing || (!!formDraft.authors.length && !authors)} className={action}>
              {row.reviewed ? "Reviewed" : "Review this book"}
            </button>
          </form>}
          {!!report?.errors.length && <ul role="alert" className="list-disc pl-5">
            {report.errors.map((issue) => <li key={issue}>{issue}</li>)}
          </ul>}
          {!!warnings.length && <section className="space-y-2 rounded border border-amber-500 p-3">
            <h3 className="font-semibold">Possible duplicate books</h3>
            <ul className="space-y-2">{warnings.map((warning) => <li key={warning.token}>
              <p>{warning.title}{warning.authors.length > 0 && ` · ${warning.authors.join(", ")}`}
                {warning.entryKey !== null && ` · entry ${warning.entryKey + 1}`} · {warning.reason}</p>
              <p className="text-sm">Edition year {formatBookYear(warning.editionYear)}
                {warning.publisher && ` · ${warning.publisher}`}{warning.language && ` · ${warning.language}`}</p>
              {warning.bookId !== null && <button type="button" className="state-action" onClick={() => {
                if (warning.bookId !== null) onOpen(warning.bookId);
              }}>Open existing</button>}
            </li>)}</ul>
            <button type="button" className={action}
              disabled={!row.reviewed} onClick={() => onApprove(signature(warnings))}>{approved === signature(warnings) ? "Separate edition confirmed" : "Create separate edition"}</button>
            <button type="button" className={`ml-2 ${action}`} onClick={() => onUpdate((current) => ({ ...current, selected: false }))}>Skip</button>
          </section>}
        </div>}
      </details>
    </div>
  );
}

function ExistingBook({ id, books, onBack }: { readonly id: number; readonly books: BookService; readonly onBack: () => void }) {
  const [book, setBook] = useState<Book>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    books.get(id).then(
      (result) => { if (active) setBook(result); },
      (cause) => { if (active) setError(message(cause, "Could not open this book.")); },
    );
    return () => { active = false; };
  }, [books, id]);

  return <section aria-label="Existing book details">
    <button type="button" className="state-action" onClick={onBack}>Back to import review</button>
    {error && <p role="alert">{error}</p>}
    {!book && !error && <p role="status">Loading book…</p>}
    {book && <>
      <h2 className="mt-4 text-3xl font-semibold">{book.details.title}</h2>
      <p>{book.details.authorNames.join(", ")}</p>
      <dl className="mt-3 grid gap-2 sm:grid-cols-2">
        {([
          ["Composed year", formatBookYear(book.details.composedYear)],
          ["Published year (edition)", formatBookYear(book.details.publishedYear)],
          ["Publisher", book.details.publisher],
          ["Language", book.details.language],
          ["Page count", book.details.pageCount],
          ["Summary", book.details.summary],
          ["Context", book.details.context],
        ] as const).map(([label, value]) => <div key={label}>
          <dt className="font-medium">{label}</dt><dd className="whitespace-pre-wrap wrap-break-word">{value ?? "Unknown"}</dd>
        </div>)}
      </dl>
    </>}
  </section>;
}
