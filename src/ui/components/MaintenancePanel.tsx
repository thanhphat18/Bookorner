import { useEffect, useState } from "react";
import type { ExportFormat, StorageUsage } from "../../application/ports/LibraryMaintenance";
import type { MaintenanceService } from "../../application/services/MaintenanceService";

const sectionStyle = "mt-5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900";
const buttonStyle = "rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-50 dark:border-slate-700";

function formatBytes(bytes: number) {
  return `${bytes.toLocaleString()} ${bytes === 1 ? "byte" : "bytes"}`;
}

type Task = "backup" | "restore" | "json" | "csv" | "vacuum" | "cleanup";

export function MaintenancePanel({ service, onRestoring }: {
  readonly service: MaintenanceService;
  readonly onRestoring: (restoring: boolean) => void;
}) {
  const [usage, setUsage] = useState<StorageUsage>();
  const [usageFailed, setUsageFailed] = useState(false);
  const [busy, setBusy] = useState<Task>();
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let active = true;
    void service.storageUsage().then(
      (result) => { if (active) { setUsage(result); setUsageFailed(false); } },
      () => { if (active) setUsageFailed(true); },
    );
    return () => { active = false; };
  }, [service]);

  async function run(task: Task, action: () => Promise<string | undefined>, refreshUsage = false) {
    setBusy(task);
    setMessage(undefined);
    setError(undefined);
    if (task === "restore") onRestoring(true);
    try {
      setMessage(await action());
    } catch (cause) {
      setError(typeof cause === "string" ? cause : cause instanceof Error ? cause.message : "Could not complete the requested operation.");
    } finally {
      if (refreshUsage) {
        try {
          setUsage(await service.storageUsage());
          setUsageFailed(false);
        } catch {
          setUsageFailed(true);
        }
      }
      if (task === "restore") onRestoring(false);
      setBusy(undefined);
    }
  }

  function backup() {
    return run("backup", async () => {
      const { path, pruneWarning } = await service.backup();
      return pruneWarning ? `${pruneWarning} ${path}` : `Backup saved to ${path}`;
    }, true);
  }

  function exportLibrary(format: ExportFormat) {
    return run(format, async () => await service.export(format) ? `${format.toUpperCase()} export saved.` : undefined);
  }

  function vacuum() {
    return run("vacuum", async () => {
      await service.vacuum();
      return "Database compacted.";
    }, true);
  }

  function cleanup() {
    return run("cleanup", async () => {
      const { filesRemoved, bytesFreed, filesFailed } = await service.cleanupCovers();
      const removed = `Removed ${filesRemoved} ${filesRemoved === 1 ? "file" : "files"} and freed ${formatBytes(bytesFreed)}.`;
      return filesFailed ? `${removed} Could not remove ${filesFailed} ${filesFailed === 1 ? "file" : "files"}.` : removed;
    }, true);
  }

  return (
    <>
      <section aria-labelledby="backup-heading" className={sectionStyle}>
        <h3 id="backup-heading" className="font-semibold">Backup and restore</h3>
        <p className="mt-2 text-sm">A backup includes the library database and cover images. Bookorner keeps the five latest routine backups.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={buttonStyle} disabled={!!busy} onClick={backup}>
            {busy === "backup" ? "Creating backup…" : "Create ZIP backup"}
          </button>
          <button type="button" className={buttonStyle} disabled={!!busy}
            onClick={() => run("restore", async () => { await service.restore(); return undefined; })}>
            {busy === "restore" ? "Restoring…" : "Restore from ZIP…"}
          </button>
        </div>
      </section>
      <section aria-labelledby="export-heading" className={sectionStyle}>
        <h3 id="export-heading" className="font-semibold">Export library</h3>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={buttonStyle} disabled={!!busy} onClick={() => exportLibrary("json")}>
            {busy === "json" ? "Exporting JSON…" : "Export library JSON…"}
          </button>
          <button type="button" className={buttonStyle} disabled={!!busy} onClick={() => exportLibrary("csv")}>
            {busy === "csv" ? "Exporting CSV…" : "Export book list CSV…"}
          </button>
        </div>
      </section>
      <section aria-labelledby="storage-heading" className={sectionStyle}>
        <h3 id="storage-heading" className="font-semibold">Storage usage</h3>
        {usageFailed && <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">Could not measure storage usage.</p>}
        {usage && !usageFailed && (
          <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm tabular-nums">
            <dt>Database and SQLite sidecars</dt><dd>{formatBytes(usage.databaseBytes)}</dd>
            <dt>Cover images</dt><dd>{formatBytes(usage.coversBytes)}</dd>
            <dt>Backups</dt><dd>{formatBytes(usage.backupBytes)}</dd>
          </dl>
        )}
        {!usage && !usageFailed && <p role="status" className="mt-2 text-sm">Measuring storage…</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={buttonStyle} disabled={!!busy} onClick={vacuum}>
            {busy === "vacuum" ? "Compacting…" : "Compact database"}
          </button>
          <button type="button" className={buttonStyle} disabled={!!busy} onClick={cleanup}>
            {busy === "cleanup" ? "Cleaning up…" : "Clean up unused covers"}
          </button>
        </div>
      </section>
      {message && <p role="status" className="mt-3 wrap-break-word text-sm">{message}</p>}
      {error && <p role="alert" className="mt-3 wrap-break-word text-sm text-red-700 dark:text-red-300">{error}</p>}
    </>
  );
}
