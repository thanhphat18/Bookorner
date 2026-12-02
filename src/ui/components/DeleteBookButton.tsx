import { useId, useRef, useState } from "react";
import { NotFoundError } from "../../domain/errors/NotFoundError";

interface DeleteBookButtonProps {
  readonly title: string;
  readonly onDelete: () => Promise<void>;
  readonly onDeleted: () => void;
}

export function DeleteBookButton({ title, onDelete, onDeleted }: DeleteBookButtonProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const headingId = useId();
  const descriptionId = useId();
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  function openConfirmation() {
    setError("");
    dialog.current?.showModal();
    cancel.current?.focus();
  }

  async function confirmDelete() {
    if (deleting) return;
    setDeleting(true);
    setError("");

    try {
      await onDelete();
    } catch (cause) {
      setError(cause instanceof NotFoundError ? cause.message : "Could not delete this book. Try again.");
      setDeleting(false);
      return;
    }

    dialog.current?.close();
    onDeleted();
  }

  return (
    <>
      <button
        type="button"
        onClick={openConfirmation}
        aria-label={`Delete book: ${title}`}
        aria-haspopup="dialog"
        className="rounded-lg border border-red-300 px-3 py-2 text-sm font-semibold text-red-800 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:hover:bg-red-950 dark:border-red-800 dark:text-red-200"
      >
        Delete book
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={headingId}
        aria-describedby={descriptionId}
        onCancel={(event) => { if (deleting) event.preventDefault(); }}
        className="m-auto w-[calc(100%_-_2rem)] max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-xl backdrop:bg-slate-950/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <h3 id={headingId} className="text-xl font-semibold">Permanently delete this book?</h3>
        <p id={descriptionId} className="mt-3 wrap-break-word text-sm">
          Deleting <strong>{title}</strong> also removes its notes, review, and saved reading history.
        </p>
        {error && <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
        <div className="mt-5 flex flex-wrap justify-end gap-3">
          <button ref={cancel} type="button" disabled={deleting} onClick={() => dialog.current?.close()} className="rounded-lg border border-slate-300 px-4 py-2 font-semibold disabled:opacity-50 dark:border-slate-700">
            Cancel
          </button>
          <button type="button" disabled={deleting} onClick={confirmDelete} className="rounded-lg bg-red-700 px-4 py-2 font-semibold text-white enabled:hover:bg-red-800 disabled:opacity-50">
            {deleting ? "Deleting…" : "Delete permanently"}
          </button>
        </div>
      </dialog>
    </>
  );
}
