export function SearchSnippet({ text }: { readonly text: string }) {
  // Match SQLite's markers and let React escape all stored text as usual.
  return (
    <p className="mt-2 wrap-break-word text-sm text-slate-600 dark:text-slate-300">
      {text.split(/(\x01[^\x02]*\x02)/g).map((part, index) =>
        part.startsWith("\x01") && part.endsWith("\x02")
          ? <mark key={index} className="rounded-sm bg-amber-200 text-slate-900">{part.slice(1, -1)}</mark>
          : part,
      )}
    </p>
  );
}
