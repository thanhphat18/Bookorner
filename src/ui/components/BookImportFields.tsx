import { useState, type ReactNode } from "react";
import type { AuthorSummary } from "../../application/ports/AuthorRepository";
import { AuthorLookup } from "./AuthorLookup";
import type { BookImportDraft } from "../../application/adapters/BookImportAdapter";
import type { ImportedBookDetails } from "../../application/ports/ImportedBookDetails";
import { Author } from "../../domain/entities/Author";
import type { AuthorSelection } from "../../domain/entities/AuthorSelection";
import { ValidationError } from "../../domain/errors/ValidationError";
import type { NoteInput } from "../../domain/entities/Note";
import type { ImportConfidenceField } from "../../lib/importConfidenceFields";

type ImportLabel = (label: string, ...fields: ImportConfidenceField[]) => ReactNode;

const control = "mt-1 w-full rounded-lg border border-slate-400 bg-white px-3 py-2 dark:bg-slate-900";
const block = "block text-sm font-medium";

function text(form: FormData, name: string): string {
  return String(form.get(name) ?? "").trim();
}

function lines(form: FormData, name: string): string[] {
  return text(form, name).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
}

export function readImportFields(form: FormData, draft: BookImportDraft): {
  readonly authorSelections: readonly AuthorSelection[];
  readonly details: ImportedBookDetails;
} {
  const authorSelections = draft.authors.flatMap((author, index): AuthorSelection[] => {
    const choice = text(form, `import-author-${index}-choice`);
    if (choice === "skip") return [];
    if (!choice) throw new ValidationError(`Choose an identity or skip imported author “${author.name}”.`);
    if (choice !== "new") return [{ kind: "existing", id: Number(choice) }];
    const { name, bio, nationality, bornYear, diedYear } = Author.fromInput(1, {
      name: text(form, `import-author-${index}-name`),
      bio: text(form, `import-author-${index}-bio`),
      nationality: text(form, `import-author-${index}-nationality`),
      bornYear: text(form, `import-author-${index}-born`),
      diedYear: text(form, `import-author-${index}-died`),
    });
    return [{ kind: "new", profile: { name, bio, nationality, bornYear, diedYear } }];
  });

  const notes: NoteInput[] = [];
  const idea = text(form, "import-idea");
  if (idea) notes.push({ kind: "idea", content: idea, page: null });
  draft.quotes.forEach((quote, index) => {
    if (form.has(`import-quote-${index}`)) notes.push({ kind: "quote", content: quote, page: null });
  });

  return {
    authorSelections,
    details: {
      genres: lines(form, "import-genres"),
      tags: lines(form, "import-tags"),
      notes,
    },
  };
}

function ImportedAuthorChoice({ author, index, authors, label }: {
  readonly author: BookImportDraft["authors"][number];
  readonly index: number;
  readonly authors: readonly AuthorSummary[];
  readonly label: ImportLabel;
}) {
  const [choice, setChoice] = useState<AuthorSummary | "new" | "skip" | null>(null);
  const [name, setName] = useState(author.name);
  const prefix = `import-author-${index}`;
  const existing = typeof choice === "object" && choice !== null ? choice.author : null;
  const profileFields = ["nationality", "bornYear", "diedYear", "bio"] as const;
  const disagreements = existing ? profileFields.filter((field) =>
    author[field] != null && existing[field] != null && author[field] !== existing[field]) : [];
  const captions = { nationality: "Nationality", bornYear: "Birth year", diedYear: "Death year", bio: "Biography" };

  return (
    <section aria-label={`Imported author ${author.name}`} className="space-y-2 rounded-lg border border-slate-300 p-3 dark:border-slate-700">
      <p className="font-semibold">{author.name}</p>
      <input type="hidden" name={`${prefix}-choice`} value={existing?.id ?? (typeof choice === "string" ? choice : "")} />
      {choice === null && <>
        <dl className="text-sm">
          {profileFields.filter((field) => author[field] != null).map((field) => (
            <div key={field}><dt className="inline font-semibold">{captions[field]} </dt><dd className="inline wrap-break-word">{author[field]}</dd></div>
          ))}
        </dl>
        <AuthorLookup authors={authors} initialQuery={author.name} onPick={setChoice} />
      </>}
      {existing && <>
        <p>Use {existing.name} (#{existing.id}) and keep the saved profile.</p>
        {disagreements.length > 0 && <dl className="text-sm">
          {disagreements.map((field) => <div key={field}><dt className="font-semibold">{captions[field]} differs</dt>
            <dd className="wrap-break-word">Imported: {author[field]}</dd>
            <dd className="wrap-break-word">Saved: {existing[field]}</dd></div>)}
        </dl>}
      </>}
      {choice === "skip" && <p>This author will be skipped.</p>}
      {choice === null && <div className="flex flex-wrap gap-3">
        <button type="button" className="state-action" onClick={() => setChoice("new")}>Create new author “{author.name}”</button>
        <button type="button" className="state-action" onClick={() => setChoice("skip")}>Skip this author</button>
      </div>}
      {choice !== null && <button type="button" className="state-action" onClick={() => setChoice(null)}>Change author choice</button>}
      <div hidden={choice !== "new"} className="grid gap-3 sm:grid-cols-2">
        <label className={block}>{label("Name", "authors")}
          <input className={control} name={`${prefix}-name`} value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <label className={block}>{label("Nationality", "nationality")}
          <input className={control} name={`${prefix}-nationality`} defaultValue={author.nationality ?? ""} />
        </label>
        <label className={block}>{label("Birth year", "bornYear")}
          <input className={control} name={`${prefix}-born`} defaultValue={author.bornYear ?? ""} />
        </label>
        <label className={block}>{label("Death year", "diedYear")}
          <input className={control} name={`${prefix}-died`} defaultValue={author.diedYear ?? ""} />
        </label>
        <label className={`${block} sm:col-span-2`}>{label("Biography", "bio")}
          <textarea className={control} rows={3} name={`${prefix}-bio`} defaultValue={author.bio ?? ""} />
        </label>
      </div>
    </section>
  );
}

export function ImportedAuthors({ draft, label, authors }: {
  readonly draft: BookImportDraft; readonly label: ImportLabel; readonly authors: readonly AuthorSummary[];
}) {
  if (!draft.authors.length) return null;
  return (
    <fieldset className="space-y-3 sm:col-span-2">
      <legend className="font-medium">{label("Imported authors", "authors")}</legend>
      {draft.authors.map((author, index) => (
        <ImportedAuthorChoice key={index} author={author} index={index} authors={authors} label={label} />
      ))}
    </fieldset>
  );
}

export function BookImportFields({ draft, label }: { readonly draft: BookImportDraft; readonly label: ImportLabel }) {
  return (
    <>
      <label className={block}>{label("Genres, one per line", "genres")}
        <textarea className={control} name="import-genres" rows={3} defaultValue={draft.genres.join("\n")} />
      </label>
      <label className={block}>{label("Suggested tags, one per line", "tags", "ideas")}
        <textarea className={control} name="import-tags" rows={3} defaultValue={draft.tags.join("\n")} />
      </label>
      <label className={`${block} sm:col-span-2`}>{label("Starter idea note", "ideas")}
        <textarea className={control} name="import-idea" rows={5} defaultValue={draft.ideaNote} />
      </label>
      {draft.quotes.length > 0 && (
        <fieldset className="space-y-2 sm:col-span-2">
          <legend className="font-medium">{label("Quotes to include", "quotes")}</legend>
          {draft.quotes.map((quote, index) => (
            <label key={index} className="flex items-start gap-2 wrap-break-word text-sm">
              <input className="mt-1" type="checkbox" name={`import-quote-${index}`} />
              <span>{quote}</span>
            </label>
          ))}
        </fieldset>
      )}
    </>
  );
}
