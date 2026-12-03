import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { ImportEntry } from "../../application/adapters/BookImportAdapter";
import type { LibraryService } from "../../application/services/LibraryService";
import { BookImportQueue } from "./BookImportQueue";
import type { BookImportService } from "../../application/services/BookImportService";
import type { AuthorSummary } from "../../application/ports/AuthorRepository";
import type { AuthorService } from "../../application/services/AuthorService";
import type { AuthorSelection } from "../../domain/entities/AuthorSelection";
import { AuthorLookup } from "../components/AuthorLookup";
import { readBookYear } from "../../lib/bookYear";
import { isBookYear } from "../../domain/value-objects/PublishedYear";
import type { CoverChange } from "../../application/ports/CoverStorage";
import type { CoverService } from "../../application/services/CoverService";
import type { BookService } from "../../application/services/BookService";
import { bookFormats, bookSourceTypes, type Book, type BookInput } from "../../domain/entities/Book";
import { NotFoundError } from "../../domain/errors/NotFoundError";
import { ValidationError } from "../../domain/errors/ValidationError";
import { readingStatuses } from "../../domain/value-objects/ReadingStatus";

import { formatLabels, sourceTypeLabels } from "../components/BookPresentation";
import { BookImportPaste } from "../components/BookImportPaste";
import { isCommandKey } from "../keyboard";
import { CoverPicker, type CoverDraft } from "../components/CoverPicker";

interface PageProps {
  readonly service: BookService;
  readonly authorService: AuthorService;
  readonly covers: CoverService;
  readonly bookId: number | null;
  readonly onClose: () => void;
  readonly importService?: BookImportService;
  readonly library: LibraryService;
  readonly onImportPending: (pending: boolean) => void;
}

export function BookFormPage({ service, authorService, covers, bookId, onClose, importService, library, onImportPending }: PageProps) {
  const [pasting, setPasting] = useState(false);
  const [preview, setPreview] = useState<readonly ImportEntry[]>();
  const [book, setBook] = useState<Book | null>(null);
  const [loadError, setLoadError] = useState("");
  const [recovery, setRecovery] = useState("");
  const [recoveryError, setRecoveryError] = useState("");
  const checkingRecovery = useRef(false);

  async function beginImport() {
    if (!importService || checkingRecovery.current) return;
    setRecovery("");
    setRecoveryError("");
    checkingRecovery.current = true;
    try {
      const previous = importService.pendingRequest();
      if (previous) {
        const result = await importService.recover(previous);
        setRecovery(result
          ? `Previous import completed. Created ${result.created}, skipped ${result.skipped}.`
          : "The previous import did not commit. Paste the JSON again to review it.");
        return;
      }
      setPasting(true);
    } catch {
      setRecoveryError("Could not check the last import. Try Import AI JSON again.");
    } finally {
      checkingRecovery.current = false;
    }
  }

  useEffect(() => {
    if (bookId === null) return;
    let active = true;
    service.get(bookId).then(
      (book) => { if (active) setBook(book); },
      (error: unknown) => {
        if (active) {
          setLoadError(error instanceof NotFoundError ? error.message : "Could not load this book.");
        }
      },
    );
    return () => { active = false; };
  }, [bookId, service]);

  if (bookId !== null && book === null) {
    return (
      <section aria-labelledby="edit-heading">
        <h2 id="edit-heading" className="text-3xl font-semibold">Edit book</h2>
        {loadError ? (
          <>
            <p role="alert" className="page-state mt-4">{loadError}</p>
            <button type="button" onClick={onClose} className="mt-4 underline">Back to Library</button>
          </>
        ) : <p role="status" className="page-state mt-4">Loading book…</p>}
      </section>
    );
  }

  return (
    <>
      <div hidden={pasting || preview !== undefined}>
        {recovery && <p role="status" className="page-state mb-4">{recovery}</p>}
        {recoveryError && <p role="alert" className="page-state mb-4">{recoveryError}</p>}
        <BookEditor service={service} authorService={authorService} covers={covers} bookId={bookId}
          initial={book?.details} onClose={onClose}
          onBeginImport={importService ? () => void beginImport() : undefined} />
      </div>
      {pasting && importService && (
        <BookImportPaste service={importService} onCancel={() => setPasting(false)} onPreview={(entries) => {
          setPreview(entries);
          setPasting(false);
        }} />
      )}
      {preview && importService && (
        <BookImportQueue entries={preview} service={importService} authors={authorService} library={library}
          books={service} onCancel={() => setPreview(undefined)} onDone={onClose} onPending={onImportPending} />
      )}
    </>
  );
}

interface EditorProps extends Pick<PageProps, "service" | "authorService" | "covers" | "bookId" | "onClose"> {
  readonly initial?: BookInput;
  readonly onBeginImport?: () => void;
}

const control = "mt-1 w-full rounded-lg border border-slate-400 bg-white px-3 py-2 text-base dark:bg-slate-900";
const button = "rounded-lg px-4 py-2 font-semibold disabled:opacity-50";

function inputFromForm(data: FormData, initial: BookInput | undefined): BookInput {
  const text = (name: string) => String(data.get(name) ?? "").trim();
  const optional = (name: string) => text(name) || null;
  const number = (name: string) => text(name) === "" ? null : Number(text(name));
  const format = bookFormats.find((option) => option === text("format")) ?? null;
  const sourceType = bookSourceTypes.find((option) => option === text("sourceType")) ?? null;
  const status = readingStatuses.find((option) => option === text("status"));

  const editionText = text("publishedYear");
  const storedEdition = initial?.publishedYear ?? null;
  const publishedYear = storedEdition !== null && editionText === String(storedEdition)
    ? storedEdition : readBookYear(editionText);

  return {
    title: text("title"),
    language: optional("language"),
    publisher: optional("publisher"),
    publishedYear,
    composedYear: readBookYear(text("composedYear")),
    editionYearConfirmed: data.has("confirmEditionYear") ? true : undefined,
    pageCount: number("pageCount"),
    format,
    status,
    rating: number("rating"),
    startedOn: optional("startedOn"),
    finishedOn: optional("finishedOn"),
    sourceType,
    sourceDetail: optional("sourceDetail"),
    location: optional("location"),
    summary: optional("summary"),
    context: optional("context"),
    keyTakeaway: optional("keyTakeaway"),
  };
}

function Group({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <fieldset className="rounded-xl border border-slate-300 p-4 dark:border-slate-700">
      <legend className="px-2 font-semibold">{title}</legend>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

interface FieldProps {
  readonly label: ReactNode;
  readonly name: string;
  readonly value?: string | number | null;
  readonly type?: "date" | "number" | "text";
  readonly step?: string;
  readonly required?: boolean;
  readonly help?: string;
}

function Field({ label, name, value, type = "text", step, required, help }: FieldProps) {
  return (
    <label className="text-sm font-medium">
      {label}
      <input className={control} name={name} type={type} step={step} required={required} defaultValue={value ?? ""}
        aria-describedby={help ? `${name}-help` : undefined} />
      {help && <span id={`${name}-help`} className="mt-1 block text-sm font-normal">{help}</span>}
    </label>
  );
}

function Area({ label, name, value }: FieldProps) {
  return (
    <label className="text-sm font-medium sm:col-span-2">
      {label}
      <textarea className={control} name={name} rows={3} defaultValue={value ?? ""} />
    </label>
  );
}

function Select({ label, name, value, options }: FieldProps & { readonly options: ReadonlyArray<readonly [string, string]> }) {
  return (
    <label className="text-sm font-medium">
      {label}
      <select className={control} name={name} defaultValue={value ?? ""}>
        {options.map(([key, caption]) => <option key={key} value={key}>{caption}</option>)}
      </select>
    </label>
  );
}

function BookEditor({
  service, authorService, covers, bookId, initial, onClose, onBeginImport,
}: EditorProps) {
  const form = useRef<HTMLFormElement>(null);
  const [selections, setSelections] = useState<readonly AuthorSelection[]>(initial?.authorSelections ?? []);
  const [authors, setAuthors] = useState<readonly AuthorSummary[] | null>(null);
  const [authorError, setAuthorError] = useState(false);
  const [authorAttempt, setAuthorAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    authorService.list().then(
      (result) => { if (active) setAuthors(result); },
      () => { if (active) setAuthorError(true); },
    );
    return () => { active = false; };
  }, [authorService, authorAttempt]);
  const editionYear = initial?.publishedYear ?? null;
  const unconfirmedEdition = editionYear !== null && !initial?.editionYearConfirmed;
  useEffect(() => { form.current?.querySelector<HTMLInputElement>('input[name="title"]')?.focus(); }, []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const [cover, setCover] = useState<CoverDraft>();
  const [picking, setPicking] = useState(false);
  const [coverError, setCoverError] = useState("");

  async function pickCover() {
    setPicking(true);
    setCoverError("");
    try {
      const selected = await covers.pick();
      if (selected) setCover(selected);
    } catch {
      setCoverError("Could not open the cover picker. Try again.");
    } finally {
      setPicking(false);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || picking) return;
    const input = inputFromForm(new FormData(event.currentTarget), initial);
    void persist({ ...input, authorSelections: selections });
  }

  async function persist(input: BookInput) {
    const coverChange: CoverChange | undefined = cover
      ? { kind: "replace", source: cover.source }
      : cover === null ? { kind: "remove" } : undefined;
    setSaving(true);
    setError("");
    try {
      if (bookId !== null) {
        await service.update(bookId, input, coverChange);
      } else {
        await service.create(input, coverChange);
      }
      onClose();
    } catch (cause) {
      setError(cause instanceof ValidationError || cause instanceof NotFoundError
        ? cause.message
        : coverChange?.kind === "replace"
          ? "Could not save this book with the selected image. Your changes are still in the form. Check the image or choose another one."
          : "Could not save this book. Your changes are still in the form.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="book-form-heading">
      <h2 id="book-form-heading" className="text-3xl font-semibold tracking-tight">
        {bookId === null ? "Add book" : "Edit book"}
      </h2>
      {onBeginImport && (
        <button type="button" className="mt-3 text-sm font-medium underline" onClick={onBeginImport}
          disabled={saving || picking}>Import AI JSON</button>
      )}
      <form ref={form} className="mt-5 space-y-4" onSubmit={save} onKeyDown={(event) => {
        if (!isCommandKey(event.nativeEvent, "s")) return;
        event.preventDefault();
        if (!saving && !picking) event.currentTarget.requestSubmit();
      }}>
        <fieldset disabled={saving || picking} className="space-y-4">
          <Group title="Identity">
            <Field label="Title (required)" name="title" value={initial?.title} required />
            <fieldset className="space-y-2 sm:col-span-2">
              <legend className="text-sm font-medium">Authors</legend>
              {authorError && <p role="alert">Could not load saved authors.{" "}
                <button type="button" className="state-action" onClick={() => {
                  setAuthorError(false);
                  setAuthorAttempt((previous) => previous + 1);
                }}>Retry</button>
              </p>}
              {!authors && !authorError && <p role="status">Loading authors…</p>}
              {selections.length > 0 && <ul className="space-y-1">
                {selections.map((choice, index) => {
                  const saved = choice.kind === "existing" ? authors?.find(({ author }) => author.id === choice.id)?.author : null;
                  const caption = choice.kind === "existing"
                    ? `${saved?.name ?? "Saved author"} (#${choice.id})` : `${choice.profile.name} (new)`;
                  return <li key={index} className="flex items-center gap-3">
                    <span>{caption}</span>
                    <button type="button" className="state-action" aria-label={`Remove ${caption}`}
                      onClick={() => setSelections((previous) => previous.filter((_, i) => i !== index))}>Remove</button>
                  </li>;
                })}
              </ul>}
              {authors && <AuthorLookup showAllOnEmpty={false} authors={authors.filter(({ author }) =>
                !selections.some((choice) => choice.kind === "existing" && choice.id === author.id))}
                onPick={({ author }) => setSelections((previous) => [...previous, { kind: "existing", id: author.id }])}
                onNew={(name) => setSelections((previous) => [...previous, {
                  kind: "new", profile: { name, bio: null, nationality: null, bornYear: null, diedYear: null },
                }])} />}
            </fieldset>
            <Field label="Language" name="language" value={initial?.language} />
            <Field label="Publisher" name="publisher" value={initial?.publisher} />
            <Field label="Composed year" name="composedYear" value={initial?.composedYear}
              help="Year the original work was written or completed. Use a negative year for BCE and leave unknown years blank." />
            <Field label="Published year (edition)" name="publishedYear" value={initial?.publishedYear}
              help="Publication year of the edition matching this publisher and page count. Use a negative year for BCE." />
            {unconfirmedEdition && (
              <div className="text-sm sm:col-span-2">
                <p>This year has not been confirmed for the recorded edition.</p>
                {isBookYear(editionYear) && (
                  <label className="mt-1 flex items-center gap-2">
                    <input type="checkbox" name="confirmEditionYear" />I confirm this year matches the recorded edition.
                  </label>
                )}
              </div>
            )}
            <Field label="Page count" name="pageCount" type="number" step="any" value={initial?.pageCount} />
          </Group>
          <Group title="Cover">
            <CoverPicker service={covers} currentPath={initial?.coverPath} title={initial?.title ?? "Book"}
              draft={cover} onChange={(change) => {
                setCover(change);
                setCoverError("");
              }} onPick={pickCover} />
            {coverError && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{coverError}</p>}
          </Group>
          <Group title="Reading">
            <Select label="Status" name="status" value={initial?.status ?? "want_to_read"} options={[
              ["want_to_read", "Want to read"], ["reading", "Reading"], ["finished", "Finished"], ["abandoned", "Abandoned"],
            ]} />
            <Select label="Rating" name="rating" value={initial?.rating} options={[
              ["", "Not rated"], ["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"], ["5", "5"],
            ]} />
            <Field label="Started on" name="startedOn" type="date" value={initial?.startedOn} />
            <Field label="Finished on" name="finishedOn" type="date" value={initial?.finishedOn} />
          </Group>
          <Group title="Source">
            <Select label="Format" name="format" value={initial?.format} options={[["", "Unspecified"], ...Object.entries(formatLabels)]} />
            <Select label="Source type" name="sourceType" value={initial?.sourceType} options={[["", "Unspecified"], ...Object.entries(sourceTypeLabels)]} />
            <Field label="Source detail" name="sourceDetail" value={initial?.sourceDetail} />
            <Field label="Location" name="location" value={initial?.location} />
          </Group>
          <Group title="Context">
            <Area label="Summary" name="summary" value={initial?.summary} />
            <Area label="Context" name="context" value={initial?.context} />
            <Field label="Key takeaway" name="keyTakeaway" value={initial?.keyTakeaway} />
          </Group>
        </fieldset>

        {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
        <div className="flex gap-3">
          <button type="submit" aria-keyshortcuts="Meta+S" disabled={saving || picking} className={`${button} bg-indigo-700 text-white enabled:hover:bg-indigo-800`}>
            {saving ? "Saving…" : "Save book"}
          </button>
          <button type="button" disabled={saving || picking} onClick={onClose} className={`${button} border border-slate-300 dark:border-slate-700`}>
            Cancel
          </button>
        </div>
      </form>

    </section>
  );
}
