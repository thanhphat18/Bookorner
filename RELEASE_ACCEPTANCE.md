# Bookorner release acceptance

All checks below are pending user verification on the installed macOS app. Run the checklist in order so the same disposable library can be reused.

## Install

1. Quit the running copy of Bookorner. In Finder, drag `Bookorner.app` into Applications. If Finder asks to replace a previous copy, confirm that it is the Bookorner app bundle.
2. For the checks below, create or use a separate macOS user with the short name `bookornerqa`. Sign in to that account and open Bookorner from Applications without Terminal. Its empty library confirms the test account has separate data.
3. Use only test books, images and exports in that account. Keep the real library closed during restore and other destructive checks. Bookorner uses `~/Library/Application Support/com.bookorner.app/` in the signed-in account. Leave the real account’s data folder in place.

## Disposable native checks

- [ ] **Phase 4 · Library and Book Board.** Add ten labelled test books. Try submitting without a title and confirm the form keeps your other entries. Reuse an author, compare grid and list, open Book Board, and edit a title and its Overview. Cancel a deletion, then confirm deletion of one test book. Check that the selected book is gone and another book with the same author is intact. Fully quit with Cmd+Q and reopen from Applications. Confirm the edited title and remaining books are still present.
- [ ] **Phase 5 · Notes, reviews and tags.** Create and preview a long Markdown note with headings, a list and a link. Save a quote with a page number using Cmd+Enter and check the page and kind filter. Edit a note, then test cancel and confirm for note deletion. Enter a review, rating and key takeaway, then check preview, undo, redo and the autosave status. Reuse a genre and an idea tag on two books. Quit and reopen to verify the saved notes and review.
- [ ] **Phase 6 · Covers.** Open and cancel the native picker, then choose a test image and save. Check the thumbnail in grid and list, and the full image on Book Board. Replace and remove a cover and confirm the placeholder appears after removal. Attach several different covers and scroll the grid. Check that removing a shared cover from one test book leaves it visible on the other.
- [ ] **Phase 7 · Search, filters and performance.** Use Cmd+F and search for a word that appears only in a note. Check the highlight. Edit the term, then delete the note and confirm results update. Combine search, several filters and sorting in both directions. Remove individual chips and clear the query. Run the disposable performance fixture below and try typing a few searches, sorting and scrolling in the native Library with 1,000 additional records.
- [ ] **Phase 8 · Authors and connections.** Open an author with several books and verify the count and navigation. Edit the profile and verify it after quitting and reopening. Merge disposable duplicates with a shared book and check the surviving author lists it once. Try merging conflicting biographies or life dates and verify both authors remain. Enable Related Books and Read Next. Link a Finished book to a Want to read book with a label, verify the link on both Boards, and confirm Read Next changes after removing the link or changing reading status. Disable the features and verify both views are hidden.
- [ ] **Phase 9 · AI JSON import.** Verify import is hidden by default. Enable it in Settings, cancel once, and submit invalid JSON. Confirm the library is unchanged. Use the [research JSON contract](BOOK_RESEARCH_PROMPT.md) to paste a valid fenced sample with null fields. Edit the preview, check confidence flags and save only after confirming. Test Open existing, Cancel and Create anyway on duplicates. Check author and tag reuse, the starter note, selected quotes only, and that suggested related links require manual creation. Edit an unrelated field on an imported book and verify an author name containing a comma survives.
- [ ] **Phase 10 · Backup, restore, exports and statistics.** Give a test book a note and cover, then create a backup ZIP in Settings. Change the book and remove the cover. Select the ZIP with the native picker and cancel at confirmation. Verify the changes remain. Select it again, confirm, and verify the app relaunches, a safety ZIP exists and the original book, note, cover and thumbnail return. Open JSON in a text editor and CSV in a spreadsheet. Check book details, JSON associations and CSV author and tag names. Toggle Statistics on and off and check its date totals against test books with known finish dates. Compare the Settings storage figures before and after VACUUM and unused-cover cleanup, checking the cleanup count and that referenced covers still display.
- [ ] **Phase 11 · Theme, keyboard and states.** Switch macOS Appearance between Light and Dark while Bookorner is open. Check the sidebar, cards, dialogs, text fields, selects and focus indicators. Tab through the controls and navigate Book Board tabs with arrow keys. Use Cmd+N from Library, Authors or Statistics. Check that pressing it inside an editor leaves the draft open. Use Cmd+F to focus and select the Library query. Use Cmd+S while focused in each book, author, note and review editor, including a failed form validation and an import with confirmation unchecked. Verify saves follow the usual validation and confirmation steps. Check the blank library, a no-result search and the clear action. If a read fails, check that the error is announced and the retry can recover.

### Phase 7 performance fixture

Run this once in Terminal, signed in as `bookornerqa`, after launching and fully quitting Bookorner. It adds synthetic books to the test account’s existing library.

```sh
if [ "$(id -un)" = bookornerqa ]; then
  /usr/bin/sqlite3 -bail "$HOME/Library/Application Support/com.bookorner.app/bookorner.db" <<'SQL'
PRAGMA foreign_keys = ON;
BEGIN;
WITH RECURSIVE fixture(n) AS (
  VALUES(1)
  UNION ALL
  SELECT n + 1 FROM fixture WHERE n < 1000
)
INSERT INTO books (title, summary)
SELECT printf('[Release QA] Search fixture %04d', n), 'Disposable search performance record'
FROM fixture
WHERE NOT EXISTS (SELECT 1 FROM books WHERE title LIKE '[Release QA] Search fixture %');
COMMIT;
SQL
else
  printf '%s\n' 'Sign in to the disposable bookornerqa account first.'
fi
```

## Real-world use

- [ ] In your regular account, open the installed app from Applications, confirm your existing library appears, and verify a normal saved change survives Cmd+Q and reopening.
- [ ] Use Bookorner with real books for one week. Record reproducible issues. Keep backup restoration and destructive checks in the disposable account.
