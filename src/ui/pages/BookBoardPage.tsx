import { useCallback, useEffect, useState } from "react";
import type { ReviewDraft } from "../../application/ports/ReviewRepository";
import type { NoteService } from "../../application/services/NoteService";
import type { ReviewService } from "../../application/services/ReviewService";
import type { TagService } from "../../application/services/TagService";
import type { BookService } from "../../application/services/BookService";
import type { Book } from "../../domain/entities/Book";
import { NotFoundError } from "../../domain/errors/NotFoundError";
import { BookCoverPlaceholder, BookMetadata } from "../components/BookPresentation";
import { DeleteBookButton } from "../components/DeleteBookButton";

import { NotesPanel } from "../components/NotesPanel";
import { ReviewPanel } from "../components/ReviewPanel";
import { TagsPanel } from "../components/TagsPanel";

const tabs = [
  { id: "overview", label: "Overview" },
  { id: "notes", label: "Notes and Quotes" },
  { id: "review", label: "Review" },
] as const;
type BoardTab = (typeof tabs)[number]["id"];

interface BookBoardPageProps {
  readonly service: BookService;
  readonly notes: NoteService;
  readonly reviews: ReviewService;
  readonly tags: TagService;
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

export function BookBoardPage({ service, notes, reviews, tags, bookId, onBack, onEdit, onDeleted }: BookBoardPageProps) {
  const [book, setBook] = useState<Book | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<BoardTab>("overview");
  const [opened, setOpened] = useState<ReadonlySet<BoardTab>>(() => new Set(["overview"]));

  function openTab(next: BoardTab) {
    setTab(next);
    setOpened((previous) => previous.has(next) ? previous : new Set([...previous, next]));
  }

  const updateReview = useCallback((saved: ReviewDraft) => {
    setBook((current) => current?.revise({
      title: current.details.title, rating: saved.rating, keyTakeaway: saved.keyTakeaway, review: saved.text,
    }) ?? null);
  }, []);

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
                <DeleteBookButton title={book.details.title} onDelete={async () => {
                  await service.delete(bookId);
                  if (book.identity) reviews.discard(book.identity);
                }} onDeleted={onDeleted} />
              </div>
            </div>
          </header>
          <div role="tablist" aria-label="Book sections" className="mt-7 flex flex-wrap gap-2 border-b border-slate-300 dark:border-slate-700">
            {tabs.map(({ id, label }, index) => (
              <button key={id} id={`book-tab-${id}`} type="button" role="tab" aria-selected={tab === id}
                aria-controls={`book-panel-${id}`} tabIndex={tab === id ? 0 : -1} onClick={() => openTab(id)}
                onKeyDown={(event) => {
                  let next: BoardTab;
                  switch (event.key) {
                    case "ArrowRight": next = tabs[(index + 1) % tabs.length].id; break;
                    case "ArrowLeft": next = tabs[(index + tabs.length - 1) % tabs.length].id; break;
                    case "Home": next = tabs[0].id; break;
                    case "End": next = tabs[tabs.length - 1].id; break;
                    default: return;
                  }
                  event.preventDefault();
                  openTab(next);
                  event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`#book-tab-${next}`)?.focus();
                }}
                className="rounded-t-lg px-3 py-2 text-sm font-semibold aria-selected:bg-indigo-100 aria-selected:text-indigo-900 dark:aria-selected:bg-indigo-900 dark:aria-selected:text-indigo-100">
                {label}
              </button>
            ))}
          </div>
          <section id="book-panel-overview" role="tabpanel" aria-labelledby="book-tab-overview" hidden={tab !== "overview"}>
            <div className="mt-4 space-y-5">
              <OverviewField title="Summary" text={book.details.summary} />
              <OverviewField title="Context" text={book.details.context} />
              {book.details.keyTakeaway && <OverviewField title="Key takeaway" text={book.details.keyTakeaway} />}
              <TagsPanel service={tags} bookId={bookId} />
            </div>
          </section>
          <div id="book-panel-notes" role="tabpanel" aria-labelledby="book-tab-notes" hidden={tab !== "notes"} className="mt-5">
            {opened.has("notes") && <NotesPanel service={notes} bookId={bookId} />}
          </div>
          <div id="book-panel-review" role="tabpanel" aria-labelledby="book-tab-review" hidden={tab !== "review"} className="mt-5">
            {opened.has("review") && book.identity && <ReviewPanel service={reviews} book={book.identity}
              initial={{ text: book.details.review ?? "", keyTakeaway: book.details.keyTakeaway ?? "", rating: book.details.rating }}
              onSaved={updateReview} />}
          </div>
        </>
      )}
    </section>
  );
}
