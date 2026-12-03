import { ValidationError } from "../errors/ValidationError";
import { PageNumber } from "../value-objects/PageNumber";

export function readPage(value: string, total: number | null): number {
  const page = PageNumber.of(/^\d+$/.test(value.trim()) ? Number(value) : NaN).value;
  if (total !== null && total > 0 && page > total) {
    throw new ValidationError(`Enter a page from 1 to ${total}.`);
  }
  return page;
}

export function readingProgress(page: number | null, total: number | null) {
  const knownTotal = total !== null && Number.isSafeInteger(total) && total > 0 ? total : null;
  const currentPage = page !== null && Number.isSafeInteger(page) && page > 0 ? page : null;
  const percent = currentPage !== null && knownTotal !== null
    ? Math.min(100, Math.floor(currentPage * 100 / knownTotal))
    : null;
  const exceedsTotal = currentPage !== null && knownTotal !== null && currentPage > knownTotal;
  return {
    currentPage,
    percent,
    total: knownTotal,
    exceedsTotal,
    needsCorrection: exceedsTotal || (page !== null && currentPage === null),
  };
}
