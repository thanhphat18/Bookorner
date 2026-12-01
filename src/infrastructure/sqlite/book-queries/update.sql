UPDATE books SET
    title = json_extract(?1, '$.title'),
    subtitle = json_extract(?1, '$.subtitle'),
    isbn = json_extract(?1, '$.isbn'),
    language = json_extract(?1, '$.language'),
    publisher = json_extract(?1, '$.publisher'),
    published_year = json_extract(?1, '$.publishedYear'),
    page_count = json_extract(?1, '$.pageCount'),
    series_name = json_extract(?1, '$.seriesName'),
    series_number = json_extract(?1, '$.seriesNumber'),
    status = json_extract(?1, '$.status'),
    rating = json_extract(?1, '$.rating'),
    started_on = json_extract(?1, '$.startedOn'),
    finished_on = json_extract(?1, '$.finishedOn'),
    format = json_extract(?1, '$.format'),
    source_type = json_extract(?1, '$.sourceType'),
    source_detail = json_extract(?1, '$.sourceDetail'),
    location = json_extract(?1, '$.location'),
    summary = json_extract(?1, '$.summary'),
    context = json_extract(?1, '$.context'),
    key_takeaway = json_extract(?1, '$.keyTakeaway'),
    updated_at = datetime('now')
WHERE id = ?2
RETURNING id, created_at, updated_at, cover_path;
