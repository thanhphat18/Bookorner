CREATE VIRTUAL TABLE book_search USING fts5(
  title, authors, summary, context, review, notes,
  tokenize = 'unicode61 remove_diacritics 2',
  prefix = '2 3'
);

CREATE INDEX idx_book_authors_author ON book_authors(author_id);

-- Keep one FTS row per book. Use newline separators so snippets retain note boundaries.
CREATE VIEW book_search_documents AS
SELECT books.id, books.title,
       (SELECT group_concat(name, char(10)) FROM (
          SELECT authors.name
          FROM book_authors JOIN authors ON authors.id = book_authors.author_id
          WHERE book_authors.book_id = books.id
          ORDER BY authors.name COLLATE NOCASE, authors.id
       )) AS authors,
       books.summary, books.context, books.review,
       (SELECT group_concat(content, char(10)) FROM (
          SELECT notes.content FROM notes
          WHERE notes.book_id = books.id ORDER BY notes.id
       )) AS notes
FROM books;

INSERT INTO book_search(rowid, title, authors, summary, context, review, notes)
SELECT * FROM book_search_documents;

-- Rebuild only affected documents inside the same transaction as the write.
-- Child cascades on a deleted book cannot reinsert it because the view reads books.
CREATE TRIGGER book_search_books_insert AFTER INSERT ON books
BEGIN
  INSERT INTO book_search(rowid, title, authors, summary, context, review, notes)
  SELECT * FROM book_search_documents WHERE id = NEW.id;
END;

CREATE TRIGGER book_search_books_update AFTER UPDATE OF id, title, summary, context, review ON books
BEGIN
  DELETE FROM book_search WHERE rowid = OLD.id;
  INSERT INTO book_search(rowid, title, authors, summary, context, review, notes)
  SELECT * FROM book_search_documents WHERE id = NEW.id;
END;

CREATE TRIGGER book_search_books_delete AFTER DELETE ON books
BEGIN
  DELETE FROM book_search WHERE rowid = OLD.id;
END;

CREATE TRIGGER book_search_book_authors_insert AFTER INSERT ON book_authors
BEGIN
  DELETE FROM book_search WHERE rowid = NEW.book_id;
  INSERT INTO book_search(rowid, title, authors, summary, context, review, notes)
  SELECT * FROM book_search_documents WHERE id = NEW.book_id;
END;

CREATE TRIGGER book_search_book_authors_update AFTER UPDATE OF book_id, author_id ON book_authors
BEGIN
  DELETE FROM book_search WHERE rowid IN (OLD.book_id, NEW.book_id);
  INSERT INTO book_search(rowid, title, authors, summary, context, review, notes)
  SELECT * FROM book_search_documents WHERE id IN (OLD.book_id, NEW.book_id);
END;

CREATE TRIGGER book_search_book_authors_delete AFTER DELETE ON book_authors
BEGIN
  DELETE FROM book_search WHERE rowid = OLD.book_id;
  INSERT INTO book_search(rowid, title, authors, summary, context, review, notes)
  SELECT * FROM book_search_documents WHERE id = OLD.book_id;
END;

CREATE TRIGGER book_search_notes_insert AFTER INSERT ON notes
BEGIN
  DELETE FROM book_search WHERE rowid = NEW.book_id;
  INSERT INTO book_search(rowid, title, authors, summary, context, review, notes)
  SELECT * FROM book_search_documents WHERE id = NEW.book_id;
END;

CREATE TRIGGER book_search_notes_update AFTER UPDATE OF book_id, content ON notes
BEGIN
  DELETE FROM book_search WHERE rowid IN (OLD.book_id, NEW.book_id);
  INSERT INTO book_search(rowid, title, authors, summary, context, review, notes)
  SELECT * FROM book_search_documents WHERE id IN (OLD.book_id, NEW.book_id);
END;

CREATE TRIGGER book_search_notes_delete AFTER DELETE ON notes
BEGIN
  DELETE FROM book_search WHERE rowid = OLD.book_id;
  INSERT INTO book_search(rowid, title, authors, summary, context, review, notes)
  SELECT * FROM book_search_documents WHERE id = OLD.book_id;
END;

CREATE TRIGGER book_search_authors_update AFTER UPDATE OF name, id ON authors
BEGIN
  DELETE FROM book_search WHERE rowid IN (SELECT book_id FROM book_authors WHERE author_id IN (OLD.id, NEW.id));
  INSERT INTO book_search(rowid, title, authors, summary, context, review, notes)
  SELECT * FROM book_search_documents WHERE id IN (SELECT book_id FROM book_authors WHERE author_id IN (OLD.id, NEW.id));
END;
