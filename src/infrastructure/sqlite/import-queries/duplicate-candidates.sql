SELECT books.id, books.title, books.isbn, authors.id, authors.name
FROM books
LEFT JOIN book_authors ON book_authors.book_id = books.id
LEFT JOIN authors ON authors.id = book_authors.author_id
ORDER BY books.id, authors.name COLLATE NOCASE, authors.id
