import { useState, type FormEvent } from "react";
import type { BookPersistenceService } from "../../application/services/BookPersistenceService";

interface QuickAddBookProps {
  readonly service: BookPersistenceService;
  readonly onClose: () => void;
}

export function QuickAddBook({ service, onClose }: QuickAddBookProps) {
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !title.trim()) return;

    setSaving(true);
    setError(false);
    try {
      await service.save(title);
      onClose();
    } catch {
      setError(true);
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="add-heading" className="max-w-lg">
      <h2 id="add-heading" className="text-3xl font-semibold tracking-tight">Add book</h2>
      <form className="mt-6" onSubmit={save}>
        <label htmlFor="quick-add-title" className="block text-sm font-semibold">Book title</label>
        <input
          id="quick-add-title"
          className="mt-2 w-full rounded-lg border border-slate-400 bg-white px-3 py-2 dark:bg-slate-900"
          value={title}
          onChange={(event) => setTitle(event.currentTarget.value)}
          required
          disabled={saving}
        />
        {error && <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">Could not save this book. Try again.</p>}
        <div className="mt-4 flex gap-3">
          <button type="submit" disabled={saving || !title.trim()} className="rounded-lg bg-indigo-700 px-4 py-2 font-semibold text-white enabled:hover:bg-indigo-800 disabled:opacity-50">
            {saving ? "Saving…" : "Save book"}
          </button>
          <button type="button" disabled={saving} onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 font-semibold dark:border-slate-700">Cancel</button>
        </div>
      </form>
    </section>
  );
}
