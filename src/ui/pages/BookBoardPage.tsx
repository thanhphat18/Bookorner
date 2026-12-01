import { useEffect, useState } from "react";
import type { BookService } from "../../application/services/BookService";
import type { Book } from "../../domain/entities/Book";
import { NotFoundError } from "../../domain/errors/NotFoundError";
import { BookCoverPlaceholder, BookMetadata } from "../components/BookPresentation";
import { DeleteBookButton } from "../components/DeleteBookButton";

interface BookBoardPageProps {
  readonly service: BookService;
  readonly bookId: number;
  readonly onBack: () => void;
  readonly onDeleted: () => void;
  readonly onEdit: () => void;
}

function OverviewField({ title, text }: { readonly title: string; readonly text: string | null }) {
  return (
    <div>
      <h4 className="font-medium">{title}</h4>
      {text
        ? <p className="mt-1 wrap-break-word whitespace-pre-wrap">{text}</p>
        : <p className="mt-1 text-slate-600 dark:text-slate-300">Nothing added yet.</p>}
    </div>
  );
}

export function BookBoardPage({ service, bookId, onBack, onEdit, onDeleted }: BookBoardPageProps) {
  const [book, setBook] = useState<Book | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    service.get(bookId).then(
      (result) => { if (active) setBook(result); },
      (cause: unknown) => {
        if (active) setError(cause instanceof NotFoundError ? cause.message : "Could not load this book.");
      },
    );
    return () => { active = false; };
  }, [service, bookId]);

  return (
    <section aria-label="Book Board">
      <button type="button" onClick={onBack} className="mb-6 text-sm font-medium text-indigo-800 underline dark:text-indigo-200">
        Back to Library
      </button>
      {error && <p role="alert">{error}</p>}
      {book === null && !error && <p role="status">Loading book…</p>}
      {book && (
        <>
          <header className="flex items-start gap-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <BookCoverPlaceholder title={book.details.title} />
            <div className="min-w-0">
              <h2 className="wrap-break-word text-3xl font-semibold tracking-tight">{book.details.title}</h2>
              {book.details.subtitle && <p className="mt-1 wrap-break-word text-slate-600 dark:text-slate-300">{book.details.subtitle}</p>}
              <BookMetadata authorNames={book.details.authorNames} status={book.details.status} rating={book.details.rating} />
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" onClick={onEdit} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold dark:border-slate-700">Edit book</button>
                <DeleteBookButton title={book.details.title} onDelete={() => service.delete(bookId)} onDeleted={onDeleted} />
              </div>
            </div>
          </header>
          <section aria-labelledby="overview-heading" className="mt-7">
            <h3 id="overview-heading" className="text-xl font-semibold">Overview</h3>
            <div className="mt-4 space-y-5">
              <OverviewField title="Summary" text={book.details.summary} />
              <OverviewField title="Context" text={book.details.context} />
              {book.details.keyTakeaway && <OverviewField title="Key takeaway" text={book.details.keyTakeaway} />}
            </div>
          </section>
        </>
      )}
    </section>
  );
}
