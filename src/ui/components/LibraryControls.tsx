import type { Ref } from "react";
import type { LibraryFacetOptions } from "../../application/ports/LibraryRepository";
import { librarySortKeys, type LibrarySort, type LibrarySortKey } from "../../application/strategies/LibrarySort";
import type { BookFilters } from "../../domain/specifications/BookSpecification";
import { formatBookYear } from "../../lib/bookYear";
import { formatLabels, sourceTypeLabels, statusLabels } from "./BookPresentation";

export const defaultLibrarySort: LibrarySort = { key: "dateAdded", direction: "desc" };

interface LibraryControlsProps {
  readonly searchInput: Ref<HTMLInputElement>;
  readonly search: string;
  readonly onSearch: (value: string) => void;
  readonly filters: BookFilters;
  readonly onFilters: (filters: BookFilters) => void;
  readonly facets: LibraryFacetOptions;
  readonly sort: LibrarySort;
  readonly onSort: (sort: LibrarySort) => void;
  readonly showProgress: boolean;
  readonly onToggleProgress: () => void;
}

const filterLabels: Record<keyof BookFilters, string> = {
  status: "Status", genre: "Genre", tag: "Tag", rating: "Rating",
  composedYear: "Composed year", format: "Format", source: "Source",
};

const sortLabels: Record<LibrarySortKey, string> = {
  title: "Title", author: "Author", dateAdded: "Date added",
  dateFinished: "Date finished", rating: "Rating", composedYear: "Composed year", status: "Status",
};

type FilterOption = readonly [string | number, string];
const fieldStyle = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900";

export function LibraryControls({ searchInput, search, onSearch, filters, onFilters, facets, sort, onSort, showProgress, onToggleProgress }: LibraryControlsProps) {
  const options: Record<keyof BookFilters, readonly FilterOption[]> = {
    status: Object.entries(statusLabels),
    genre: facets.genre.map(({ id, label }) => [id, label]),
    tag: facets.tag.map(({ id, label }) => [id, label]),
    rating: [5, 4, 3, 2, 1].map((rating) => [rating, `${rating} / 5`]),
    composedYear: [...facets.composedYear.map((year): FilterOption => [year, formatBookYear(year)]), ["unknown", "Unknown"]],
    format: Object.entries(formatLabels),
    source: Object.entries(sourceTypeLabels),
  };

  const progressLabel = showProgress ? "Hide reading progress" : "Show reading progress";
  const fields = Object.keys(filterLabels) as (keyof BookFilters)[];
  const active = fields.filter((field) => filters[field] !== undefined);

  function updateFilter(field: keyof BookFilters, value: string | number | undefined) {
    onFilters({ ...filters, [field]: value });
  }

  return (
    <div className="mt-5 space-y-3 rounded-xl border border-slate-200 bg-white p-3 sm:p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-40 flex-1 text-sm font-medium">
          <span className="flex items-center justify-between gap-2">Search books <kbd aria-hidden="true" className="text-xs text-slate-600 dark:text-slate-300">⌘F</kbd></span>
          <input ref={searchInput} type="search" value={search} onChange={(event) => onSearch(event.target.value)}
            aria-keyshortcuts="Meta+F" placeholder="Titles, authors, notes…"
            className={`mt-1 ${fieldStyle}`} />
        </label>
        <label className="block text-sm font-medium">
          Sort by
          <select className={`mt-1 ${fieldStyle}`} value={sort.key} onChange={(event) => {
            const key = librarySortKeys.find((option) => option === event.target.value);
            if (key) onSort({ key, direction: key === "title" || key === "author" || key === "status" ? "asc" : "desc" });
          }}>
            {librarySortKeys.map((key) => <option key={key} value={key}>{sortLabels[key]}</option>)}
          </select>
        </label>
        <label className="block text-sm font-medium">
          Sort order
          <select className={`mt-1 ${fieldStyle} disabled:opacity-70`} value={sort.key === "status" ? "fixed" : sort.direction}
            disabled={sort.key === "status"}
            onChange={(event) => onSort({ ...sort, direction: event.target.value === "asc" ? "asc" : "desc" })}>
            {sort.key === "status" ? <option value="fixed">Reading first (fixed)</option> : <>
              <option value="asc">Ascending</option>
              <option value="desc">Descending</option>
            </>}
          </select>
        </label>
        <button type="button" aria-label={progressLabel} title={progressLabel} onClick={onToggleProgress}
          className="grid size-9 shrink-0 place-items-center rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24"
            fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            {showProgress ? <>
              <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" />
              <circle cx="12" cy="12" r="2.5" />
            </> : <>
              <path d="M3 3l18 18M10.5 6.1c.5-.1 1-.1 1.5-.1 6.5 0 10 6 10 6a17 17 0 0 1-2.4 2.9M6.4 7.7C3.6 9.5 2 12 2 12s3.5 6 10 6c1.6 0 3-.4 4.2-1" />
            </>}
          </svg>
        </button>
      </div>
      <details className="rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700">
        <summary className="cursor-pointer text-sm font-medium">Filters{active.length > 0 && ` (${active.length})`}</summary>
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {fields.map((field) => (
            <label key={field} className="block text-sm font-medium">
              {filterLabels[field]}
              <select className={`mt-1 ${fieldStyle}`} value={filters[field] ?? ""} onChange={(event) => {
                const value = options[field].find(([candidate]) => String(candidate) === event.target.value)?.[0];
                updateFilter(field, value);
              }}>
                <option value="">Any</option>
                {options[field].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                {filters[field] !== undefined && !options[field].some(([value]) => value === filters[field]) && (
                  <option value={filters[field]}>Unavailable</option>
                )}
              </select>
            </label>
          ))}
        </div>
      </details>
      {active.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" aria-label="Active filters" role="group">
          {active.map((field) => {
            const label = options[field].find(([value]) => value === filters[field])?.[1] ?? "Unavailable";
            return (
              <button key={field} type="button" aria-label={`Remove ${filterLabels[field]} filter ${label}`}
                className="rounded-full bg-indigo-100 px-3 py-1 text-sm text-indigo-900 dark:bg-indigo-950 dark:text-indigo-100"
                onClick={() => updateFilter(field, undefined)}>
                {label} <span aria-hidden="true">×</span>
              </button>
            );
          })}
          <button type="button" onClick={() => onFilters({})} className="px-2 py-1 text-sm underline">Clear filters</button>
        </div>
      )}
    </div>
  );
}
