SELECT authors.id, authors.name, authors.bio, authors.born_year, authors.died_year, authors.nationality,
       (SELECT json_group_array(json_object('id', id, 'title', title, 'authorCount', author_count)) FROM (
          SELECT books.id, books.title,
                 (SELECT count(*) FROM book_authors AS links WHERE links.book_id = books.id) AS author_count
          FROM book_authors JOIN books ON books.id = book_authors.book_id
          WHERE book_authors.author_id = authors.id
          ORDER BY books.title COLLATE NOCASE, books.id
       )) AS books_json
FROM authors WHERE authors.id = ?1;
