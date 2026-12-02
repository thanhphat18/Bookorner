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
  const knownTotal = total !== null && total > 0 ? total : null;
  const percent = page !== null && knownTotal !== null
    ? Math.min(100, Math.floor(page / knownTotal * 100))
    : null;
  return { percent, total: knownTotal, needsCorrection: page !== null && knownTotal !== null && page > knownTotal };
}
