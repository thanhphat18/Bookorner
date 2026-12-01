import { useEffect, useState, type FormEvent } from "react";
import type { TagService } from "../../application/services/TagService";
import type { Tag, TagKind } from "../../domain/entities/Tag";
import { ValidationError } from "../../domain/errors/ValidationError";

const groups: readonly { kind: TagKind; label: string }[] = [
  { kind: "genre", label: "Genres" },
  { kind: "tag", label: "Idea tags" },
];

export function TagsPanel({ bookId, service }: { readonly bookId: number; readonly service: TagService }) {
  const [data, setData] = useState<{ attached: readonly Tag[]; catalog: readonly Tag[] } | null>(null);
  const [kind, setKind] = useState<TagKind>("genre");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    service.list(bookId).then(
      (result) => { if (active) setData(result); },
      () => { if (active) setError("Could not load tags. Reopen this book and try again."); },
    );
    return () => { active = false; };
  }, [bookId, service]);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || data === null) return;
    setBusy(true);
    setError("");
    try {
      const tag = await service.add(bookId, name, kind);
      setData({
        attached: data.attached.some(({ id }) => id === tag.id) ? data.attached : [...data.attached, tag],
        catalog: data.catalog.some(({ id }) => id === tag.id) ? data.catalog : [...data.catalog, tag],
      });
      setName("");
    } catch (cause) {
      setError(cause instanceof ValidationError ? cause.message : "Could not add this tag. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(tag: Tag) {
    if (busy || data === null) return;
    setBusy(true);
    setError("");
    try {
      await service.remove(bookId, tag.id);
      setData({ ...data, attached: data.attached.filter(({ id }) => id !== tag.id) });
    } catch {
      setError("Could not remove this tag. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const attachedIds = new Set(data?.attached.map(({ id }) => id));
  const search = name.trim().toLowerCase();
  const suggestions = data?.catalog
    .filter((tag) => tag.kind === kind && !attachedIds.has(tag.id) && tag.name.toLowerCase().includes(search))
    .slice(0, 6) ?? [];

  return (
    <section className="space-y-3" aria-labelledby="tags-heading">
      <h4 id="tags-heading" className="font-medium">Tags</h4>
      {data === null && !error && <p role="status">Loading tags…</p>}
      {data && <>
        {groups.map((group) => {
          const tags = data.attached.filter((tag) => tag.kind === group.kind);
          return (
            <div key={group.kind}>
              <h5 className="text-sm font-medium">{group.label}</h5>
              {tags.length === 0
                ? <p className="text-sm text-slate-600 dark:text-slate-300">None added yet.</p>
                : <ul className="mt-1 flex flex-wrap gap-2">
                    {tags.map((tag) => (
                      <li key={tag.id} className="flex items-center gap-2 rounded-full border border-slate-300 px-3 py-1 text-sm dark:border-slate-700">
                        <span>{tag.name}</span>
                        <button type="button" disabled={busy} aria-label={`Remove ${tag.name}`} onClick={() => remove(tag)}>×</button>
                      </li>
                    ))}
                  </ul>}
            </div>
          );
        })}
        <form onSubmit={add}>
          <fieldset disabled={busy} className="flex flex-wrap items-end gap-3">
            <label className="grid gap-1 text-sm">Tag type
              <select value={kind} onChange={(event) => setKind(event.target.value === "genre" ? "genre" : "tag")}
                className="rounded-lg border border-slate-400 bg-white p-2 dark:bg-slate-900">
                <option value="genre">Genre</option>
                <option value="tag">Idea tag</option>
              </select>
            </label>
            <label className="grid gap-1 text-sm">Tag name
              <input value={name} onChange={(event) => setName(event.target.value)}
                className="rounded-lg border border-slate-400 bg-white p-2 dark:bg-slate-900" />
            </label>
            <button type="submit" className="rounded-lg border border-slate-400 px-3 py-2 text-sm font-semibold">Add tag</button>
          </fieldset>
          {suggestions.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm" aria-label="Existing tag suggestions">
              <span className="text-slate-600 dark:text-slate-300">Existing tags</span>
              {suggestions.map((tag) => (
                <button key={tag.id} type="button" disabled={busy} onClick={() => setName(tag.name)}
                  className="rounded-full border border-slate-300 px-2 py-1 dark:border-slate-700">{tag.name}</button>
              ))}
            </div>
          )}
        </form>
      </>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
