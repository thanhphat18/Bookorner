import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { ReadingActivity } from "../../application/ports/ReadingRepository";
import type { ReadingService } from "../../application/services/ReadingService";
import { localDate } from "../../lib/localDate";
import { activityBand, calendarDay, formatFocusDuration, readingCalendar } from "../../lib/readingCalendar";

const colors = [
  "bg-slate-200 dark:bg-slate-700",
  "bg-indigo-200 dark:bg-indigo-950",
  "bg-indigo-400 dark:bg-indigo-700",
  "bg-indigo-600 dark:bg-indigo-500",
  "bg-indigo-900 dark:bg-indigo-300",
];
const legend = ["0 min", "Under 15 min", "15–29 min", "30–59 min", "60+ min"];
const monthName = new Intl.DateTimeFormat(undefined, { month: "short" });
const longDate = new Intl.DateTimeFormat(undefined, { dateStyle: "full" });

function pages({ startPage, endPage }: ReadingActivity): string {
  if (startPage !== null && endPage !== null) {
    return startPage === endPage ? `Page ${startPage}` : `Pages ${startPage}–${endPage}`;
  }
  if (startPage !== null) return `Started on page ${startPage}`;
  return endPage !== null ? `Ended on page ${endPage}` : "";
}

export function ReadingActivityCalendar({ reading, revision }: { readonly reading: ReadingService; readonly revision: number }) {
  const [calendar] = useState(() => readingCalendar(new Date()));
  const [focusedDate, setFocusedDate] = useState(calendar.to);
  const [selected, setSelected] = useState(calendar.to);
  const [totals, setTotals] = useState<ReadonlyMap<string, number> | null>(null);
  const [totalsError, setTotalsError] = useState(false);
  const [details, setDetails] = useState<readonly ReadingActivity[] | null>(null);
  const [detailsError, setDetailsError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const scroll = useRef<HTMLDivElement>(null);
  const { from, to, weeks } = calendar;

  useEffect(() => {
    let active = true;
    reading.dailyTotals(from, to).then(
      (days) => { if (active) setTotals(new Map(days.map(({ date, focusSeconds }) => [date, focusSeconds]))); },
      () => { if (active) setTotalsError(true); },
    );
    return () => { active = false; };
  }, [from, to, reading, attempt, revision]);

  useEffect(() => {
    if (totals && scroll.current) scroll.current.scrollLeft = scroll.current.scrollWidth;
  }, [totals]);

  useEffect(() => {
    let active = true;
    reading.activity(selected).then(
      (sessions) => { if (active) setDetails(sessions); },
      () => { if (active) setDetailsError(true); },
    );
    return () => { active = false; };
  }, [reading, selected, attempt, revision]);

  function select(date: string) {
    if (date === selected) return;
    setDetails(null);
    setDetailsError(false);
    setSelected(date);
  }

  function move(event: KeyboardEvent<HTMLButtonElement>, key: string) {
    const offset = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[event.key];
    if (offset === undefined && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const day = calendarDay(key);
    day.setDate(day.getDate() + (offset ?? 0));
    const next = event.key === "Home" ? from : event.key === "End" ? to : localDate(day);
    if (next >= from && next <= to) scroll.current?.querySelector<HTMLButtonElement>(`[data-day="${next}"]`)?.focus();
  }

  const groups = new Map<number, ReadingActivity[]>();
  for (const session of details ?? []) {
    const group = groups.get(session.bookId) ?? [];
    group.push(session);
    groups.set(session.bookId, group);
  }

  return (
    <section aria-labelledby="reading-activity-heading" className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <h4 id="reading-activity-heading" className="font-semibold">Reading activity</h4>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Saved focus time over the last 12 months.</p>
      {totalsError && <div className="mt-3 text-sm">
        <p role="alert">Could not load reading activity.</p>
        <button type="button" className="state-action" onClick={() => {
          setTotalsError(false); setDetailsError(false); setAttempt(attempt + 1);
        }}>Retry activity</button>
      </div>}
      {!totals && !totalsError && <p role="status" className="mt-3 text-sm">Loading activity…</p>}
      {totals && <>
        <div ref={scroll} role="group" aria-label="Daily reading activity calendar" className="mt-3 overflow-x-auto px-1 pb-2">
          <div className="flex w-max gap-[3px] py-1">
            <div aria-hidden="true" className="sticky left-0 z-10 grid grid-rows-[1.25rem_repeat(7,0.75rem)] gap-[3px] bg-white pr-1 text-[10px] text-slate-600 dark:bg-slate-900 dark:text-slate-300">
              <span className="row-start-2">Mon</span><span className="row-start-4">Wed</span><span className="row-start-6">Fri</span>
            </div>
            {weeks.map((week, index) => {
              const month = index === 0 ? week.find(Boolean) : week.find((date) => date?.endsWith("-01") && date.slice(0, 7) !== from.slice(0, 7));
              return <div key={index} className="w-3 shrink-0">
                <div aria-hidden="true" className="h-5 whitespace-nowrap text-[10px] text-slate-600 dark:text-slate-300">
                  {month && monthName.format(calendarDay(month))}
                </div>
                <div className="mt-[3px] grid gap-[3px]">
                  {week.map((day, row) => {
                    if (!day) return <span key={row} className="size-3" />;
                    const seconds = totals.get(day) ?? 0;
                    const label = `${longDate.format(calendarDay(day))}, ${formatFocusDuration(seconds)} of focus`;
                    return <button key={day} type="button" data-day={day} aria-label={label} title={label}
                      tabIndex={focusedDate === day ? 0 : -1} aria-pressed={selected === day} aria-controls="reading-day-details"
                      onFocus={() => setFocusedDate(day)} onKeyDown={(event) => move(event, day)} onClick={() => select(day)}
                      className={`size-3 rounded-xs aria-pressed:ring-1 aria-pressed:ring-slate-800 dark:aria-pressed:ring-slate-100 ${colors[activityBand(seconds)]}`} />;
                  })}
                </div>
              </div>;
            })}
          </div>
        </div>
        <ul aria-label="Focus time legend" className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
          {legend.map((label, index) => <li key={label} className="flex items-center gap-1">
            <span aria-hidden="true" className={`size-3 rounded-xs ${colors[index]}`} />{label}
          </li>)}
        </ul>
        <section id="reading-day-details" aria-labelledby="reading-day-heading" className="mt-4 border-t border-slate-200 pt-3 text-sm dark:border-slate-800">
          <h5 id="reading-day-heading" className="font-semibold">{longDate.format(calendarDay(selected))}</h5>
          <p className="mt-1" aria-live="polite">{formatFocusDuration(totals.get(selected) ?? 0)} of focus</p>
          {detailsError && <>
            <p role="alert">Could not load sessions for this day.</p>
            <button type="button" className="state-action" onClick={() => { setDetailsError(false); setAttempt(attempt + 1); }}>Retry sessions</button>
          </>}
          {details === null && !detailsError && <p role="status">Loading sessions…</p>}
          {details?.length === 0 && <p className="mt-1 text-slate-600 dark:text-slate-300">No saved focus sessions.</p>}
          {groups.size > 0 && <ul className="mt-2 space-y-2">
            {[...groups].map(([bookId, sessions]) => (
              <li key={bookId}>
                <h6 className="wrap-break-word font-medium">{sessions[0].title}</h6>
                <ul className="list-disc space-y-1 pl-5">
                  {sessions.map((session) => <li key={session.sessionId}>
                    {formatFocusDuration(session.focusSeconds)}{pages(session) && ` · ${pages(session)}`}
                  </li>)}
                </ul>
              </li>
            ))}
          </ul>}
        </section>
      </>}
    </section>
  );
}
