INSERT INTO authors (name)
SELECT value FROM json_each(?1, '$.authorNames') WHERE true
ON CONFLICT (name) DO NOTHING;
