import type { CoverSelection } from "../../application/ports/CoverStorage";
import type { CoverService } from "../../application/services/CoverService";
import { BookCover } from "./BookCover";

export type CoverDraft = CoverSelection | null | undefined;

interface CoverPickerProps {
  readonly service: CoverService;
  readonly currentPath: string | null | undefined;
  readonly title: string;
  readonly draft: CoverDraft;
  readonly onChange: (draft: CoverDraft) => void;
  readonly onPick: () => void;
}

export function CoverPicker({ service, currentPath, title, draft, onChange, onPick }: CoverPickerProps) {
  const button = "rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold dark:border-slate-700";

  return (
    <div className="flex flex-wrap items-center gap-4 sm:col-span-2">
      {draft === undefined && currentPath && <BookCover service={service} path={currentPath} title={title} />}
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={onPick} className={button}>
            {currentPath || draft ? "Choose another image" : "Choose image"}
          </button>
          {draft === undefined && currentPath && (
            <button type="button" onClick={() => onChange(null)} className={button}>Remove cover</button>
          )}
          {draft !== undefined && (
            <button type="button" onClick={() => onChange(undefined)} className={button}>Undo cover change</button>
          )}
        </div>
        <p role="status" className="wrap-break-word text-sm text-slate-600 dark:text-slate-300">
          {draft ? `Selected ${draft.name}. Save the book to use this cover.`
            : draft === null ? "The cover will be removed when you save."
            : "JPEG, PNG, or WebP"}
        </p>
      </div>
    </div>
  );
}
