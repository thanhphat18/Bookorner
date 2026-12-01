import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { createBookPersistenceService } from "./infrastructure/composition";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App bookPersistence={createBookPersistenceService()} />
  </React.StrictMode>,
);
