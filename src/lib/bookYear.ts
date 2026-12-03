export function readBookYear(input: string): number | null {
  const text = input.trim();
  if (text === "") return null;
  return /^-?\d+$/.test(text) ? Number(text) : NaN;
}

export function formatBookYear(year: number | null): string {
  if (year === null) return "Unknown";
  return year < 0 ? `${Math.abs(year)} BCE` : String(year);
}
