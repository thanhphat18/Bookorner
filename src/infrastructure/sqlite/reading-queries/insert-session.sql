INSERT INTO reading_sessions (id, book_id, started_at, ended_at, focus_seconds, start_page, end_page)
VALUES (?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO NOTHING
