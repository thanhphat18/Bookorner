import { readingProgress } from "../../domain/reading/progress";

export function ReadingProgressValue({ page, total, onEdit, bookTitle, showProgress = true }: {
  readonly page: number | null;
  readonly total: number | null;
  readonly onEdit?: () => void;
  readonly bookTitle?: string;
  readonly showProgress?: boolean;
}) {
  const { currentPage, percent, total: knownTotal, needsCorrection, exceedsTotal } = readingProgress(page, total);
  const canEditTotal = onEdit && currentPage !== null && knownTotal === null;
  if (!showProgress && !canEditTotal) return null;
  const pageText = currentPage === null ? "Page not set"
    : knownTotal === null ? `Page ${currentPage}` : `${currentPage} / ${knownTotal} pages`;

  return (
    <div className="space-y-1 text-sm">
      {showProgress && <>
        <div className="flex flex-wrap justify-between gap-x-3">
          <span>{pageText}</span>
          {percent !== null && <span>{percent}%</span>}
          {knownTotal === null && <span>Total pages unknown</span>}
        </div>
        {percent !== null && (
          <progress
            aria-label={bookTitle ? `Reading progress for ${bookTitle}` : "Reading progress"}
            aria-valuetext={`${pageText}, ${percent}%`}
            className="block h-2 w-full accent-indigo-700 dark:accent-indigo-400"
            max={100}
            value={percent}
          />
        )}
        {needsCorrection && <p className="text-amber-800 dark:text-amber-300">
          {exceedsTotal ? "Correct the saved page to fit the current total." : "Correct the saved page in Reading Mode."}
        </p>}
      </>}
      {canEditTotal && <button type="button" className="state-action" onClick={onEdit}>Add total pages</button>}
    </div>
  );
}
