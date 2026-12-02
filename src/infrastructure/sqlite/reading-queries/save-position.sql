INSERT INTO reading_positions (book_id, current_page)
VALUES (?, ?)
ON CONFLICT(book_id) DO UPDATE SET current_page = excluded.current_page
