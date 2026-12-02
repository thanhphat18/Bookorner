import type { MaintenanceService } from "../../application/services/MaintenanceService";
import { MaintenancePanel } from "../components/MaintenancePanel";

export function SettingsPage({ maintenance, connectionsEnabled, onConnectionsChange, importEnabled, onImportChange, statsEnabled, onStatsChange, onRestoring }: {
  readonly maintenance: MaintenanceService;
  readonly connectionsEnabled: boolean;
  readonly onConnectionsChange: (enabled: boolean) => void;
  readonly importEnabled: boolean;
  readonly onImportChange: (enabled: boolean) => void;
  readonly statsEnabled: boolean;
  readonly onStatsChange: (enabled: boolean) => void;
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
          <input type="checkbox" checked={connectionsEnabled} onChange={(event) => onConnectionsChange(event.target.checked)} />
          Enable Related Books and Read Next
        </label>
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={importEnabled} onChange={(event) => onImportChange(event.target.checked)} />
          Enable AI JSON import
        </label>
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={statsEnabled} onChange={(event) => onStatsChange(event.target.checked)} />
          Enable reading statistics
        </label>
      </section>
      <MaintenancePanel service={maintenance} onRestoring={onRestoring} />
    </section>
  );
}
