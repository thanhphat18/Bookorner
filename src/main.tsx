import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { createBookService, createLibraryService } from "./infrastructure/composition";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App library={createLibraryService()} books={createBookService()} />
  </React.StrictMode>,
);
