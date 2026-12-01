INSERT INTO book_authors (book_id, author_id)
SELECT book_id, ? FROM book_authors WHERE author_id = ?
ON CONFLICT (book_id, author_id) DO NOTHING
