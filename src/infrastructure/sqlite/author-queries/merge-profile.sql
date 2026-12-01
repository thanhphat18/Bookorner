UPDATE authors
SET bio = CASE WHEN NULLIF(TRIM(bio), '') IS NULL THEN ?2 ELSE bio END,
    nationality = CASE WHEN NULLIF(TRIM(nationality), '') IS NULL THEN ?3 ELSE nationality END,
    born_year = COALESCE(born_year, ?4),
    died_year = COALESCE(died_year, ?5)
WHERE id = ?1
  AND (NULLIF(TRIM(bio), '') IS NULL OR ?2 IS NULL OR bio = ?2)
  AND (NULLIF(TRIM(nationality), '') IS NULL OR ?3 IS NULL OR nationality = ?3)
  AND (born_year IS NULL OR ?4 IS NULL OR born_year = ?4)
  AND (died_year IS NULL OR ?5 IS NULL OR died_year = ?5)
  AND COALESCE(COALESCE(born_year, ?4) <= COALESCE(died_year, ?5), TRUE)
