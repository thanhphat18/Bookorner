DELETE FROM reading_timer WHERE slot = 1 AND book_id = ? AND json_extract(draft, '$.id') = ?
