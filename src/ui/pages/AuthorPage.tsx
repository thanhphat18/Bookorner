import { useEffect, useState, type FormEvent } from "react";
import type { AuthorProfile } from "../../application/ports/AuthorRepository";
import type { AuthorService } from "../../application/services/AuthorService";
import { AuthorChanges } from "../components/AuthorChanges";
import { isCommandKey } from "../keyboard";

interface AuthorPageProps {
  readonly service: AuthorService;
  readonly authorId: number;
  readonly initialMode?: "edit" | "merge" | "delete";
  readonly onBack: () => void;
  readonly onMerged: (id: number) => void;
  readonly onOpenBook: (id: number) => void;
}

const fieldStyle = "block w-full rounded-lg border border-slate-400 bg-transparent px-3 py-2";
const actionStyle = "rounded-lg border border-slate-400 px-3 py-2 text-sm font-semibold";

function displayYear(year: number | null): string {
  if (year === null) return "Unknown";
  return year < 0 ? `${-year} BCE` : String(year);
}

export function AuthorPage({ service, authorId, initialMode, onBack, onMerged, onOpenBook }: AuthorPageProps) {
  const [profile, setProfile] = useState<AuthorProfile | null>(null);
  const [mode, setMode] = useState<"view" | "edit" | "merge" | "delete">(initialMode ?? "view");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    service.get(authorId).then(
      (result) => { if (active) setProfile(result); },
      (cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load this author.");
      },
    );
    return () => { active = false; };
  }, [service, authorId]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await service.update(authorId, {
        name: String(fields.get("name")), bio: String(fields.get("bio")),
        nationality: String(fields.get("nationality")),
        bornYear: String(fields.get("bornYear")), diedYear: String(fields.get("diedYear")),
      });
      setProfile(await service.get(authorId));
      setMode("view");
      setNotice("Author details saved.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save this author.");
    } finally {
      setBusy(false);
    }
  }

  function cancel() {
    setMode("view");
    setError("");
  }

  const author = profile?.author;

  return (
    <section aria-label="Author profile">
      <button type="button" onClick={onBack} className="mb-6 text-sm font-medium underline">Back to Authors</button>
      {error && <p role="alert" className="page-state mb-4">{error}</p>}
      {notice && <p role="status" className="mb-4">{notice}</p>}
      {!author && !error && <p role="status" className="page-state">Loading author…</p>}
      {author && (
        <>
          <h2 className="wrap-break-word text-3xl font-semibold tracking-tight">{author.name}</h2>
          {mode === "view" && (
            <>
              <dl className="mt-5 grid gap-3 sm:grid-cols-3">
                <div><dt className="font-medium">Nationality</dt><dd>{author.nationality ?? "Unknown"}</dd></div>
                <div><dt className="font-medium">Birth year</dt><dd>{displayYear(author.bornYear)}</dd></div>
                <div><dt className="font-medium">Death year</dt><dd>{displayYear(author.diedYear)}</dd></div>
              </dl>
              <h3 className="mt-5 font-semibold">Biography</h3>
              <p className="mt-1 wrap-break-word whitespace-pre-wrap">{author.bio ?? "No biography yet."}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" className={actionStyle} disabled={busy}
                  onClick={() => { setError(""); setNotice(""); setMode("edit"); }}>Edit author</button>
                <button type="button" className={actionStyle} disabled={busy}
                  onClick={() => { setNotice(""); setMode("merge"); }}>Merge duplicate</button>
                <button type="button" className={actionStyle} disabled={busy}
                  onClick={() => { setNotice(""); setMode("delete"); }}>Delete author</button>
              </div>
            </>
          )}
          {mode === "edit" && (
            <form onSubmit={save} className="mt-5 max-w-lg" onKeyDown={(event) => {
              if (!isCommandKey(event.nativeEvent, "s")) return;
              event.preventDefault();
              if (!busy) event.currentTarget.requestSubmit();
            }}>
              <fieldset disabled={busy} className="space-y-3">
                <legend className="font-semibold">Edit author</legend>
                <label className="block">Name<input name="name" required defaultValue={author.name} className={fieldStyle} /></label>
                <label className="block">Nationality<input name="nationality" defaultValue={author.nationality ?? ""} className={fieldStyle} /></label>
                <div className="grid grid-cols-2 gap-3">
                  <label>Birth year<input name="bornYear" type="number" defaultValue={author.bornYear ?? ""} className={fieldStyle} /></label>
                  <label>Death year<input name="diedYear" type="number" defaultValue={author.diedYear ?? ""} className={fieldStyle} /></label>
                </div>
                <label className="block">Biography<textarea name="bio" rows={5} defaultValue={author.bio ?? ""} className={fieldStyle} /></label>
                <div className="flex gap-2">
                  <button type="submit" aria-keyshortcuts="Meta+S" className={actionStyle}>Save details</button>
                  <button type="button" className={actionStyle} onClick={cancel}>Cancel</button>
                </div>
              </fieldset>
            </form>
          )}
          {(mode === "merge" || mode === "delete") && profile && (
            <AuthorChanges service={service} mode={mode} source={profile} onCancel={cancel}
              onSaved={(id) => id === null ? onBack() : onMerged(id)} />
          )}
        </>
      )}
      {profile && (mode === "view" || mode === "edit") && (
        <section className="mt-7" aria-labelledby="author-books">
          <h3 id="author-books" className="text-xl font-semibold">Books ({profile.books.length})</h3>
          {profile.books.length === 0 && <p className="mt-2">No associated books.</p>}
          <ul className="mt-2 space-y-2">
            {profile.books.map(({ id, title }) => (
              <li key={id}><button type="button" className="text-left underline" onClick={() => onOpenBook(id)}>{title}</button></li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}
