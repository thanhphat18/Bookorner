# Bookorner release acceptance

Run the checklist in order against a disposable library.

## Release commands

From the production repository root, run `npm test`, `npm run build`, and `npm run tauri build -- --bundles app -- --locked --offline`.
From `src-tauri`, run `cargo test --locked --offline` and `cargo fmt --check`.

For a local ad hoc build, sign and verify the bundle from the repository root.

```sh
codesign --force --sign - src-tauri/target/release/bundle/macos/Bookorner.app
codesign --verify --deep --strict src-tauri/target/release/bundle/macos/Bookorner.app
```

## Install

1. Quit the running copy of Bookorner. In Finder, drag `Bookorner.app` into Applications. If Finder asks to replace a previous copy, confirm that it is the Bookorner app bundle.
2. For the checks below, create or use a separate macOS user with the short name `bookornerqa`. Sign in to that account and open Bookorner from Applications without Terminal. Its empty library confirms the test account has separate data.
3. Use only test books, images and exports in that account. Keep the real library closed during restore and other destructive checks. Bookorner uses `~/Library/Application Support/com.bookorner.app/` in the signed-in account. Leave the real account’s data folder in place.

## Disposable native checks

- [ ] **Phase 4 · Library and Book Board.** Add ten labelled test books. Try submitting without a title and confirm the form keeps your other entries. Reuse an author, compare grid and list, open Book Board, and edit a title and its Overview. Cancel a deletion, then confirm deletion of one test book. Check that the selected book is gone and another book with the same author is intact. Fully quit with Cmd+Q and reopen from Applications. Confirm the edited title and remaining books are still present.
- [ ] **Phase 5 · Notes, reviews and tags.** Create and preview a long Markdown note with headings, a list and a link. Save a quote with a page number using Cmd+Enter and check the page and kind filter. Edit a note, then test cancel and confirm for note deletion. Enter a review, rating and key takeaway, then check preview, undo, redo and the autosave status. Reuse a genre and an idea tag on two books. Quit and reopen to verify the saved notes and review.
- [ ] **Phase 6 · Covers.** Open and cancel the native picker, then choose a test image and save. Check the thumbnail in grid and list, and the full image on Book Board. Replace and remove a cover and confirm the placeholder appears after removal. Attach several different covers and scroll the grid. Check that removing a shared cover from one test book leaves it visible on the other.
- [ ] **Phase 7 · Search, filters and performance.** Use Cmd+F and search for a word that appears only in a note. Check the highlight. Edit the term, then delete the note and confirm results update. Combine search, several filters and sorting in both directions. Remove individual chips and clear the query. Run the disposable performance fixture below and try typing a few searches, sorting and scrolling in the native Library with 1,000 additional records.
- [ ] **Phase 8 · Authors.** Open an author with several books and verify the count and navigation. Edit the profile and verify it after quitting and reopening. Merge disposable duplicates with a shared book and check the surviving author lists it once. Try merging conflicting biographies or life dates and verify both authors remain.
- [ ] **Phase 9 · AI JSON import.** Verify import is hidden by default. Enable it in Settings, cancel once, and submit invalid JSON. Confirm the library is unchanged. Use the [research JSON contract](BOOK_RESEARCH_PROMPT.md) to paste a valid fenced sample with null fields. Edit the preview, check confidence flags and save only after confirming. Test Open existing, Cancel and Create anyway on duplicates. Check author and tag reuse, the starter note, selected quotes only, and confirm that older JSON containing related-book metadata still imports. Edit an unrelated field on an imported book and verify an author name containing a comma survives.
- [ ] **Phase 10 · Backup, restore, exports and statistics.** Give a test book a note and cover, then create a backup ZIP in Settings. Change the book and remove the cover. Select the ZIP with the native picker and cancel at confirmation. Verify the changes remain. Select it again, confirm, and verify the app relaunches, a safety ZIP exists and the original book, note, cover and thumbnail return. Open JSON in a text editor and CSV in a spreadsheet. Check book details, JSON associations and CSV author and tag names. Toggle Statistics on and off and check its date totals against test books with known finish dates. Compare the Settings storage figures before and after VACUUM and unused-cover cleanup, checking the cleanup count and that referenced covers still display.
- [ ] **Phase 11 · Theme, keyboard and states.** Switch macOS Appearance between Light and Dark while Bookorner is open. Check the sidebar, cards, dialogs, text fields, selects and focus indicators. Tab through the controls and navigate Book Board tabs with arrow keys. Use Cmd+N from Library, Authors or Statistics. Check that pressing it inside an editor leaves the draft open. Use Cmd+F to focus and select the Library query. Use Cmd+S while focused in each book, author, note and review editor, including a failed form validation and an import with confirmation unchecked. Verify saves follow the usual validation and confirmation steps. Check the blank library, a no-result search and the clear action. If a read fails, check that the error is announced and the retry can recover.

### Reading Mode release

- [ ] Test fresh startup and upgrade a disposable version-002 database. Confirm the pre-migration backup, books and notes, and a repeat launch without an additional migration backup. Restore a current ZIP with reading positions and sessions. Restore a version-002 ZIP and verify its upgrade after restart.
- [ ] Open Reading Mode from the Book Board and from Reading Progress. Save page 84 of 300 and verify 28% after quitting and reopening. Check unset positions, unknown totals, and a prompt to correct a saved position above a reduced total. Save a note, highlight and quote. Turn off each shortcut and confirm that existing captures still appear.
- [ ] Pause, resume, take a break, end early, and restart the app after an active block expires. Return to the active timer from a second book. Force a failed session save on a disposable library and retry once. Check that discarded sessions and standalone page and capture edits leave activity totals unchanged.
- [ ] Save 10 and 15 minutes on the same day for two books, then select that day and check both sessions. Verify the 15, 30 and 60 minute color boundaries and activity split across local midnight. Use Tab to reach the calendar, arrow keys to move between days, and Enter or Space to show details. Repeat at normal and narrow widths.
- [ ] Mark a book Finished and verify that its activity survives. Cancel and then confirm deletion from its Book Board. Check its reading history is removed and the other book’s history remains. Verify that grid and list cards offer no delete action.

#### Reading Mode verification on December 3, 2026

- The checkout matched the reviewed baseline at `21fcca9`. The baseline build and 76 tests passed. The release build, 82 Vitest tests, 15 locked Rust tests, Rust formatting and Git whitespace checks passed. The opt-in benchmark remained skipped. The Apple Silicon bundle passed strict verification after ad hoc signing.
- Fresh startup and a disposable version-002 copy passed. The guarded migration created one pre-003 backup for the upgrade. Native tests covered current and older ZIP restores, plus a failed save and a duplicate session submission after a newer page had been saved.
- The macOS QA build used a temporary data directory and its own bundle identifier. Reading Mode, both entry points, session recovery and retry, the calendar, legacy import and deletion passed. The temporary clock verified a five-minute allocation on each side of local midnight. Normal and narrow window widths were checked. At normal width, Tab, arrow and Return keys selected a calendar day and opened Reading Mode. A current ZIP was restored through the native picker and the relaunched library recovered both books’ activity.
- The signed `v0.1.0` bundle was installed on Apple Silicon. The installed app opened the existing library, preserved books, notes and covers, and recorded migration 003 once. Reading Progress, Reading Mode, capture controls and Book Board deletion passed the installed-app checks. Regular-use persistence and the one-week check remain open.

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

- [x] Open the installed app from Applications and confirm the existing library appears.
- [ ] Verify a normal saved change survives Cmd+Q and reopening during regular use.
- [ ] Use Bookorner with real books for one week. Record reproducible issues. Keep backup restoration and destructive checks in the disposable account.
