import { PrefixSums } from "../../domain/structures/PrefixSums";
import type { ReadingStatsRepository } from "../ports/ReadingStatsRepository";

interface Month {
  count: number;
  pages: number;
}

export interface ReadingYear {
  readonly year: number;
  readonly months: readonly Readonly<Month>[];
  readonly count: number;
  readonly pages: number;
}

function finishedMonth(date: string | null): { year: number; index: number } | undefined {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return;
  return { year: parsed.getUTCFullYear(), index: parsed.getUTCMonth() };
}

function tally(counts: Map<string, number>, names: readonly string[]) {
  for (const name of new Set(names)) {
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
}

function topFive(counts: Map<string, number>) {
  return [...counts]
    .sort(([a, aCount], [b, bCount]) => bCount - aCount || a.localeCompare(b))
    .slice(0, 5)
    .map(([name, count]) => ({ name, count }));
}

export class StatsService {
  constructor(private readonly repository: ReadingStatsRepository) {}

  async summarize() {
    const years = new Map<number, Month[]>();
    const authors = new Map<string, number>();
    const genres = new Map<string, number>();
    let totalFinished = 0;
    let totalPages = 0;
    let rated = 0;
    let ratingTotal = 0;

    // One pass groups years, authors, and genres. Sorting only ranks the distinct keys.
    for (const book of await this.repository.listBooks()) {
      if (book.rating !== null) {
        rated += 1;
        ratingTotal += book.rating;
      }
      if (!book.finished) continue;
      totalFinished += 1;
      const pages = Math.max(0, book.pages ?? 0);
      totalPages += pages;
      tally(authors, book.authors);
      tally(genres, book.genres);
      const month = finishedMonth(book.finishedOn);
      if (!month) continue;
      const months = years.get(month.year) ?? Array.from({ length: 12 }, () => ({ count: 0, pages: 0 }));
      years.set(month.year, months);
      months[month.index].count += 1;
      months[month.index].pages += pages;
    }

    return {
      totalFinished,
      totalPages,
      averageRating: rated ? ratingTotal / rated : null,
      topAuthors: topFive(authors),
      topGenres: topFive(genres),
      years: [...years].sort(([a], [b]) => b - a).map(([year, months]): ReadingYear => ({
        year,
        months,
        count: new PrefixSums(months.map((month) => month.count)).sum(0, months.length),
        pages: new PrefixSums(months.map((month) => month.pages)).sum(0, months.length),
      })),
    };
  }
}
