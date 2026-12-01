import type { LibraryBook } from "../../application/ports/LibraryRepository";

import { BookCoverPlaceholder, BookMetadata } from "./BookPresentation";

import { SearchSnippet } from "./SearchSnippet";

interface LibraryBookCardProps {
  readonly book: LibraryBook;
  readonly onOpen: () => void;
  readonly onEdit: () => void;
  readonly compact: boolean;
}

export function LibraryBookCard({ book, compact, onOpen, onEdit }: LibraryBookCardProps) {
  return (
    <li className={compact ? "flex items-center gap-4 p-3 sm:px-4" : "rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"}>
      <BookCoverPlaceholder title={book.title} compact={compact} />
      <div className={compact ? "min-w-0 flex-1" : "mt-4"}>
        <h3 className="wrap-break-word font-semibold">
          <button type="button" onClick={onOpen} className="text-left hover:underline">{book.title}</button>
        </h3>
        <BookMetadata authorNames={book.authorNames} status={book.status} rating={book.rating} />
        {book.snippet && <SearchSnippet text={book.snippet} />}
        <button type="button" onClick={onEdit} className="mt-2 text-sm font-medium text-indigo-800 underline dark:text-indigo-200" aria-label={`Edit ${book.title}`}>Edit</button>
      </div>
    </li>
  );
}
