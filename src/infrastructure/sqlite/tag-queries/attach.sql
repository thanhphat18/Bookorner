INSERT INTO book_tags (book_id, tag_id) VALUES (?, ?)
ON CONFLICT (book_id, tag_id) DO NOTHING
