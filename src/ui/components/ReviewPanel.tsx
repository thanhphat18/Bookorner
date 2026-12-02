import { useEffect, useState } from "react";
import type { ReviewBook, ReviewDraft } from "../../application/ports/ReviewRepository";
import type { ReviewService } from "../../application/services/ReviewService";
import { UndoStack } from "../../domain/structures/UndoStack";
import { isCommandKey } from "../keyboard";
import { MarkdownEditor } from "./MarkdownEditor";

interface ReviewPanelProps {
  readonly service: ReviewService;
  readonly book: ReviewBook;
  readonly initial: ReviewDraft;
  readonly onSaved: (draft: ReviewDraft) => void;
}

export function ReviewPanel({ service, book, initial, onSaved }: ReviewPanelProps) {
  const [recovery] = useState(() => {
    try {
      return { draft: service.recover(book), error: "" };
    } catch {
      return { draft: null, error: "Could not read the local review draft." };
    }
  });
  const [draft, setDraft] = useState(recovery.draft ?? initial);
  const [history] = useState(() => new UndoStack(draft.text));
  const [backupError, setBackupError] = useState(recovery.error);
  const [status, setStatus] = useState<"saved" | "pending" | "saving" | "failed">(
    recovery.draft === null ? "saved" : "pending",
  );
  const [request, setRequest] = useState<{ draft: ReviewDraft; delay: number } | null>(
    recovery.draft === null ? null : { draft: recovery.draft, delay: 600 },
  );

  useEffect(() => {
    if (request === null) return;
    let current = true;
    const timer = setTimeout(() => {
      setStatus("saving");
      service.save(book, request.draft).then(
        (saved) => {
          if (!current) return;
          setRequest(null);
          setStatus("saved");
          setBackupError("");
          onSaved(saved);
        },
        () => { if (current) setStatus("failed"); },
      );
    }, request.delay);
    return () => { current = false; clearTimeout(timer); };
  }, [service, book, request, onSaved]);

  function edit(changes: Partial<ReviewDraft>) {
    const next = { ...draft, ...changes };
    setDraft(next);
    try {
      service.remember(book, next);
      setBackupError("");
    } catch {
      setBackupError("Could not keep a recovery copy. Keep this editor open until the review is saved.");
    }
    setStatus("pending");
    setRequest({ draft: next, delay: 600 });
  }

  return (
    <section aria-label="Book review" className="space-y-4" onKeyDown={(event) => {
      if (!isCommandKey(event.nativeEvent, "s")) return;
      event.preventDefault();
      if (status === "pending" || status === "failed") setRequest({ draft, delay: 0 });
    }}>
      <fieldset>
        <legend className="font-medium">Your rating</legend>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          {[1, 2, 3, 4, 5].map((rating) => (
            <button key={rating} type="button" aria-label={`Rate ${rating} out of 5`}
              aria-pressed={draft.rating === rating} onClick={() => edit({ rating })}
              className={`min-h-8 min-w-8 rounded text-2xl ${rating <= (draft.rating ?? 0) ? "text-amber-700 dark:text-amber-300" : "text-slate-600 dark:text-slate-400"}`}>
              {rating <= (draft.rating ?? 0) ? "★" : "☆"}
            </button>
          ))}
          {draft.rating !== null && <button type="button" className="ml-2 text-sm underline" onClick={() => edit({ rating: null })}>Clear rating</button>}
        </div>
      </fieldset>
      <label className="grid gap-2 font-medium">Key takeaway
        <input value={draft.keyTakeaway} onChange={(event) => edit({ keyTakeaway: event.target.value })}
          className="rounded-lg border border-slate-400 bg-white px-3 py-2 font-normal dark:bg-slate-900" />
      </label>
      <MarkdownEditor id="review-content" label="Review" value={draft.text}
        onChange={(text) => edit({ text: history.edit(text) })}
        onKeyDown={(event) => {
          if (!event.metaKey || event.key.toLowerCase() !== "z" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          edit({ text: event.shiftKey ? history.redo() : history.undo() });
        }} />
      <div className="flex gap-3 text-sm">
        <button type="button" className="underline disabled:opacity-50" disabled={!history.canUndo} onClick={() => edit({ text: history.undo() })}>Undo</button>
        <button type="button" className="underline disabled:opacity-50" disabled={!history.canRedo} onClick={() => edit({ text: history.redo() })}>Redo</button>
        {(status === "pending" || status === "failed") &&
          <button type="button" aria-keyshortcuts="Meta+S" className="font-semibold underline" onClick={() => setRequest({ draft, delay: 0 })}>
            {status === "failed" ? "Retry save" : "Save now"}
          </button>}
      </div>
      {backupError && <p role="alert" className="page-state">{backupError}</p>}
      {status === "failed" && <p role="alert" className="page-state">Could not save this review. Your text is still in the editor.</p>}
      <p role="status" className="text-sm text-slate-600 dark:text-slate-300">
        {status === "saved" ? "Saved" : status === "pending" ? "Unsaved changes" : status === "saving" ? "Saving…" : ""}
      </p>
    </section>
  );
}
