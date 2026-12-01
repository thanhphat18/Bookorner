import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { BookService } from "../../application/services/BookService";
import { bookFormats, bookSourceTypes, type Book, type BookDetails, type BookInput } from "../../domain/entities/Book";
import { NotFoundError } from "../../domain/errors/NotFoundError";
import { ValidationError } from "../../domain/errors/ValidationError";
import { readingStatuses } from "../../domain/value-objects/ReadingStatus";

interface PageProps {
  readonly service: BookService;
  readonly bookId: number | null;
  readonly onClose: () => void;
}

export function BookFormPage({ service, bookId, onClose }: PageProps) {
  const [book, setBook] = useState<Book | null>(null);
  const [loadError, setLoadError] = useState("");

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
            <p role="alert" className="mt-4">{loadError}</p>
            <button type="button" onClick={onClose} className="mt-4 underline">Back to Library</button>
          </>
        ) : <p role="status" className="mt-4">Loading book…</p>}
      </section>
    );
  }

  return <BookEditor service={service} bookId={bookId} initial={book?.details} onClose={onClose} />;
}

interface EditorProps extends PageProps {
  readonly initial?: BookDetails;
}

const control = "mt-1 w-full rounded-lg border border-slate-400 bg-white px-3 py-2 text-base dark:bg-slate-900";
const button = "rounded-lg px-4 py-2 font-semibold disabled:opacity-50";

function inputFromForm(form: HTMLFormElement): BookInput {
  const data = new FormData(form);
  const text = (name: string) => String(data.get(name) ?? "").trim();
  const optional = (name: string) => text(name) || null;
  const number = (name: string) => text(name) === "" ? null : Number(text(name));
  const format = bookFormats.find((option) => option === text("format")) ?? null;
  const sourceType = bookSourceTypes.find((option) => option === text("sourceType")) ?? null;
  const status = readingStatuses.find((option) => option === text("status"));

  return {
    title: text("title"),
    subtitle: optional("subtitle"),
    authorNames: text("authors").split(","),
    isbn: optional("isbn"),
    language: optional("language"),
    publisher: optional("publisher"),
    publishedYear: number("publishedYear"),
    pageCount: number("pageCount"),
    seriesName: optional("seriesName"),
    seriesNumber: number("seriesNumber"),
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
  readonly label: string;
  readonly name: string;
  readonly value?: string | number | null;
  readonly type?: "date" | "number" | "text";
  readonly step?: string;
  readonly required?: boolean;
}

function Field({ label, name, value, type = "text", step, required }: FieldProps) {
  return (
    <label className="text-sm font-medium">
      {label}
      <input className={control} name={name} type={type} step={step} required={required} defaultValue={value ?? ""} />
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

function BookEditor({ service, bookId, initial, onClose }: EditorProps) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const input = inputFromForm(event.currentTarget);
    setSaving(true);
    setError("");
    try {
      if (bookId === null) {
        await service.create(input);
      } else {
        await service.update(bookId, input);
      }
      onClose();
    } catch (cause) {
      setError(cause instanceof ValidationError || cause instanceof NotFoundError
        ? cause.message
        : "Could not save this book. Your changes are still in the form.");
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="book-form-heading">
      <h2 id="book-form-heading" className="text-3xl font-semibold tracking-tight">
        {bookId === null ? "Add book" : "Edit book"}
      </h2>
      <form className="mt-5 space-y-4" onSubmit={save}>
        <fieldset disabled={saving} className="space-y-4">
          <Group title="Identity">
            <Field label="Title (required)" name="title" value={initial?.title} required />
            <Field label="Subtitle" name="subtitle" value={initial?.subtitle} />
            <Field label="Authors (comma-separated)" name="authors" value={initial?.authorNames.join(", ")} />
            <Field label="ISBN" name="isbn" value={initial?.isbn} />
            <Field label="Language" name="language" value={initial?.language} />
            <Field label="Publisher" name="publisher" value={initial?.publisher} />
            <Field label="Published year" name="publishedYear" type="number" step="any" value={initial?.publishedYear} />
            <Field label="Page count" name="pageCount" type="number" step="any" value={initial?.pageCount} />
            <Field label="Series name" name="seriesName" value={initial?.seriesName} />
            <Field label="Series number" name="seriesNumber" type="number" step="any" value={initial?.seriesNumber} />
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
            <Select label="Format" name="format" value={initial?.format} options={[["", "Unspecified"], ["paper", "Paper"], ["ebook", "E-book"], ["audio", "Audiobook"]]} />
            <Select label="Source type" name="sourceType" value={initial?.sourceType} options={[
              ["", "Unspecified"], ["bought", "Bought"], ["borrowed", "Borrowed"], ["library", "Library"], ["gift", "Gift"], ["pdf", "PDF"],
            ]} />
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
          <button type="submit" disabled={saving} className={`${button} bg-indigo-700 text-white enabled:hover:bg-indigo-800`}>
            {saving ? "Saving…" : "Save book"}
          </button>
          <button type="button" disabled={saving} onClick={onClose} className={`${button} border border-slate-300 dark:border-slate-700`}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}
