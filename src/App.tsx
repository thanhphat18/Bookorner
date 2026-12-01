import type { BookPersistenceService } from "./application/services/BookPersistenceService";
import { BookPersistenceDemo } from "./ui/pages/BookPersistenceDemo";
import "./App.css";

interface AppProps {
  readonly bookPersistence: BookPersistenceService;
}

function App({ bookPersistence }: AppProps) {
  return (
    <main className="min-h-screen bg-slate-50 px-5 py-10 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <h1 className="mb-8 text-center text-4xl font-bold tracking-tight text-indigo-700 dark:text-indigo-300">
        Welcome to Bookorner
      </h1>
      <BookPersistenceDemo service={bookPersistence} />
    </main>
  );
}

export default App;
