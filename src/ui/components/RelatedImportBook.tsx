import { useEffect, useState } from "react";
import type { RelatedBookSuggestion } from "../../application/adapters/BookImportAdapter";
import type { LibraryBook } from "../../application/ports/LibraryRepository";
import type { LibraryService } from "../../application/services/LibraryService";

export function RelatedImportBook({ suggestion, index, library }: {
  readonly suggestion: RelatedBookSuggestion;
  readonly index: number;
  readonly library: LibraryService;
}) {
  const [search, setSearch] = useState(suggestion.title);
  const [matches, setMatches] = useState<readonly LibraryBook[]>([]);
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!show) return;
    let active = true;
    setLoading(true);
    setError(false);
    const timer = setTimeout(() => {
      library.list({ search }).then(
        (result) => { if (active) { setMatches(result); setLoading(false); } },
        () => { if (active) { setMatches([]); setLoading(false); setError(true); } },
      );
    }, 180);
    return () => { active = false; clearTimeout(timer); };
  }, [library, search, show]);

  return (
    <li className="space-y-2">
      <p>{suggestion.title}{suggestion.author && ` by ${suggestion.author}`}
        {suggestion.relation && ` · ${suggestion.relation}`}</p>
      {!show ? <button type="button" className="state-action" onClick={() => setShow(true)}>Find existing book</button>
        : <>
          <label className="block">Search existing books
            <input type="search" className="ml-2 rounded border border-slate-400 bg-transparent p-1" value={search}
              onChange={(event) => setSearch(event.target.value)} />
          </label>
          {error && <p role="alert">Could not search the Library. Edit the search to retry.</p>}
          <label className="block">Confirm link
            <select name={`related-target-${index}`} className="ml-2 rounded border border-slate-400 bg-transparent p-1"
              disabled={loading || error} key={search} defaultValue="">
              <option value="">{loading ? "Searching…" : "Keep as a suggestion"}</option>
              {matches.slice(0, 12).map(({ id, title, authorNames }) => (
                <option key={id} value={id}>{title}{authorNames.length ? ` · ${authorNames.join(", ")}` : ""} · #{id}</option>
              ))}
            </select>
          </label>
        </>}
    </li>
  );
}
