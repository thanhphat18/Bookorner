INSERT INTO authors (name, bio, nationality, born_year, died_year)
VALUES (?, ?, ?, ?, ?)
RETURNING id
