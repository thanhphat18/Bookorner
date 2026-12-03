import type { LibraryBook } from "../../application/ports/LibraryRepository";

import type { CoverService } from "../../application/services/CoverService";
import { BookCover } from "./BookCover";
import { BookMetadata } from "./BookPresentation";
import { ReadingProgressValue } from "./ReadingProgressValue";
import { SearchSnippet } from "./SearchSnippet";

interface LibraryBookCardProps {
  readonly book: LibraryBook;
  readonly covers: CoverService;
  readonly onOpen: () => void;
  readonly onEdit: () => void;
  readonly compact: boolean;
  readonly showProgress: boolean;
}

const action = "rounded-lg px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600";

export function LibraryBookCard({ book, covers, compact, showProgress, onOpen, onEdit }: LibraryBookCardProps) {
  return (
    <li className={compact ? "flex items-start gap-4 p-3 sm:px-4" : "rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"}>
      <button type="button" onClick={onOpen} aria-label={`Open Book Board for ${book.title} from cover`}
        className="block shrink-0 cursor-pointer rounded-r-lg hover:ring-2 hover:ring-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">
        <BookCover service={covers} path={book.coverPath} title={book.title} size={compact ? "compact" : "thumbnail"} />
      </button>
      <div className={compact ? "min-w-0 flex-1" : "mt-4"}>
        <h3 className="wrap-break-word font-semibold">
          <button type="button" onClick={onOpen}
            className="cursor-pointer rounded-sm text-left text-indigo-800 underline underline-offset-2 hover:text-indigo-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:text-indigo-200">
            {book.title}
          </button>
        </h3>
        <BookMetadata authorNames={book.authorNames} status={book.status} rating={book.rating} />
        {showProgress && <div className="mt-2">
          <ReadingProgressValue page={book.currentPage} total={book.pageCount} bookTitle={book.title} />
        </div>}
        {book.snippet && <SearchSnippet text={book.snippet} />}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" onClick={onOpen} aria-label={`View Book: ${book.title}`}
            className={`${action} bg-indigo-700 text-white hover:bg-indigo-800`}>View Book</button>
          <button type="button" onClick={onEdit} aria-label={`Edit ${book.title}`}
            className={`${action} text-indigo-800 underline dark:text-indigo-200`}>Edit</button>
        </div>
      </div>
    </li>
  );
}
