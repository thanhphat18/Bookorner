export interface FocusSegment {
  readonly start: number;
  readonly end: number;
  readonly timeZone: string;
}

type Block = "focus" | "break";
type Phase =
  | { readonly kind: "running"; readonly block: Block; readonly start: number; readonly deadline: number; readonly timeZone: string }
  | { readonly kind: "paused"; readonly block: Block; readonly remaining: number }
  | { readonly kind: "complete"; readonly block: Block; readonly at: number }
  | { readonly kind: "review"; readonly at: number; readonly endingPage: string };

export interface ReadingTimer {
  readonly id: string;
  readonly bookId: number;
  readonly startedAt: number;
  readonly startPage: number | null;
  readonly segments: readonly FocusSegment[];
  readonly phase: Phase;
}

export interface ReadingDay {
  readonly date: string;
  readonly focusSeconds: number;
}

function running(block: Block, now: number, duration: number, timeZone: string): Phase {
  return { kind: "running", block, start: now, deadline: now + duration, timeZone };
}

export function startTimer(id: string, bookId: number, page: number | null, now: number, duration: number, timeZone: string): ReadingTimer {
  return { id, bookId, startedAt: now, startPage: page, segments: [], phase: running("focus", now, duration, timeZone) };
}

function stopBlock(timer: ReadingTimer, now: number): ReadingTimer {
  const { phase, segments } = timer;
  if (phase.kind !== "running" || phase.block !== "focus") return timer;
  const end = Math.min(now, phase.deadline);
  if (end <= phase.start) return timer;
  return { ...timer, segments: [...segments, { start: phase.start, end, timeZone: phase.timeZone }] };
}

export function settleTimer(timer: ReadingTimer, now: number): ReadingTimer {
  const { phase } = timer;
  if (phase.kind !== "running" || now < phase.deadline) return timer;
  return { ...stopBlock(timer, now), phase: { kind: "complete", block: phase.block, at: phase.deadline } };
}

export function pauseTimer(timer: ReadingTimer, now: number): ReadingTimer {
  const { phase } = timer;
  if (phase.kind !== "running") return timer;
  if (now >= phase.deadline) return settleTimer(timer, now);
  return {
    ...stopBlock(timer, now),
    phase: { kind: "paused", block: phase.block, remaining: phase.deadline - Math.max(phase.start, now) },
  };
}

export function resumeTimer(timer: ReadingTimer, now: number, timeZone: string): ReadingTimer {
  const { phase } = timer;
  if (phase.kind !== "paused") return timer;
  return { ...timer, phase: running(phase.block, now, phase.remaining, timeZone) };
}

export function nextBlock(timer: ReadingTimer, now: number, duration: number, timeZone: string): ReadingTimer {
  const current = settleTimer(timer, now);
  if (current.phase.kind !== "complete") return current;
  const block = current.phase.block === "focus" ? "break" : "focus";
  return { ...current, phase: running(block, now, duration, timeZone) };
}

export function reviewTimer(timer: ReadingTimer, now: number, page: number | null): ReadingTimer {
  const current = settleTimer(timer, now);
  if (current.phase.kind === "review") return current;
  const at = Math.max(current.startedAt, current.phase.kind === "complete" ? current.phase.at : now);
  return { ...stopBlock(current, at), phase: { kind: "review", at, endingPage: page?.toString() ?? "" } };
}

export function remainingMillis(timer: ReadingTimer, now: number): number {
  const { phase } = timer;
  if (phase.kind === "paused") return phase.remaining;
  if (phase.kind === "running") return Math.max(0, phase.deadline - Math.max(phase.start, now));
  return 0;
}

export function elapsedFocusMillis(timer: ReadingTimer, now: number): number {
  return stopBlock(timer, now).segments.reduce((total, { start, end }) => total + end - start, 0);
}

function dateInZone(timeZone: string) {
  const format = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  return (time: number) => {
    const parts = format.formatToParts(time);
    return ["year", "month", "day"].map((key) => parts.find(({ type }) => type === key)?.value).join("-");
  };
}

export function allocateFocusDays(segments: readonly FocusSegment[]): ReadingDay[] {
  const millis = new Map<string, number>();
  for (const { start, end, timeZone } of segments) {
    const dateAt = dateInZone(timeZone);
    let from = start;
    while (from < end) {
      const date = dateAt(from);
      let until = end;
      if (date !== dateAt(end - 1)) {
        // Locate the first instant on the next local date, including offset changes at midnight.
        let low = from + 1;
        while (low < until) {
          const middle = Math.floor((low + until) / 2);
          if (dateAt(middle) === date) low = middle + 1;
          else until = middle;
        }
      }
      millis.set(date, (millis.get(date) ?? 0) + until - from);
      from = until;
    }
  }

  let remainder = 0;
  return [...millis].sort(([left], [right]) => left.localeCompare(right)).flatMap(([date, duration]) => {
    const focusSeconds = Math.floor((duration + remainder) / 1_000);
    remainder = (duration + remainder) % 1_000;
    return focusSeconds > 0 ? [{ date, focusSeconds }] : [];
  });
}
