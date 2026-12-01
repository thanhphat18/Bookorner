INSERT INTO book_authors (book_id, author_id)
SELECT ?2, authors.id
FROM json_each(?1, '$.authorNames') AS names
JOIN authors ON authors.name = names.value;
