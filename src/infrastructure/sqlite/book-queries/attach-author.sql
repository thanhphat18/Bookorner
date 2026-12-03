INSERT INTO book_authors (book_id, author_id) VALUES (?, ?)
ON CONFLICT (book_id, author_id) DO NOTHING
