import type { ReactNode } from "react";
import type { BookImportDraft } from "../../application/adapters/BookImportAdapter";
import type { ImportedBookDetails } from "../../application/ports/ImportedBookDetails";
import { Author } from "../../domain/entities/Author";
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
  readonly authorNames: readonly string[];
  readonly details: ImportedBookDetails;
} {
  const authors = draft.authors.flatMap((_, index) => {
    const name = text(form, `import-author-${index}-name`);
    if (!name) return [];
    return [Author.fromInput(index + 1, {
      name,
      bio: text(form, `import-author-${index}-bio`),
      nationality: text(form, `import-author-${index}-nationality`),
      bornYear: text(form, `import-author-${index}-born`),
      diedYear: text(form, `import-author-${index}-died`),
    })];
  });

  const notes: NoteInput[] = [];
  const idea = text(form, "import-idea");
  if (idea) notes.push({ kind: "idea", content: idea, page: null });
  draft.quotes.forEach((quote, index) => {
    if (form.has(`import-quote-${index}`)) notes.push({ kind: "quote", content: quote, page: null });
  });

  return {
    authorNames: [...authors.map(({ name }) => name), ...lines(form, "import-other-authors")],
    details: {
      authors: authors.map(({ name, bio, nationality, bornYear, diedYear }) =>
        ({ name, bio, nationality, bornYear, diedYear })),
      genres: lines(form, "import-genres"),
      tags: lines(form, "import-tags"),
      notes,
    },
  };
}

export function ImportedAuthors({ draft, label }: { readonly draft: BookImportDraft; readonly label: ImportLabel }) {
  return (
    <fieldset className="space-y-3 sm:col-span-2">
      <legend className="font-medium">{label("Authors", "authors")}</legend>
      {draft.authors.length > 0 && (
        <p className="text-sm">Clear a name to omit that author. Saved author profiles are reused by name.</p>
      )}
      {draft.authors.map((author, index) => (
        <div key={index} className="space-y-3 rounded-lg border border-slate-300 p-3 dark:border-slate-700">
          <label className={block}>{label("Name", "authors")}
            <input className={control} name={`import-author-${index}-name`} defaultValue={author.name} />
          </label>
          <details>
            <summary className="cursor-pointer text-sm">{label("Profile for a new author", "bio", "nationality", "bornYear", "diedYear")}</summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className={block}>{label("Nationality", "nationality")}
                <input className={control} name={`import-author-${index}-nationality`} defaultValue={author.nationality ?? ""} />
              </label>
              <label className={block}>{label("Birth year", "bornYear")}
                <input className={control} type="number" name={`import-author-${index}-born`} defaultValue={author.bornYear ?? ""} />
              </label>
              <label className={block}>{label("Death year", "diedYear")}
                <input className={control} type="number" name={`import-author-${index}-died`} defaultValue={author.diedYear ?? ""} />
              </label>
              <label className={`${block} sm:col-span-2`}>{label("Biography", "bio")}
                <textarea className={control} rows={3} name={`import-author-${index}-bio`} defaultValue={author.bio ?? ""} />
              </label>
            </div>
          </details>
        </div>
      ))}
      <label className={block}>{draft.authors.length ? "Additional authors, one per line" : "Author names, one per line"}
        <textarea className={control} name="import-other-authors" rows={2} />
      </label>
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
      {draft.related.length > 0 && (
        <section className="sm:col-span-2" aria-label="Suggested related books">
          <h3 className="font-medium">{label("Suggested related books", "related")}</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
            {draft.related.map(({ title, author, relation }, index) => (
              <li key={index}>{[title, author, relation].filter(Boolean).join(" · ")}</li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
