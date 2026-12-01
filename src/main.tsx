import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import {
  createAuthorService, createBookService, createCoverService, createLibraryService, createNoteService, createReviewService, createTagService,
} from "./infrastructure/composition";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App authors={createAuthorService()} library={createLibraryService()} books={createBookService()} covers={createCoverService()}
      notes={createNoteService()} reviews={createReviewService()} tags={createTagService()} />
  </React.StrictMode>,
);
