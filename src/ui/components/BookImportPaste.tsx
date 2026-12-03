import { useState, type FormEvent } from "react";
import type { ImportEntry } from "../../application/adapters/BookImportAdapter";
import type { BookImportService } from "../../application/services/BookImportService";
import { ValidationError } from "../../domain/errors/ValidationError";

export function BookImportPaste({ service, onPreview, onCancel }: {
  readonly service: BookImportService;
  readonly onPreview: (entries: readonly ImportEntry[]) => void;
  readonly onCancel: () => void;
}) {
  const [error, setError] = useState("");

  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const json = String(new FormData(event.currentTarget).get("book-json") ?? "");
    try {
      onPreview(service.preview(json));
    } catch (cause) {
      setError(cause instanceof ValidationError ? cause.message : "Could not read the pasted book data.");
    }
  }

  return (
    <section aria-labelledby="import-heading">
      <h2 id="import-heading" className="text-3xl font-semibold">Import book JSON</h2>
      <form className="mt-5 space-y-4" onSubmit={preview}>
        <label className="block text-sm font-medium">Book research JSON (one book or a batch)
          <textarea name="book-json" rows={12} spellCheck={false}
            className="mt-1 block w-full rounded-lg border border-slate-400 bg-white p-3 font-mono dark:bg-slate-900" />
        </label>
        {error && <p role="alert" className="whitespace-pre-line text-sm text-red-700 dark:text-red-300">{error}</p>}
        <div className="flex gap-3">
          <button type="submit" className="rounded-lg bg-indigo-700 px-4 py-2 font-semibold text-white">Review import</button>
          <button type="button" onClick={onCancel} className="rounded-lg border border-slate-400 px-4 py-2 font-semibold">Cancel</button>
        </div>
      </form>
    </section>
  );
}
