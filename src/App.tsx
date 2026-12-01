import { useState } from "react";
import type { BookFilters } from "./domain/specifications/BookSpecification";
import { defaultLibrarySort } from "./ui/components/LibraryControls";
import type { AuthorService } from "./application/services/AuthorService";
import type { BookService } from "./application/services/BookService";
import type { LibraryService } from "./application/services/LibraryService";
import type { NoteService } from "./application/services/NoteService";
import type { ReviewService } from "./application/services/ReviewService";
import type { TagService } from "./application/services/TagService";
import { AppNavigation, type NavigationDestination } from "./ui/components/AppNavigation";
import { AuthorsPage } from "./ui/pages/AuthorsPage";
import { BookBoardPage } from "./ui/pages/BookBoardPage";
import { BookFormPage } from "./ui/pages/BookFormPage";
import { LibraryPage, type LibraryView } from "./ui/pages/LibraryPage";
import { SettingsPage } from "./ui/pages/SettingsPage";
import "./App.css";

interface AppProps {
  readonly authors: AuthorService;
  readonly library: LibraryService;
  readonly books: BookService;
  readonly notes: NoteService;
  readonly reviews: ReviewService;
  readonly tags: TagService;
}

type BookPage =
  | { readonly kind: "library" | "authors" | "settings" }
  | { readonly kind: "board"; readonly id: number }
  | { readonly kind: "editor"; readonly id: number | null; readonly returnToBoard: boolean };

function App({ library, books, authors, notes, reviews, tags }: AppProps) {
  const [page, setPage] = useState<BookPage>({ kind: "library" });
  const [view, setView] = useState<LibraryView>("grid");
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<BookFilters>({});
  const [sort, setSort] = useState(defaultLibrarySort);

  const active = page.kind === "editor"
    ? (page.id === null ? "add" : "library")
    : page.kind === "board" ? "library" : page.kind;

  function navigate(destination: NavigationDestination) {
    if (destination === page.kind ||
        (destination === "add" && page.kind === "editor" && page.id === null)) return;
    setPage(destination === "add"
      ? { kind: "editor", id: null, returnToBoard: false }
      : { kind: destination });
  }

  function renderPage() {
    switch (page.kind) {
      case "authors":
        return <AuthorsPage service={authors} />;
      case "settings":
        return <SettingsPage />;
      case "board":
        return <BookBoardPage
          key={page.id}
          service={books}
          notes={notes} reviews={reviews} tags={tags}
          bookId={page.id}
          onBack={() => setPage({ kind: "library" })}
          onDeleted={() => setPage({ kind: "library" })}
          onEdit={() => setPage({ kind: "editor", id: page.id, returnToBoard: true })}
        />;
      case "editor":
        return <BookFormPage
          key={page.id ?? "new"}
          service={books}
          bookId={page.id}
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
          onEdit={(id) => setPage({ kind: "editor", id, returnToBoard: false })}
        />;
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto max-w-7xl sm:grid sm:min-h-screen sm:grid-cols-[11rem_minmax(0,1fr)]">
        <aside className="border-b border-slate-200 p-4 sm:border-r sm:border-b-0 dark:border-slate-800">
          <h1 className="mb-4 px-3 text-xl font-semibold tracking-tight text-indigo-800 dark:text-indigo-200">Bookorner</h1>
          <AppNavigation active={active} onNavigate={navigate} />
        </aside>
        <main className="min-w-0 px-5 py-8 sm:px-8">{renderPage()}</main>
      </div>
    </div>
  );
}

export default App;
