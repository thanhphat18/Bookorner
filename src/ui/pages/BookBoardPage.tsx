import { useCallback, useEffect, useRef, useState } from "react";
import type { ReviewDraft } from "../../application/ports/ReviewRepository";
import type { NoteService } from "../../application/services/NoteService";
import type { ReviewService } from "../../application/services/ReviewService";
import type { TagService } from "../../application/services/TagService";
import type { ReadingService } from "../../application/services/ReadingService";
import { ReadingProgressValue } from "../components/ReadingProgressValue";
import type { BookService } from "../../application/services/BookService";
import type { Book } from "../../domain/entities/Book";
import { NotFoundError } from "../../domain/errors/NotFoundError";
import { formatBookYear } from "../../lib/bookYear";
import type { CoverService } from "../../application/services/CoverService";
import { BookCover } from "../components/BookCover";
import { BookMetadata, formatLabels, sourceTypeLabels } from "../components/BookPresentation";
import { DeleteBookButton } from "../components/DeleteBookButton";

import { NotesPanel } from "../components/NotesPanel";
import { ReviewPanel } from "../components/ReviewPanel";
import { TagsPanel } from "../components/TagsPanel";

const tabs = [
  { id: "overview", label: "Overview" },
  { id: "notes", label: "Notes & Quotes" },
  { id: "review", label: "Review" },
  { id: "source", label: "Source" },
] as const;
type BoardTab = (typeof tabs)[number]["id"];

interface BookBoardPageProps {
  readonly covers: CoverService;
  readonly service: BookService;
  readonly reading: ReadingService;
  readonly readingRevision: number;
  readonly notes: NoteService;
  readonly reviews: ReviewService;
  readonly tags: TagService;
  readonly bookId: number;
  readonly onBack: () => void;
  readonly onRead: () => void;
  readonly onDelete: () => Promise<void>;
  readonly onDeleted: () => void;
  readonly onEdit: () => void;
}

function OverviewField({ title, text }: { readonly title: string; readonly text: string | null }) {
  return (
    <div>
      <h3 className="font-medium">{title}</h3>
      {text
        ? <p className="mt-1 wrap-break-word whitespace-pre-wrap">{text}</p>
        : <p className="mt-1 text-slate-600 dark:text-slate-300">Nothing added yet.</p>}
    </div>
  );
}

export default function BookBoardPage({ service, reading, readingRevision, covers, notes, reviews, tags, bookId, onBack, onRead, onEdit, onDelete, onDeleted }: BookBoardPageProps) {
  const back = useRef<HTMLButtonElement>(null);
  const [book, setBook] = useState<Book | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [progressAttempt, setProgressAttempt] = useState(0);
  const [position, setPosition] = useState<{
    readonly bookId: number;
    readonly page: number | null;
    readonly error?: boolean;
  }>();
  const [tab, setTab] = useState<BoardTab>("overview");
  const [opened, setOpened] = useState<ReadonlySet<BoardTab>>(() => new Set(["overview"]));

  useEffect(() => { back.current?.focus(); }, []);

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
  }, [service, bookId, attempt]);

  useEffect(() => {
    let active = true;
    reading.position(bookId).then(
      ({ currentPage }) => { if (active) setPosition({ bookId, page: currentPage }); },
      () => { if (active) setPosition({ bookId, page: null, error: true }); },
    );
    return () => { active = false; };
  }, [bookId, reading, readingRevision, progressAttempt]);

  const savedPosition = position?.bookId === bookId ? position : undefined;

  return (
    <section aria-label="Book Board">
      <button ref={back} type="button" onClick={onBack} className="mb-6 text-sm font-medium text-indigo-800 underline dark:text-indigo-200">
        Back to Library
      </button>
      {error && <div className="page-state">
        <p role="alert">{error}</p>
        <button type="button" className="state-action" onClick={() => {
          setError("");
          setAttempt((previous) => previous + 1);
        }}>Retry loading book</button>
      </div>}
      {book === null && !error && <p role="status" className="page-state">Loading book…</p>}
      {book && (
        <>
          <header className="flex items-start gap-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <BookCover service={covers} path={book.details.coverPath} title={book.details.title} size="full" />
            <div className="min-w-0">
              <h2 className="wrap-break-word text-3xl font-semibold tracking-tight">{book.details.title}</h2>
              <BookMetadata authorNames={book.details.authorNames} status={book.details.status} rating={book.details.rating} />
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" onClick={onEdit} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold dark:border-slate-700">Edit book</button>
                <DeleteBookButton title={book.details.title} onDelete={onDelete} onDeleted={onDeleted} />
              </div>
            </div>
          </header>
          <section aria-labelledby="board-progress-heading"
            className="mt-4 space-y-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <h3 id="board-progress-heading" className="font-semibold">Reading progress</h3>
              <button type="button" onClick={onRead} className="state-action mt-0">Resume reading</button>
            </div>
            {!savedPosition && <p role="status" className="text-sm">Loading reading progress…</p>}
            {savedPosition?.error && <div className="text-sm">
              <p role="alert">Could not load reading progress.</p>
              <button type="button" className="state-action" onClick={() => {
                setPosition(undefined);
                setProgressAttempt((previous) => previous + 1);
              }}>Retry progress</button>
            </div>}
            {savedPosition && !savedPosition.error && <ReadingProgressValue page={savedPosition.page}
              total={book.details.pageCount} />}
          </section>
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
          <section id="book-panel-overview" role="tabpanel" aria-labelledby="book-tab-overview" hidden={tab !== "overview"} tabIndex={0}>
            <div className="mt-4 space-y-5">
              <dl className="grid gap-4 sm:grid-cols-2">
                <div>
                  <dt className="font-medium">Composed year</dt>
                  <dd>{formatBookYear(book.details.composedYear)}</dd>
                  <dd className="text-sm text-slate-600 dark:text-slate-300">When the original work was written or completed.</dd>
                </div>
                <div>
                  <dt className="font-medium">Published year (edition)</dt>
                  <dd>{formatBookYear(book.details.publishedYear)}
                    {book.details.publishedYear !== null && !book.details.editionYearConfirmed && " · Unconfirmed edition year"}
                  </dd>
                  <dd className="text-sm text-slate-600 dark:text-slate-300">For the edition matching the recorded publisher and page count.</dd>
                </div>
              </dl>
              <OverviewField title="Summary" text={book.details.summary} />
              <OverviewField title="Context" text={book.details.context} />
              {book.details.keyTakeaway && <OverviewField title="Key takeaway" text={book.details.keyTakeaway} />}
              <TagsPanel service={tags} bookId={bookId} />
            </div>
          </section>
          <div id="book-panel-notes" role="tabpanel" aria-labelledby="book-tab-notes" hidden={tab !== "notes"} tabIndex={0} className="mt-5">
            {opened.has("notes") && <NotesPanel service={notes} bookId={bookId} />}
          </div>
          <div id="book-panel-review" role="tabpanel" aria-labelledby="book-tab-review" hidden={tab !== "review"} tabIndex={0} className="mt-5">
            {opened.has("review") && book.identity && <ReviewPanel service={reviews} book={book.identity}
              initial={{ text: book.details.review ?? "", keyTakeaway: book.details.keyTakeaway ?? "", rating: book.details.rating }}
              onSaved={updateReview} />}
          </div>
          <section id="book-panel-source" role="tabpanel" aria-labelledby="book-tab-source" hidden={tab !== "source"} tabIndex={0} className="mt-5">
            <dl className="grid gap-4 sm:grid-cols-2">
              {([
                ["Format", book.details.format && formatLabels[book.details.format]],
                ["Source type", book.details.sourceType && sourceTypeLabels[book.details.sourceType]],
                ["Source detail", book.details.sourceDetail],
                ["Location", book.details.location],
              ] as const).map(([label, value]) => (
                <div key={label}>
                  <dt className="font-medium">{label}</dt>
                  <dd className="mt-1 wrap-break-word whitespace-pre-wrap">{value ?? "Unspecified"}</dd>
                </div>
              ))}
            </dl>
            <button type="button" onClick={onEdit} className="mt-4 rounded-sm text-sm font-medium text-indigo-800 underline dark:text-indigo-200">
              Edit book details
            </button>
          </section>
        </>
      )}
    </section>
  );
}
