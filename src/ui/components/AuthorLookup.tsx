import { useState } from "react";
import type { AuthorSummary } from "../../application/ports/AuthorRepository";
import { searchAuthors } from "../../application/services/authorLookup";
import { formatBookYear } from "../../lib/bookYear";

export function AuthorContext({ entry }: { readonly entry: AuthorSummary }) {
  const { author, bookCount, exampleBooks } = entry;
  const life = author.bornYear != null || author.diedYear != null
    ? `${formatBookYear(author.bornYear)}–${formatBookYear(author.diedYear)}` : null;
  return <span className="block text-sm font-normal">
    {[author.nationality, life, `#${author.id}`, `${bookCount} ${bookCount === 1 ? "book" : "books"}`].filter(Boolean).join(" · ")}
    {exampleBooks.length > 0 && <span className="block wrap-break-word">{exampleBooks.join(" · ")}</span>}
    {author.bio && <span className="line-clamp-2 wrap-break-word">{author.bio}</span>}
  </span>;
}

export function AuthorLookup({ authors, onPick, initialQuery = "", onNew, showAllOnEmpty = true }: {
  readonly authors: readonly AuthorSummary[];
  readonly initialQuery?: string;
  readonly showAllOnEmpty?: boolean;
  readonly onPick: (entry: AuthorSummary) => void;
  readonly onNew?: (name: string) => void;
}) {
  const [query, setQuery] = useState(initialQuery);
  const searching = showAllOnEmpty || query.trim() !== "";
  const matches = searching ? searchAuthors(authors, query) : [];
  return (
    <div className="space-y-2">
      <label className="block text-sm font-medium">Search authors
        <input type="search" className="mt-1 w-full rounded-lg border border-slate-400 bg-transparent px-3 py-2"
          value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      {searching && matches.length === 0 && <p className="text-sm">No matching authors.</p>}
      {matches.length > 0 && <ul className="space-y-1">
        {matches.slice(0, 8).map((entry) => <li key={entry.author.id}>
          <button type="button" className="w-full rounded border border-slate-300 px-2 py-1 text-left dark:border-slate-700"
            onClick={() => { onPick(entry); setQuery(""); }}>
            <span className="font-semibold">{entry.author.name}</span>
            <AuthorContext entry={entry} />
          </button>
        </li>)}
      </ul>}
      {matches.length > 8 && <p className="text-sm">Refine your search to see more results.</p>}
      {onNew && query.trim() && <button type="button" className="state-action" onClick={() => {
        onNew(query.trim());
        setQuery("");
      }}>Create new author “{query.trim()}”</button>}
    </div>
  );
}
