import { useEffect, useRef, useState } from "react";
import type { BookConnectionService } from "../../application/services/BookConnectionService";
import type { CoverService } from "../../application/services/CoverService";
import type { LibraryBook, LibraryFacetOptions } from "../../application/ports/LibraryRepository";
import type { LibraryService } from "../../application/services/LibraryService";
import type { LibrarySort } from "../../application/strategies/LibrarySort";
import type { BookFilters } from "../../domain/specifications/BookSpecification";
import { isCommandKey } from "../keyboard";
import { LibraryControls } from "../components/LibraryControls";
import { LibraryBookCard } from "../components/LibraryBookCard";

import { ReadNextShelf } from "../components/ReadNextShelf";

export type LibraryView = "grid" | "list";

interface LibraryPageProps {
  readonly covers: CoverService;
  readonly connections: BookConnectionService | undefined;
  readonly service: LibraryService;
  readonly view: LibraryView;
  readonly search: string;
  readonly onSearch: (search: string) => void;
  readonly filters: BookFilters;
  readonly onFilters: (filters: BookFilters) => void;
  readonly sort: LibrarySort;
  readonly onSort: (sort: LibrarySort) => void;
  readonly onViewChange: (view: LibraryView) => void;
  readonly onOpen: (id: number) => void;
  readonly onEdit: (id: number) => void;
  readonly onDelete: (id: number) => Promise<void>;
  readonly onAdd: () => void;
}

const addButton = "rounded-lg bg-indigo-700 px-4 py-2 font-semibold text-white hover:bg-indigo-800";

export function LibraryPage({
  service, covers, connections, view, onViewChange, onAdd, onOpen, onEdit, onDelete, search, onSearch, filters, onFilters, sort, onSort,
}: LibraryPageProps) {
  const [books, setBooks] = useState<readonly LibraryBook[] | null>(null);
  const [error, setError] = useState(false);
  const [facetError, setFacetError] = useState(false);
  const [facets, setFacets] = useState<LibraryFacetOptions>({ genre: [], tag: [], year: [] });
  const [revision, setRevision] = useState(0);
  const [debouncedSearch, setDebouncedSearch] = useState(search);
  const [announcement, setAnnouncement] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const narrowed = debouncedSearch.trim() !== "" || Object.values(filters).some((value) => value !== undefined);

  function removeDeletedBook(book: LibraryBook) {
    setBooks((current) => current?.filter(({ id }) => id !== book.id) ?? null);
    setRevision((current) => current + 1);
    setAnnouncement(`Deleted ${book.title}.`);
    heading.current?.focus();
  }

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (!isCommandKey(event, "f")) return;
      event.preventDefault();
      searchInput.current?.focus();
      searchInput.current?.select();
    }
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let active = true;
    service.facetOptions().then(
      (options) => { if (active) { setFacets(options); setFacetError(false); } },
      () => { if (active) setFacetError(true); },
    );
    return () => { active = false; };
  }, [service, revision]);

  useEffect(() => {
    let active = true;
    setError(false);
    service.list({ search: debouncedSearch, filters, sort }).then(
      (savedBooks) => { if (active) { setBooks(savedBooks); setError(false); } },
      () => { if (active) { setBooks(null); setError(true); } },
    );
    return () => { active = false; };
  }, [service, debouncedSearch, filters, sort, revision]);

  return (
    <section aria-labelledby="library-heading">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="library-heading" ref={heading} tabIndex={-1} className="text-3xl font-semibold tracking-tight">Library</h2>
          {books !== null && (
            <p aria-live="polite" className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              {books.length} {books.length === 1 ? "book" : "books"}
            </p>
          )}
        </div>
        {(narrowed || (books && books.length > 0)) && (
          <div className="flex flex-wrap items-center gap-3">
            <div role="group" aria-label="Library view" className="flex rounded-lg border border-slate-300 p-1 dark:border-slate-700">
              {(["grid", "list"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={view === option}
                  onClick={() => onViewChange(option)}
                  className="rounded-md px-3 py-1.5 text-sm font-medium capitalize hover:bg-slate-100 aria-pressed:bg-indigo-100 aria-pressed:text-indigo-900 dark:hover:bg-slate-800 dark:aria-pressed:bg-indigo-950 dark:aria-pressed:text-indigo-100"
                >
                  {option}
                </button>
              ))}
            </div>
            <button type="button" onClick={onAdd} className={addButton}>Add book</button>
          </div>
        )}
      </div>

      <LibraryControls searchInput={searchInput} search={search} onSearch={onSearch} filters={filters}
        onFilters={onFilters} facets={facets} sort={sort} onSort={onSort} />
      {facetError && <div className="page-state mt-3">
        <p role="status">Could not load genres, tags and years.</p>
        <button type="button" className="state-action" onClick={() => setRevision((current) => current + 1)}>Retry filters</button>
      </div>}

      {connections && <ReadNextShelf service={connections} onOpen={onOpen} />}

      <p role="status" className="sr-only">{announcement}</p>
      {error && <div className="page-state mt-6">
        <p role="alert">Could not load your books.</p>
        <button type="button" className="state-action" onClick={() => setRevision((current) => current + 1)}>Retry loading books</button>
      </div>}
      {books === null && !error && <p role="status" className="page-state mt-6">Loading books…</p>}
      {books?.length === 0 && narrowed && <div className="page-state mt-6">
        <p>No books match your search and filters.</p>
        <button type="button" className="state-action" onClick={() => {
          onSearch("");
          onFilters({});
          searchInput.current?.focus();
        }}>Clear search and filters</button>
      </div>}
      {books?.length === 0 && !narrowed && (
        <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-10 text-center dark:border-slate-700 dark:bg-slate-900">
          <h3 className="text-lg font-semibold">Your library is empty</h3>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Start with a book you’re reading or want to read.</p>
          <button type="button" className={`mt-4 ${addButton}`} onClick={onAdd}>Add your first book</button>
        </div>
      )}
      {books && books.length > 0 && (
        <ul
          aria-label={view === "grid" ? "Book grid" : "Compact book list"}
          className={view === "grid"
            ? "mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
            : "mt-6 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900"}
        >
          {books.map((book) => (
            <LibraryBookCard
              key={book.id}
              book={book}
              covers={covers}
              compact={view === "list"}
              onOpen={() => onOpen(book.id)}
              onEdit={() => onEdit(book.id)}
              onDelete={() => onDelete(book.id)}
              onDeleted={() => removeDeletedBook(book)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
