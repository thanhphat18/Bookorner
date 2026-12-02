import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import {
  createAuthorService, createBookConnectionService, createBookImportService, createBookService, createCoverService, createLibraryService, createMaintenanceService, createNoteService, createReviewService, createStatsService, createTagService,
} from "./infrastructure/composition";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App authors={createAuthorService()} library={createLibraryService()} books={createBookService()} covers={createCoverService()}
      bookImport={createBookImportService()} connections={createBookConnectionService()} notes={createNoteService()} reviews={createReviewService()} tags={createTagService()}
      maintenance={createMaintenanceService()} stats={createStatsService()} />
  </React.StrictMode>,
);
