import { readingProgress } from "../../domain/reading/progress";

export function ReadingProgressValue({ page, total, onEdit }: {
  readonly page: number | null;
  readonly total: number | null;
  readonly onEdit: () => void;
}) {
  const progress = readingProgress(page, total);

  return (
    <div className="space-y-1 text-sm">
      {page === null ? <p>Page not set</p> : <p>Page {page}{progress.total !== null && ` of ${progress.total}`}</p>}
      {progress.percent !== null && <>
        <p>{progress.percent}%</p>
        <progress aria-label="Reading progress" className="block h-2 w-full" max={100} value={progress.percent} />
      </>}
      {progress.needsCorrection && <p className="text-amber-800 dark:text-amber-300">Correct the saved page to fit the current total.</p>}
      {page !== null && progress.total === null &&
        <button type="button" className="state-action" onClick={onEdit}>Add total pages</button>}
    </div>
  );
}
