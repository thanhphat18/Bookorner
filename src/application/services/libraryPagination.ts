const pageSize = 9;

export function libraryPageWindow(bookCount: number, requestedPage: number) {
  const pageCount = Math.ceil(bookCount / pageSize);
  const page = Math.max(1, Math.min(requestedPage, pageCount));
  const start = (page - 1) * pageSize;
  const end = Math.min(start + pageSize, bookCount);
  return { page, pageCount, start, end };
}
