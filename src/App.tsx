import { useState } from "react";
import type { BookService } from "./application/services/BookService";
import type { LibraryService } from "./application/services/LibraryService";
import { LibraryPage, type LibraryView } from "./ui/pages/LibraryPage";
import { BookFormPage } from "./ui/pages/BookFormPage";
import "./App.css";

interface AppProps {
  readonly library: LibraryService;
  readonly books: BookService;
}

function App({ library, books }: AppProps) {
  const [editor, setEditor] = useState<{ id: number | null } | null>(null);
  const [view, setView] = useState<LibraryView>("grid");

  return (
    <main className="min-h-screen bg-slate-50 px-5 py-8 text-slate-900 sm:px-8 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto max-w-5xl">
        <h1 className="mb-7 text-xl font-semibold tracking-tight text-indigo-800 dark:text-indigo-200">Bookorner</h1>
        {editor
          ? <BookFormPage service={books} bookId={editor.id} onClose={() => setEditor(null)} />
          : <LibraryPage
              service={library}
              view={view}
              onViewChange={setView}
              onAdd={() => setEditor({ id: null })}
              onEdit={(id) => setEditor({ id })}
            />}
      </div>
    </main>
  );
}

export default App;
