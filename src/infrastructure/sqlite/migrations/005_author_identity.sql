-- Copy both sides of the foreign key before retiring either table. The new
-- author sequence keeps deleted IDs from being reassigned to a new identity.
CREATE TABLE authors_next (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  bio TEXT, born_year INTEGER, died_year INTEGER, nationality TEXT
);
INSERT INTO authors_next (id, name, bio, born_year, died_year, nationality)
SELECT id, name, bio, born_year, died_year, nationality FROM authors;

CREATE TABLE book_authors_next (
  book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  author_id INTEGER NOT NULL REFERENCES authors_next(id) ON DELETE CASCADE,
  PRIMARY KEY (book_id, author_id)
);
INSERT INTO book_authors_next SELECT book_id, author_id FROM book_authors;

-- Suspend triggers that depend on the view during the table swap.
DROP TRIGGER book_search_books_insert;
DROP TRIGGER book_search_books_update;
DROP TRIGGER book_search_book_authors_insert;
DROP TRIGGER book_search_book_authors_update;
DROP TRIGGER book_search_book_authors_delete;
DROP TRIGGER book_search_notes_insert;
DROP TRIGGER book_search_notes_update;
DROP TRIGGER book_search_notes_delete;
DROP TRIGGER book_search_authors_update;
DROP VIEW book_search_documents;
DROP TABLE book_authors;
DROP TABLE authors;
ALTER TABLE authors_next RENAME TO authors;
ALTER TABLE book_authors_next RENAME TO book_authors;
CREATE INDEX idx_authors_name ON authors(name COLLATE NOCASE);
CREATE INDEX idx_book_authors_author ON book_authors(author_id);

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
