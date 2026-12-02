CREATE TABLE reading_positions (
  book_id INTEGER PRIMARY KEY REFERENCES books(id) ON DELETE CASCADE,
  current_page INTEGER CHECK (current_page > 0),
  last_opened_at TEXT
);

CREATE TABLE reading_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  started_at TEXT NOT NULL,
  ended_at TEXT NOT NULL,
  focus_seconds INTEGER NOT NULL CHECK (focus_seconds >= 0),
  start_page INTEGER CHECK (start_page > 0),
  end_page INTEGER CHECK (end_page > 0)
);

CREATE TABLE reading_session_days (
  session_id TEXT NOT NULL REFERENCES reading_sessions(id) ON DELETE CASCADE,
  activity_date TEXT NOT NULL,
  focus_seconds INTEGER NOT NULL CHECK (focus_seconds > 0),
  PRIMARY KEY (session_id, activity_date)
);

CREATE TABLE reading_timer (
  slot INTEGER PRIMARY KEY CHECK (slot = 1),
  book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  draft TEXT NOT NULL
);

CREATE INDEX idx_reading_sessions_book ON reading_sessions(book_id);
CREATE INDEX idx_reading_session_days_date ON reading_session_days(activity_date);
