import { useState } from "react";
import type { CoverCleanupReport } from "../../application/ports/CoverStorage";
import type { CoverService } from "../../application/services/CoverService";

export function SettingsPage({ covers, connectionsEnabled, onConnectionsChange, importEnabled, onImportChange }: {
  readonly covers: CoverService;
  readonly connectionsEnabled: boolean;
  readonly onConnectionsChange: (enabled: boolean) => void;
  readonly importEnabled: boolean;
  readonly onImportChange: (enabled: boolean) => void;
}) {
  const [cleaning, setCleaning] = useState(false);
  const [report, setReport] = useState<CoverCleanupReport | null>(null);
  const [error, setError] = useState(false);

  async function cleanup() {
    setCleaning(true);
    setReport(null);
    setError(false);
    try {
      setReport(await covers.cleanup());
    } catch {
      setError(true);
    } finally {
      setCleaning(false);
    }
  }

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
          <input type="checkbox" checked={connectionsEnabled} onChange={(event) => onConnectionsChange(event.target.checked)} />
          Enable Related Books and Read Next
        </label>
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={importEnabled} onChange={(event) => onImportChange(event.target.checked)} />
          Enable AI JSON import
        </label>
      </section>
      <section aria-labelledby="cover-storage-heading" className="mt-5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <h3 id="cover-storage-heading" className="font-semibold">Cover storage</h3>
        <p className="mt-2 text-sm">Free disk space by removing saved cover files that no book uses.</p>
        <button type="button" onClick={cleanup} disabled={cleaning}
          className="mt-3 rounded-lg border border-slate-300 px-3 py-2 font-semibold disabled:opacity-50 dark:border-slate-700">
          {cleaning ? "Cleaning up…" : "Clean up unused covers"}
        </button>
        {report && (
          <p role="status" className="mt-2 text-sm">
            Removed {report.filesRemoved} {report.filesRemoved === 1 ? "file" : "files"} and freed {report.bytesFreed.toLocaleString()} bytes.
            {report.filesFailed > 0 && ` Could not remove ${report.filesFailed} ${report.filesFailed === 1 ? "file" : "files"}.`}
          </p>
        )}
        {error && <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">Could not clean up unused covers. Try again.</p>}
      </section>
    </section>
  );
}
