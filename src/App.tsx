import { useState } from "react";
import type { BookPersistenceService } from "./application/services/BookPersistenceService";
import type { LibraryService } from "./application/services/LibraryService";
import { LibraryPage, type LibraryView } from "./ui/pages/LibraryPage";
import { QuickAddBook } from "./ui/pages/QuickAddBook";
import "./App.css";

interface AppProps {
  readonly library: LibraryService;
  readonly bookPersistence: BookPersistenceService;
}

function App({ library, bookPersistence }: AppProps) {
  const [adding, setAdding] = useState(false);
  const [view, setView] = useState<LibraryView>("grid");

  return (
    <main className="min-h-screen bg-slate-50 px-5 py-8 text-slate-900 sm:px-8 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto max-w-5xl">
        <h1 className="mb-7 text-xl font-semibold tracking-tight text-indigo-800 dark:text-indigo-200">Bookorner</h1>
        {adding
          ? <QuickAddBook service={bookPersistence} onClose={() => setAdding(false)} />
          : <LibraryPage service={library} view={view} onViewChange={setView} onAdd={() => setAdding(true)} />}
      </div>
    </main>
  );
}

export default App;
