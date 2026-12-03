import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { CoverService } from "../../src/application/services/CoverService";
import { ReadingService } from "../../src/application/services/ReadingService";
import { LibraryBookCard } from "../../src/ui/components/LibraryBookCard";
import { ReadingProgressShelf } from "../../src/ui/components/ReadingProgressShelf";

const covers = new CoverService({
  pick: vi.fn(),
  resolveSource: vi.fn(),
  cleanup: vi.fn(),
});

test("the disclosure hides the reading shelf and calendar independently of the Library card", () => {
  const reading = new ReadingService({
    listReading: vi.fn(),
    dailyTotals: vi.fn(),
    activity: vi.fn(),
    position: vi.fn(),
    open: vi.fn(),
    savePosition: vi.fn(),
    timer: vi.fn(),
    changeTimer: vi.fn(),
    saveSession: vi.fn(),
  });
  const book = {
    id: 1, title: "Fixture book", authorNames: [], status: "reading" as const,
    coverPath: null, rating: null, currentPage: 25, pageCount: 100,
  };

  for (const expanded of [true, false]) {
    const html = renderToStaticMarkup(<>
      <ReadingProgressShelf reading={reading} covers={covers} expanded={expanded}
        onToggle={vi.fn()} onRead={vi.fn()} onEdit={vi.fn()} onPick={vi.fn()} readingRevision={0} />
      <LibraryBookCard book={book} covers={covers} compact={false} onOpen={vi.fn()} onEdit={vi.fn()} />
    </>);

    expect(html).toContain(`aria-expanded="${expanded}" aria-controls="reading-progress-content"`);
    expect(html.includes('id="reading-activity-heading"')).toBe(expanded);
    expect(html.includes("Loading reading progress")).toBe(expanded);
    expect(html).toContain('aria-valuetext="25 / 100 pages, 25%"');
  }
});
