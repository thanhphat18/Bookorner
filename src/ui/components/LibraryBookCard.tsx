import type { LibraryBook } from "../../application/ports/LibraryRepository";

const statusLabels: Record<LibraryBook["status"], string> = {
  want_to_read: "Want to read",
  reading: "Reading",
  finished: "Finished",
  abandoned: "Abandoned",
};

const statusStyles: Record<LibraryBook["status"], string> = {
  want_to_read: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
  reading: "bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200",
  finished: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  abandoned: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
};

interface LibraryBookCardProps {
  readonly book: LibraryBook;
  readonly onEdit: () => void;
  readonly compact: boolean;
}

export function LibraryBookCard({ book, compact, onEdit }: LibraryBookCardProps) {
  const [initial] = book.title;
  const coverSize = compact ? "h-14 w-10 text-lg" : "h-32 w-24 text-4xl";

  return (
    <li className={compact ? "flex items-center gap-4 p-3 sm:px-4" : "rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"}>
      <div
        aria-hidden="true"
        className={`grid shrink-0 place-items-center rounded-r-lg border-l-4 border-indigo-300 bg-indigo-100 font-semibold text-indigo-800 dark:border-indigo-700 dark:bg-indigo-950 dark:text-indigo-200 ${coverSize}`}
      >
        {initial?.toUpperCase()}
      </div>
      <div className={compact ? "min-w-0 flex-1" : "mt-4"}>
        <h3 className="wrap-break-word font-semibold">{book.title}</h3>
        <p className="mt-1 wrap-break-word text-sm text-slate-600 dark:text-slate-300">
          {book.authorNames.join(", ") || "No author listed"}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span className={`rounded-full px-2 py-1 font-medium ${statusStyles[book.status]}`}>
            {statusLabels[book.status]}
          </span>
          <span className="text-slate-600 dark:text-slate-300">
            {book.rating === null ? "Not rated" : `${book.rating} / 5`}
          </span>
        </div>
        <button type="button" onClick={onEdit} className="mt-2 text-sm font-medium text-indigo-800 underline dark:text-indigo-200" aria-label={`Edit ${book.title}`}>Edit</button>
      </div>
    </li>
  );
}
