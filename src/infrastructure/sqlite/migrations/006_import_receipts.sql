-- The receipt commits with the books so the same request can be reconciled
-- safely even if the frontend loses the reply after SQLite commits.
CREATE TABLE import_receipts (
  id TEXT PRIMARY KEY NOT NULL,
  request_hash TEXT NOT NULL,
  created INTEGER NOT NULL CHECK (created BETWEEN 1 AND 50),
  skipped INTEGER NOT NULL CHECK (skipped >= 0 AND created + skipped <= 50)
);
