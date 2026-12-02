import { useEffect, useRef, useState, type FormEvent } from "react";
import type { StoredReadingTimer } from "../../application/ports/ReadingRepository";
import type { ReadingService } from "../../application/services/ReadingService";
import { StorageError } from "../../domain/errors/StorageError";
import { ValidationError } from "../../domain/errors/ValidationError";
import {
  elapsedFocusMillis, nextBlock, pauseTimer, remainingMillis, resumeTimer,
  reviewTimer, settleTimer, startTimer, type ReadingTimer,
} from "../../domain/reading/timer";
import type { PomodoroPreferences } from "../../lib/readingPreferences";

interface Props {
  readonly reading: ReadingService;
  readonly bookId: number;
  readonly title: string;
  readonly page: number | null;
  readonly total: number | null;
  readonly durations: PomodoroPreferences;
  readonly onOpenBook: (id: number) => void;
  readonly onSavedPage: (page: number) => void;
}

const primary = "rounded-lg bg-indigo-700 px-3 py-2 font-semibold text-white enabled:hover:bg-indigo-800 disabled:opacity-50";
const secondary = "rounded-lg border border-slate-300 px-3 py-2 font-semibold disabled:opacity-50 dark:border-slate-700";

function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function sessionId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0")).join("");
}

function timeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function ReadingTimerPanel({ reading, bookId, title, page, total, durations, onOpenBook, onSavedPage }: Props) {
  const [stored, setStored] = useState<StoredReadingTimer | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [now, setNow] = useState(Date.now);
  const [endingPage, setEndingPage] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const expiryAttempt = useRef<string>(null);

  useEffect(() => {
    let active = true;
    reading.timer().then((saved) => {
      if (!active) return;
      setNow(Date.now());
      setStored(saved);
      if (saved?.timer.phase.kind === "review") setEndingPage(saved.timer.phase.endingPage);
      setLoaded(true);
    }, () => { if (active) setLoadError(true); });
    return () => { active = false; };
  }, [reading, attempt]);

  const timer = stored ? settleTimer(stored.timer, now) : null;
  const phase = timer?.phase;
  const running = stored?.timer.phase.kind === "running";
  useEffect(() => {
    if (!running) return;
    const ticker = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(ticker);
  }, [running]);

  useEffect(() => {
    if (!stored || !timer || timer === stored.timer || writing.current || stored.timer.bookId !== bookId ||
        expiryAttempt.current === stored.serialized) return;
    expiryAttempt.current = stored.serialized;
    writing.current = true;
    setBusy(true);
    reading.changeTimer(stored, timer, title).then(
      setStored,
      () => setError("Could not record the end of the block. Try ending the session again."),
    ).finally(() => {
      writing.current = false;
      setBusy(false);
    });
  }, [bookId, reading, stored, timer, title]);

  async function write(action: () => Promise<void>) {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof ValidationError || cause instanceof StorageError
        ? cause.message
        : "Could not save the timer change. Your session is still available to retry.");
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  function change(transition: (time: number) => ReadingTimer | null) {
    void write(async () => {
      const time = Date.now();
      const next = transition(time);
      setStored(await reading.changeTimer(stored, next, title));
      setNow(time);
      if (next?.phase.kind === "review") setEndingPage(next.phase.endingPage);
      if (!next) setMessage("Session discarded.");
    });
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!timer || timer.phase.kind !== "review") return;
    const originalPage = timer.phase.endingPage;
    const review = { ...timer, phase: { ...timer.phase, endingPage } };
    void write(async () => {
      if (endingPage !== originalPage) {
        setStored(await reading.changeTimer(stored, review, title));
      }
      const saved = await reading.saveSession(review, total);
      setStored(null);
      if (saved !== null) onSavedPage(saved);
      setMessage("Reading session saved.");
    });
  }

  return (
    <section aria-labelledby="reading-timer-heading"
      className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <h3 id="reading-timer-heading" className="mb-2 font-semibold">Focus timer</h3>
      {!loaded && !loadError && <p role="status">Loading timer…</p>}
      {loadError && <div>
        <p role="alert">Could not load the saved timer.</p>
        <button type="button" className="state-action" onClick={() => { setLoadError(false); setAttempt(attempt + 1); }}>Retry timer</button>
      </div>}
      {loaded && !timer && <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={primary} disabled={busy} onClick={() => change((time) =>
          startTimer(sessionId(), bookId, page, time, durations.focus * 60_000, timeZone())
        )}>Start focus</button>
        <p className="text-sm">{durations.focus} min focus · {durations.break} min break</p>
      </div>}
      {timer && timer.bookId !== bookId && <div>
        <p className="wrap-break-word">A session is open for {stored?.title}.</p>
        <button type="button" className="state-action" onClick={() => onOpenBook(timer.bookId)}>Return to session</button>
      </div>}
      {timer && timer.bookId === bookId && phase && <>
        <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1">
          {phase.kind === "review" ? <p className="font-medium">Review session</p> :
            <p className="font-medium">{phase.block === "focus" ? "Focus" : "Break"}{
              phase.kind === "paused" ? " paused" : phase.kind === "complete" ? " complete" : " running"
            }</p>}
          {(phase.kind === "running" || phase.kind === "paused") &&
            <output aria-label="Time remaining" aria-live="off" className="text-2xl font-semibold tabular-nums">
              {clock(Math.ceil(remainingMillis(timer, now) / 1_000))}
            </output>}
          <p className="text-sm">Focus time {clock(Math.floor(elapsedFocusMillis(timer, now) / 1_000))}</p>
        </div>
        {phase.kind === "review" ? (
          <form onSubmit={save} className="flex flex-wrap items-end gap-2">
            <label className="grid gap-1 text-sm">Ending page (optional)
              <input className="w-32 rounded-lg border border-slate-400 px-3 py-2" inputMode="numeric"
                value={endingPage} disabled={busy} onChange={(event) => setEndingPage(event.target.value)} />
            </label>
            <button className={primary} disabled={busy}>Save session</button>
            <button type="button" className={secondary} disabled={busy} onClick={() => change(() => null)}>Discard session</button>
          </form>
        ) : (
          <div className="flex flex-wrap gap-2">
            {phase.kind === "running" &&
              <button type="button" className={secondary} disabled={busy} onClick={() => change((time) => pauseTimer(timer, time))}>Pause</button>}
            {phase.kind === "paused" &&
              <button type="button" className={primary} disabled={busy} onClick={() => change((time) => resumeTimer(timer, time, timeZone()))}>Resume</button>}
            {phase.kind === "complete" && <button type="button" className={primary} disabled={busy}
              onClick={() => change((time) => nextBlock(timer, time, durations[phase.block === "focus" ? "break" : "focus"] * 60_000, timeZone()))}>
              {phase.block === "focus" ? "Start break" : "Start next focus"}
            </button>}
            <button type="button" className={secondary} disabled={busy} onClick={() => change((time) => reviewTimer(timer, time, page))}>End session</button>
          </div>
        )}
      </>}
      {error && <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">{error}</p>}
      {message && <p role="status" className="mt-2 text-sm">{message}</p>}
    </section>
  );
}
