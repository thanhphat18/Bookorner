CREATE TABLE books (
  id            INTEGER PRIMARY KEY,
  title         TEXT NOT NULL,
  subtitle      TEXT,
  isbn          TEXT,
  language      TEXT,
  publisher     TEXT,
  published_year INTEGER,
  page_count    INTEGER,
  series_name   TEXT,
  series_number REAL,
  status        TEXT NOT NULL DEFAULT 'want_to_read'
                CHECK (status IN ('want_to_read','reading','finished','abandoned')),
  rating        INTEGER CHECK (rating BETWEEN 1 AND 5),
  started_on    TEXT,           -- ISO date, e.g. 2026-12-01
  finished_on   TEXT,
  format        TEXT,           -- paper, ebook, audio
  source_type   TEXT,           -- bought, borrowed, library, gift, pdf
  source_detail TEXT,           -- shop, person, URL, file path
  location      TEXT,           -- shelf, drive folder, etc.
  summary       TEXT,
  context       TEXT,
  key_takeaway  TEXT,
  review        TEXT,           -- Markdown
  cover_path    TEXT,           -- relative path inside covers/
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE authors (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  bio TEXT, born_year INTEGER, died_year INTEGER, nationality TEXT
);

CREATE TABLE book_authors (
  book_id   INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  author_id INTEGER NOT NULL REFERENCES authors(id) ON DELETE CASCADE,
  PRIMARY KEY (book_id, author_id)
);

CREATE TABLE tags (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'tag' CHECK (kind IN ('genre','tag')),
  UNIQUE (name, kind)
);

CREATE TABLE book_tags (
  book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  tag_id  INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (book_id, tag_id)
);

CREATE TABLE notes (
  id INTEGER PRIMARY KEY,
  book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'note'
       CHECK (kind IN ('note','quote','highlight','idea')),
  content TEXT NOT NULL,        -- Markdown
  page INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE book_links (      -- version 1.1
  book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  related_book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  relation TEXT,
  PRIMARY KEY (book_id, related_book_id)
);

CREATE INDEX idx_books_status ON books(status);
CREATE INDEX idx_notes_book ON notes(book_id);
