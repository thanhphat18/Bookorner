import { useState, type FormEvent } from "react";
import type { MaintenanceService } from "../../application/services/MaintenanceService";
import { captureShortcuts, maxPomodoroMinutes, validPomodoroMinutes, type CaptureKind, type CapturePreferences, type PomodoroPreferences } from "../../lib/readingPreferences";
import { MaintenancePanel } from "../components/MaintenancePanel";

export function SettingsPage({ maintenance, importEnabled, onImportChange, statsEnabled, onStatsChange, shortcuts, onCaptureChange, durations, onDurationsChange, onRestoring }: {
  readonly maintenance: MaintenanceService;
  readonly importEnabled: boolean;
  readonly onImportChange: (enabled: boolean) => void;
  readonly statsEnabled: boolean;
  readonly onStatsChange: (enabled: boolean) => void;
  readonly shortcuts: CapturePreferences;
  readonly onCaptureChange: (kind: CaptureKind, enabled: boolean) => void;
  readonly durations: PomodoroPreferences;
  readonly onDurationsChange: (durations: PomodoroPreferences) => void;
  readonly onRestoring: (restoring: boolean) => void;
}) {
  return (
    <section aria-labelledby="settings-heading">
      <h2 id="settings-heading" className="text-3xl font-semibold tracking-tight">Settings</h2>
      <dl className="mt-5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <dt className="font-semibold">Default database location</dt>
        <dd className="mt-2 wrap-break-word text-sm text-slate-600 dark:text-slate-300">
          <code>~/Library/Application Support/com.bookorner.app/bookorner.db</code>
        </dd>
      </dl>
      <section aria-labelledby="reading-features" className="mt-5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <h3 id="reading-features" className="font-semibold">Optional reading features</h3>
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={importEnabled} onChange={(event) => onImportChange(event.target.checked)} />
          Enable AI JSON import
        </label>
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={statsEnabled} onChange={(event) => onStatsChange(event.target.checked)} />
          Enable reading statistics
        </label>
      </section>
      <fieldset className="mt-5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <legend className="px-1 font-semibold">Reading Mode shortcuts</legend>
        {captureShortcuts.map(({ kind, label }) => <label key={kind} className="mb-2 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={shortcuts[kind]} onChange={(event) => onCaptureChange(kind, event.target.checked)} />
          Add {label.toLowerCase()}
        </label>)}
      </fieldset>
      <PomodoroSettings durations={durations} onSave={onDurationsChange} />
      <MaintenancePanel service={maintenance} onRestoring={onRestoring} />
    </section>
  );
}

function PomodoroSettings({ durations, onSave }: {
  readonly durations: PomodoroPreferences;
  readonly onSave: (durations: PomodoroPreferences) => void;
}) {
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const focus = Number(values.get("focus"));
    const rest = Number(values.get("break"));
    if (!validPomodoroMinutes(focus) || !validPomodoroMinutes(rest)) {
      setError(true);
      return;
    }
    onSave({ focus, break: rest });
    setSaved(true);
  }

  return (
    <form onSubmit={submit} onChange={() => { setSaved(false); setError(false); }}>
      <fieldset className="mt-5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <legend className="px-1 font-semibold">Pomodoro timer</legend>
        <div className="flex flex-wrap items-end gap-3 text-sm">
          <label className="grid gap-1">Focus minutes
            <input type="number" name="focus" defaultValue={durations.focus} min="1" max={maxPomodoroMinutes} required
              className="w-24 rounded-lg border border-slate-400 px-3 py-2" />
          </label>
          <label className="grid gap-1">Break minutes
            <input type="number" name="break" defaultValue={durations.break} min="1" max={maxPomodoroMinutes} required
              className="w-24 rounded-lg border border-slate-400 px-3 py-2" />
          </label>
          <button className="rounded-lg bg-indigo-700 px-3 py-2 font-semibold text-white">Save timer settings</button>
        </div>
        {saved && <p role="status" className="mt-2 text-sm">Timer settings saved.</p>}
        {error && <p role="alert" className="mt-2 text-sm">Enter whole minutes from 1 to {maxPomodoroMinutes}.</p>}
      </fieldset>
    </form>
  );
}
