ALTER TABLE books ADD COLUMN composed_year INTEGER
  CHECK (composed_year IS NULL OR (
    typeof(composed_year) = 'integer' AND composed_year BETWEEN -9999 AND 9999 AND composed_year <> 0
  ));

-- An existing number does not establish that it describes the recorded edition.
ALTER TABLE books ADD COLUMN edition_year_confirmed INTEGER NOT NULL DEFAULT 0
  CHECK (edition_year_confirmed = 0 OR (edition_year_confirmed = 1
    AND typeof(published_year) = 'integer' AND published_year BETWEEN -9999 AND 9999 AND published_year <> 0));

-- Validate new edition values while allowing unchanged legacy values to survive an edit.
CREATE TRIGGER books_validate_published_year_insert BEFORE INSERT ON books
WHEN NEW.published_year IS NOT NULL AND (
  typeof(NEW.published_year) <> 'integer' OR NEW.published_year NOT BETWEEN -9999 AND 9999 OR NEW.published_year = 0
)
BEGIN
  SELECT RAISE(ABORT, 'Published year (edition) must be a whole year from -9999 to 9999, excluding zero.');
END;

CREATE TRIGGER books_validate_published_year_update BEFORE UPDATE OF published_year ON books
WHEN NEW.published_year IS NOT OLD.published_year AND NEW.published_year IS NOT NULL AND (
  typeof(NEW.published_year) <> 'integer' OR NEW.published_year NOT BETWEEN -9999 AND 9999 OR NEW.published_year = 0
)
BEGIN
  SELECT RAISE(ABORT, 'Published year (edition) must be a whole year from -9999 to 9999, excluding zero.');
END;
