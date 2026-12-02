import { lazy, Suspense, useEffect, useState } from "react";
import type { BookFilters } from "./domain/specifications/BookSpecification";
import { defaultLibrarySort } from "./ui/components/LibraryControls";
import type { AuthorService } from "./application/services/AuthorService";
import type { CoverService } from "./application/services/CoverService";
import type { BookConnectionService } from "./application/services/BookConnectionService";
import type { BookImportService } from "./application/services/BookImportService";
import type { BookService } from "./application/services/BookService";
import type { LibraryService } from "./application/services/LibraryService";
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

const BookBoardPage = lazy(() => import("./ui/pages/BookBoardPage"));

interface AppProps {
  readonly authors: AuthorService;
  readonly library: LibraryService;
  readonly books: BookService;
  readonly bookImport: BookImportService;
  readonly connections: BookConnectionService;
  readonly covers: CoverService;
  readonly notes: NoteService;
  readonly reviews: ReviewService;
  readonly tags: TagService;
  readonly maintenance: MaintenanceService;
  readonly stats: StatsService;
}

type BookPage =
  | { readonly kind: "library" | "authors" | "settings" | "stats" }
  | { readonly kind: "board" | "author"; readonly id: number }
  | { readonly kind: "editor"; readonly id: number | null; readonly returnToBoard: boolean };

const connectionsPreference = "bookorner.related-books.enabled";

const importPreference = "bookorner.ai-import.enabled";
const statsPreference = "bookorner.reading-stats.enabled";

function App({ library, books, bookImport, authors, notes, reviews, tags, covers, connections, maintenance, stats }: AppProps) {
  const [connectionsEnabled, setConnectionsEnabled] = useState(() =>
    window.localStorage.getItem(connectionsPreference) === "true",
  );
  const [importEnabled, setImportEnabled] = useState(() => window.localStorage.getItem(importPreference) === "true");
  const [statsEnabled, setStatsEnabled] = useState(() => window.localStorage.getItem(statsPreference) === "true");
  const [restoring, setRestoring] = useState(false);
  const [page, setPage] = useState<BookPage>({ kind: "library" });
  const [view, setView] = useState<LibraryView>("grid");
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
      setPage({ kind: "editor", id: null, returnToBoard: false });
    }
    window.addEventListener("keydown", openNewBook);
    return () => window.removeEventListener("keydown", openNewBook);
  }, [canOpenNewBook]);

  const active = page.kind === "editor"
    ? (page.id === null ? "add" : "library")
    : page.kind === "board" ? "library" : page.kind === "author" ? "authors" : page.kind;

  function changeConnectionsPreference(enabled: boolean) {
    window.localStorage.setItem(connectionsPreference, String(enabled));
    setConnectionsEnabled(enabled);
  }

  function changeImportPreference(enabled: boolean) {
    window.localStorage.setItem(importPreference, String(enabled));
    setImportEnabled(enabled);
  }

  function changeStatsPreference(enabled: boolean) {
    window.localStorage.setItem(statsPreference, String(enabled));
    setStatsEnabled(enabled);
  }

  function navigate(destination: NavigationDestination) {
    if (destination === page.kind ||
        (destination === "add" && page.kind === "editor" && page.id === null)) return;
    setPage(destination === "add"
      ? { kind: "editor", id: null, returnToBoard: false }
      : { kind: destination });
  }

  async function deleteBook(id: number) {
    const { identity } = await books.get(id);
    await books.delete(id);
    connections.bookDeleted();
    if (identity) reviews.discard(identity);
  }

  function renderPage() {
    switch (page.kind) {
      case "authors":
        return <AuthorsPage service={authors} onOpen={(id) => setPage({ kind: "author", id })} />;
      case "author":
        return <AuthorPage
          key={page.id}
          service={authors}
          authorId={page.id}
          onBack={() => setPage({ kind: "authors" })}
          onMerged={(id) => setPage((current) => current === page ? { kind: "author", id } : current)}
          onOpenBook={(id) => setPage({ kind: "board", id })}
        />;
      case "settings":
        return <SettingsPage maintenance={maintenance} connectionsEnabled={connectionsEnabled}
          onConnectionsChange={changeConnectionsPreference} importEnabled={importEnabled} onImportChange={changeImportPreference}
          statsEnabled={statsEnabled} onStatsChange={changeStatsPreference} onRestoring={setRestoring} />;
      case "stats":
        return <StatsPage service={stats} />;
      case "board":
        return <Suspense fallback={<p role="status" className="page-state">Opening book…</p>}><BookBoardPage
          key={page.id}
          service={books}
          covers={covers}
          notes={notes} reviews={reviews} tags={tags}
          connections={connectionsEnabled ? connections : undefined}
          onOpenBook={(id) => setPage({ kind: "board", id })}
          bookId={page.id}
          onBack={() => setPage({ kind: "library" })}
          onDelete={() => deleteBook(page.id)}
          onDeleted={() => setPage({ kind: "library" })}
          onEdit={() => setPage({ kind: "editor", id: page.id, returnToBoard: true })}
        /></Suspense>;
      case "editor":
        return <BookFormPage
          key={page.id ?? "new"}
          service={books}
          covers={covers}
          bookId={page.id}
          importService={importEnabled && page.id === null ? bookImport : undefined}
          onOpenExisting={(id) => setPage({ kind: "board", id })}
          onClose={() => setPage((current) => {
            if (current !== page) return current;
            return page.returnToBoard && page.id !== null
              ? { kind: "board", id: page.id }
              : { kind: "library" };
          })}
        />;
      case "library":
        return <LibraryPage
          service={library}
          connections={connectionsEnabled ? connections : undefined}
          covers={covers}
          view={view}
          search={search}
          onSearch={setSearch}
          filters={filters}
          onFilters={setFilters}
          sort={sort}
          onSort={setSort}
          onViewChange={setView}
          onAdd={() => setPage({ kind: "editor", id: null, returnToBoard: false })}
          onOpen={(id) => setPage({ kind: "board", id })}
          onDelete={deleteBook}
          onEdit={(id) => setPage({ kind: "editor", id, returnToBoard: false })}
        />;
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto max-w-7xl sm:grid sm:min-h-screen sm:grid-cols-[11rem_minmax(0,1fr)]">
        <aside className="border-b border-slate-200 bg-white px-3 py-4 sm:border-r sm:border-b-0 sm:px-4 sm:py-7 dark:border-slate-800 dark:bg-slate-900">
          <h1 className="mb-4 px-3 text-xl font-semibold tracking-tight text-indigo-800 dark:text-indigo-200">Bookorner</h1>
          <AppNavigation active={active} onNavigate={navigate} statsEnabled={statsEnabled} disabled={restoring}
            newBookShortcut={canOpenNewBook} />
        </aside>
        <main className="min-w-0 px-4 py-6 sm:px-7 sm:py-8 lg:px-10">{renderPage()}</main>
      </div>
    </div>
  );
}

export default App;
