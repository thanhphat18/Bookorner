import { useState } from "react";
import type { BookService } from "./application/services/BookService";
import type { LibraryService } from "./application/services/LibraryService";
import { BookBoardPage } from "./ui/pages/BookBoardPage";
import { BookFormPage } from "./ui/pages/BookFormPage";
import { LibraryPage, type LibraryView } from "./ui/pages/LibraryPage";
import "./App.css";

interface AppProps {
  readonly library: LibraryService;
  readonly books: BookService;
}

type BookPage =
  | { readonly kind: "library" }
  | { readonly kind: "board"; readonly id: number }
  | { readonly kind: "editor"; readonly id: number | null; readonly returnToBoard: boolean };

function App({ library, books }: AppProps) {
  const [page, setPage] = useState<BookPage>({ kind: "library" });
  const [view, setView] = useState<LibraryView>("grid");

  function renderPage() {
    switch (page.kind) {
      case "board":
        return <BookBoardPage
          key={page.id}
          service={books}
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
          onClose={() => setPage(page.returnToBoard && page.id !== null
            ? { kind: "board", id: page.id }
            : { kind: "library" })}
        />;
      case "library":
        return <LibraryPage
          service={library}
          view={view}
          onViewChange={setView}
          onAdd={() => setPage({ kind: "editor", id: null, returnToBoard: false })}
          onOpen={(id) => setPage({ kind: "board", id })}
          onEdit={(id) => setPage({ kind: "editor", id, returnToBoard: false })}
        />;
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 px-5 py-8 text-slate-900 sm:px-8 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto max-w-5xl">
        <h1 className="mb-7 text-xl font-semibold tracking-tight text-indigo-800 dark:text-indigo-200">Bookorner</h1>
        {renderPage()}
      </div>
    </main>
  );
}

export default App;
