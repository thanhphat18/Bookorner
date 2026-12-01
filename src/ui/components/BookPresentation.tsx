import type { BookDetails } from "../../domain/entities/Book";
import type { ReadingStatusValue } from "../../domain/value-objects/ReadingStatus";

export const formatLabels: Record<NonNullable<BookDetails["format"]>, string> = {
  paper: "Paper", ebook: "E-book", audio: "Audiobook",
};

export const sourceTypeLabels: Record<NonNullable<BookDetails["sourceType"]>, string> = {
  bought: "Bought", borrowed: "Borrowed", library: "Library", gift: "Gift", pdf: "PDF",
};

export const statusLabels: Record<ReadingStatusValue, string> = {
  want_to_read: "Want to read",
  reading: "Reading",
  finished: "Finished",
  abandoned: "Abandoned",
};

const statusStyles: Record<ReadingStatusValue, string> = {
  want_to_read: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
  reading: "bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200",
  finished: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  abandoned: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
};

export function BookCoverPlaceholder({ title, size }: { readonly title: string; readonly size: "compact" | "thumbnail" | "full" }) {
  const [initial] = title;
  const coverSize = size === "compact" ? "h-14 w-10 text-lg" : size === "thumbnail" ? "h-32 w-24 text-4xl" : "h-48 w-36 text-5xl sm:h-56 sm:w-42";

  return (
    <div
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-r-lg border-l-4 border-indigo-300 bg-indigo-100 font-semibold text-indigo-800 dark:border-indigo-700 dark:bg-indigo-950 dark:text-indigo-200 ${coverSize}`}
    >
      {initial?.toUpperCase()}
    </div>
  );
}

interface BookMetadataProps {
  readonly authorNames: readonly string[];
  readonly status: ReadingStatusValue;
  readonly rating: number | null;
}

export function BookMetadata({ authorNames, status, rating }: BookMetadataProps) {
  return (
    <>
      <p className="mt-1 wrap-break-word text-sm text-slate-600 dark:text-slate-300">
        {authorNames.join(", ") || "No author listed"}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span className={`rounded-full px-2 py-1 font-medium ${statusStyles[status]}`}>
          {statusLabels[status]}
        </span>
        <span className="text-slate-600 dark:text-slate-300">
          {rating === null ? "Not rated" : `${rating} / 5`}
        </span>
      </div>
    </>
  );
}
