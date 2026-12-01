import { useEffect, useState } from "react";
import type { AuthorService } from "../../application/services/AuthorService";
import type { Author } from "../../domain/entities/Author";

export function AuthorsPage({ service }: { readonly service: AuthorService }) {
  const [authors, setAuthors] = useState<readonly Author[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    service.list().then(
      (result) => { if (active) setAuthors(result); },
      () => { if (active) setError(true); },
    );
    return () => { active = false; };
  }, [service]);

  return (
    <section aria-labelledby="authors-heading">
      <h2 id="authors-heading" className="text-3xl font-semibold tracking-tight">Authors</h2>
      {error && <p role="alert" className="mt-4">Could not load authors. Reopen this page and try again.</p>}
      {authors === null && !error && <p role="status" className="mt-4">Loading authors…</p>}
      {authors?.length === 0 && <p className="mt-4">Authors appear here when you save a book with an author.</p>}
      {authors && authors.length > 0 && (
        <ul className="mt-5 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-700 dark:border-slate-800 dark:bg-slate-900">
          {authors.map((author) => (
            <li key={author.id} className="wrap-break-word px-4 py-3 font-medium">{author.name}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
