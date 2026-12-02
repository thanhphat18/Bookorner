import { useEffect, useState } from "react";
import type { StatsService } from "../../application/services/StatsService";

type Summary = Awaited<ReturnType<StatsService["summarize"]>>;

const monthName = new Intl.DateTimeFormat(undefined, { month: "long", timeZone: "UTC" });

export function StatsPage({ service }: { readonly service: StatsService }) {
  const [summary, setSummary] = useState<Summary>();
  const [selectedYear, setSelectedYear] = useState<number>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    void service.summarize().then(
      (result) => { if (active) setSummary(result); },
      () => { if (active) setFailed(true); },
    );
    return () => { active = false; };
  }, [service]);

  const year = summary?.years.find(({ year }) => year === selectedYear) ?? summary?.years[0];

  return (
    <section aria-labelledby="stats-heading">
      <h2 id="stats-heading" className="text-3xl font-semibold tracking-tight">Reading statistics</h2>
      {failed && <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">Could not load reading statistics.</p>}
      {!summary && !failed && <p role="status" className="mt-3 text-sm">Loading reading statistics…</p>}
      {summary && (
        <>
          <dl className="mt-5 grid gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-900">
            <div><dt className="text-sm">Books finished</dt><dd className="text-xl font-semibold">{summary.totalFinished.toLocaleString()}</dd></div>
            <div><dt className="text-sm">Pages in finished books</dt><dd className="text-xl font-semibold">{summary.totalPages.toLocaleString()}</dd></div>
            <div><dt className="text-sm">Average rating</dt><dd className="text-xl font-semibold">{summary.averageRating === null ? "No ratings" : `${summary.averageRating.toFixed(1)} / 5`}</dd></div>
          </dl>
          <section className="mt-5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-semibold">Finishes by year and month</h3>
            {year ? (
              <>
                <label className="mt-3 flex items-center gap-2 text-sm">
                  Year
                  <select value={year.year} onChange={(event) => setSelectedYear(Number(event.target.value))}
                    className="rounded border border-slate-300 bg-transparent p-1 dark:border-slate-700">
                    {summary.years.map(({ year }) => <option key={year} value={year}>{year}</option>)}
                  </select>
                </label>
                <table className="mt-3 w-full text-left text-sm">
                  <thead><tr><th scope="col">Month</th><th scope="col">Books</th><th scope="col">Pages</th></tr></thead>
                  <tbody>
                    {year.months.map((month, index) => (
                      <tr key={index} className="border-t border-slate-100 dark:border-slate-800">
                        <th scope="row" className="py-1 font-normal">{monthName.format(new Date(Date.UTC(2000, index, 1)))}</th>
                        <td>{month.count.toLocaleString()}</td><td>{month.pages.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="border-t border-slate-200 font-semibold dark:border-slate-700">
                    <tr><th scope="row" className="pt-1">{year.year} total</th><td>{year.count.toLocaleString()}</td><td>{year.pages.toLocaleString()}</td></tr>
                  </tfoot>
                </table>
              </>
            ) : <p className="mt-2 text-sm">Add finish dates to see monthly and yearly totals.</p>}
          </section>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <RankedList title="Top genres in finished books" items={summary.topGenres} />
            <RankedList title="Top authors in finished books" items={summary.topAuthors} />
          </div>
        </>
      )}
    </section>
  );
}

function RankedList({ title, items }: { title: string; items: Summary["topAuthors"] }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <h3 className="font-semibold">{title}</h3>
      {items.length > 0 ? (
        <ol className="mt-2 space-y-1 text-sm">
          {items.map(({ name, count }) => (
            <li key={name} className="flex justify-between gap-2">
              <span>{name}</span><span>{count.toLocaleString()}</span>
            </li>
          ))}
        </ol>
      ) : <p className="mt-2 text-sm">No entries yet.</p>}
    </section>
  );
}
