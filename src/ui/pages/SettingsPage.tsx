export function SettingsPage() {
  return (
    <section aria-labelledby="settings-heading">
      <h2 id="settings-heading" className="text-3xl font-semibold tracking-tight">Settings</h2>
      <dl className="mt-5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <dt className="font-semibold">Default database location</dt>
        <dd className="mt-2 wrap-break-word text-sm text-slate-600 dark:text-slate-300">
          <code>~/Library/Application Support/com.bookorner.app/bookorner.db</code>
        </dd>
      </dl>
    </section>
  );
}
