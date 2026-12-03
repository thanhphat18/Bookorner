import { lazy, Suspense, useEffect, useState } from "react";
import type { BookFilters } from "./domain/specifications/BookSpecification";
import { defaultLibrarySort } from "./ui/components/LibraryControls";
import type { AuthorService } from "./application/services/AuthorService";
import type { CoverService } from "./application/services/CoverService";
import type { BookImportService } from "./application/services/BookImportService";
import type { BookService } from "./application/services/BookService";
import type { LibraryService } from "./application/services/LibraryService";
import type { ReadingService } from "./application/services/ReadingService";
import { capturePreferenceKey, loadCapturePreferences, loadPomodoroPreferences, pomodoroPreferenceKey, type CaptureKind, type PomodoroPreferences } from "./lib/readingPreferences";
import type { NoteService } from "./application/services/NoteService";
import type { ReviewService } from "./application/services/ReviewService";
import type { TagService } from "./application/services/TagService";
import { AppNavigation, type NavigationDestination } from "./ui/components/AppNavigation";
import { AuthorPage } from "./ui/pages/AuthorPage";
import { AuthorsPage } from "./ui/pages/AuthorsPage";
import { BookFormPage } from "./ui/pages/BookFormPage";
import { LibraryPage, type LibraryView } from "./ui/pages/LibraryPage";
import { SettingsPage } from "./ui/pages/SettingsPage";
import { StatsPage } from "./ui/pages/StatsPage";
import type { MaintenanceService } from "./application/services/MaintenanceService";
import type { StatsService } from "./application/services/StatsService";
import { isCommandKey } from "./ui/keyboard";
import "./App.css";

const ReadingModePage = lazy(() => import("./ui/pages/ReadingModePage"));
const BookBoardPage = lazy(() => import("./ui/pages/BookBoardPage"));

interface AppProps {
  readonly authors: AuthorService;
  readonly library: LibraryService;
  readonly books: BookService;
  readonly bookImport: BookImportService;
  readonly covers: CoverService;
  readonly notes: NoteService;
  readonly reading: ReadingService;
  readonly reviews: ReviewService;
  readonly tags: TagService;
  readonly maintenance: MaintenanceService;
  readonly stats: StatsService;
}

type BookPage =
  | { readonly kind: "library" | "authors" | "settings" | "stats" }
  | { readonly kind: "board"; readonly id: number }
  | { readonly kind: "author"; readonly id: number; readonly action?: "edit" | "merge" | "delete" }
  | { readonly kind: "reading"; readonly id: number; readonly fromLibrary: boolean }
  | { readonly kind: "editor"; readonly id: number | null; readonly returnTo?: "board" | "reading"; readonly fromLibrary?: boolean };


const importPreference = "bookorner.ai-import.enabled";
const statsPreference = "bookorner.reading-stats.enabled";
const readingSectionPreference = "bookorner.library.reading-progress.expanded";

function App({ library, books, bookImport, authors, notes, reading, reviews, tags, covers, maintenance, stats }: AppProps) {
  const [importEnabled, setImportEnabled] = useState(() => window.localStorage.getItem(importPreference) === "true");
  const [statsEnabled, setStatsEnabled] = useState(() => window.localStorage.getItem(statsPreference) === "true");
  const [durations, setDurations] = useState(() => loadPomodoroPreferences(window.localStorage));
  const [shortcuts, setShortcuts] = useState(() => loadCapturePreferences(window.localStorage));
  const [restoring, setRestoring] = useState(false);
  const [importPending, setImportPending] = useState(false);
  const [page, setPage] = useState<BookPage>({ kind: "library" });
  const [view, setView] = useState<LibraryView>("grid");
  const [libraryPage, setLibraryPage] = useState(1);
  const [readingSectionExpanded, setReadingSectionExpanded] = useState(() =>
    window.localStorage.getItem(readingSectionPreference) !== "false");
  const [readingRevision, setReadingRevision] = useState(0);
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<BookFilters>({});
  const [sort, setSort] = useState(defaultLibrarySort);

  // Keep navigation shortcuts out of pages that can hold drafts or confirmations.
  const canOpenNewBook = !restoring && ["library", "authors", "stats"].includes(page.kind);

  useEffect(() => {
    if (!canOpenNewBook) return;
    function openNewBook(event: KeyboardEvent) {
      if (!isCommandKey(event, "n")) return;
      event.preventDefault();
      setPage({ kind: "editor", id: null });
    }
    window.addEventListener("keydown", openNewBook);
    return () => window.removeEventListener("keydown", openNewBook);
  }, [canOpenNewBook]);

  const active = page.kind === "editor"
    ? (page.id === null ? "add" : "library")
    : page.kind === "board" || page.kind === "reading" ? "library" : page.kind === "author" ? "authors" : page.kind;

  function changeDurations(preferences: PomodoroPreferences) {
    window.localStorage.setItem(pomodoroPreferenceKey("focus"), String(preferences.focus));
    window.localStorage.setItem(pomodoroPreferenceKey("break"), String(preferences.break));
    setDurations(preferences);
  }

  function changeCapturePreference(kind: CaptureKind, enabled: boolean) {
    window.localStorage.setItem(capturePreferenceKey(kind), String(enabled));
    setShortcuts((previous) => ({ ...previous, [kind]: enabled }));
  }

  function changeImportPreference(enabled: boolean) {
    window.localStorage.setItem(importPreference, String(enabled));
    setImportEnabled(enabled);
  }

  function changeStatsPreference(enabled: boolean) {
    window.localStorage.setItem(statsPreference, String(enabled));
    setStatsEnabled(enabled);
  }

  function toggleReadingSection() {
    const expanded = !readingSectionExpanded;
    window.localStorage.setItem(readingSectionPreference, String(expanded));
    setReadingSectionExpanded(expanded);
  }

  function navigate(destination: NavigationDestination) {
    if (destination === page.kind ||
        (destination === "add" && page.kind === "editor" && page.id === null)) return;
    setPage(destination === "add"
      ? { kind: "editor", id: null }
      : { kind: destination });
  }

  async function deleteBook(id: number) {
    const { identity } = await books.get(id);
    await books.delete(id);
    if (identity) reviews.discard(identity);
  }

  function renderPage() {
    switch (page.kind) {
      case "authors":
        return <AuthorsPage service={authors} onOpen={(id, action) => setPage({ kind: "author", id, action })} />;
      case "author":
        return <AuthorPage
          key={page.id}
          service={authors}
          authorId={page.id}
          initialMode={page.action}
          onBack={() => setPage({ kind: "authors" })}
          onMerged={(id) => setPage((current) => current === page ? { kind: "author", id } : current)}
          onOpenBook={(id) => setPage({ kind: "board", id })}
        />;
      case "settings":
        return <SettingsPage maintenance={maintenance} importEnabled={importEnabled} onImportChange={changeImportPreference}
          statsEnabled={statsEnabled} onStatsChange={changeStatsPreference} onRestoring={setRestoring}
          shortcuts={shortcuts} onCaptureChange={changeCapturePreference} durations={durations} onDurationsChange={changeDurations} />;
      case "stats":
        return <StatsPage service={stats} />;
      case "reading":
        return <Suspense fallback={<p role="status" className="page-state">Opening Reading Mode…</p>}><ReadingModePage
          key={page.id} bookId={page.id} books={books} reading={reading} notes={notes} shortcuts={shortcuts}
          fromLibrary={page.fromLibrary} durations={durations}
          onProgressSaved={() => setReadingRevision((previous) => previous + 1)}
          onOpenBook={(id) => setPage({ kind: "reading", id, fromLibrary: true })}
          onBack={() => setPage(page.fromLibrary ? { kind: "library" } : { kind: "board", id: page.id })}
          onEdit={() => setPage({ kind: "editor", id: page.id, returnTo: "reading", fromLibrary: page.fromLibrary })}
        /></Suspense>;
      case "board":
        return <Suspense fallback={<p role="status" className="page-state">Opening book…</p>}><BookBoardPage
          key={page.id}
          service={books}
          reading={reading}
          readingRevision={readingRevision}
          covers={covers}
          notes={notes} reviews={reviews} tags={tags}
          bookId={page.id}
          onRead={() => setPage({ kind: "reading", id: page.id, fromLibrary: false })}
          onBack={() => setPage({ kind: "library" })}
          onDelete={() => deleteBook(page.id)}
          onDeleted={() => setPage({ kind: "library" })}
          onEdit={() => setPage({ kind: "editor", id: page.id, returnTo: "board" })}
        /></Suspense>;
      case "editor":
        return <BookFormPage
          key={page.id ?? "new"}
          service={books}
          covers={covers}
          authorService={authors}
          bookId={page.id}
          importService={importEnabled && page.id === null ? bookImport : undefined}
          library={library}
          onImportPending={setImportPending}
          onClose={() => setPage((current) => {
            if (current !== page) return current;
            if (page.id !== null && page.returnTo === "reading") {
              return { kind: "reading", id: page.id, fromLibrary: page.fromLibrary ?? false };
            }
            return page.id !== null && page.returnTo === "board"
              ? { kind: "board", id: page.id }
              : { kind: "library" };
          })}
        />;
      case "library":
        return <LibraryPage
          service={library}
          reading={reading}
          covers={covers}
          view={view}
          search={search}
          onSearch={(value) => { if (value !== search) { setSearch(value); setLibraryPage(1); } }}
          filters={filters}
          onFilters={(value) => { setFilters(value); setLibraryPage(1); }}
          sort={sort}
          onSort={(value) => {
            if (value.key !== sort.key || value.direction !== sort.direction) {
              setSort(value);
              setLibraryPage(1);
            }
          }}
          requestedPage={libraryPage}
          onPageChange={setLibraryPage}
          readingSectionExpanded={readingSectionExpanded}
          onToggleReadingSection={toggleReadingSection}
          readingRevision={readingRevision}
          onViewChange={setView}
          onAdd={() => setPage({ kind: "editor", id: null })}
          onOpen={(id) => setPage({ kind: "board", id })}
          onRead={(id) => setPage({ kind: "reading", id, fromLibrary: true })}
          onEdit={(id) => setPage({ kind: "editor", id })}
        />;
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto max-w-7xl sm:grid sm:min-h-screen sm:grid-cols-[11rem_minmax(0,1fr)]">
        <aside className="border-b border-slate-200 bg-white px-3 py-4 sm:border-r sm:border-b-0 sm:px-4 sm:py-7 dark:border-slate-800 dark:bg-slate-900">
          <h1 className="mb-4 px-3 text-xl font-semibold tracking-tight text-indigo-800 dark:text-indigo-200">Bookorner</h1>
          <AppNavigation active={active} onNavigate={navigate} statsEnabled={statsEnabled} disabled={restoring || importPending}
            newBookShortcut={canOpenNewBook} />
        </aside>
        <main className="min-w-0 px-4 py-6 sm:px-7 sm:py-8 lg:px-10">{renderPage()}</main>
      </div>
    </div>
  );
}

export default App;
