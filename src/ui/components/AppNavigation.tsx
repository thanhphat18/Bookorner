const items = [
  { id: "library", label: "Library" },
  { id: "add", label: "Add Book" },
  { id: "authors", label: "Authors" },
  { id: "stats", label: "Statistics" },
  { id: "settings", label: "Settings" },
] as const;

export type NavigationDestination = (typeof items)[number]["id"];

interface AppNavigationProps {
  readonly active: NavigationDestination;
  readonly statsEnabled: boolean;
  readonly disabled: boolean;
  readonly newBookShortcut: boolean;
  readonly onNavigate: (destination: NavigationDestination) => void;
}

export function AppNavigation({ active, onNavigate, statsEnabled, disabled, newBookShortcut }: AppNavigationProps) {
  return (
    <nav aria-label="Main navigation">
      <ul className="flex flex-wrap gap-1 sm:flex-col">
        {items.filter(({ id }) => id !== "stats" || statsEnabled).map(({ id, label }) => (
          <li key={id}>
            <button
              type="button"
              disabled={disabled}
              aria-keyshortcuts={id === "add" && newBookShortcut ? "Meta+N" : undefined}
              aria-current={active === id ? "page" : undefined}
              onClick={() => onNavigate(id)}
              className="flex min-h-9 w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium hover:bg-slate-200 aria-[current=page]:bg-indigo-100 aria-[current=page]:text-indigo-900 dark:hover:bg-slate-800 dark:aria-[current=page]:bg-indigo-950 dark:aria-[current=page]:text-indigo-100"
            >
              {label}
              {id === "add" && newBookShortcut && <kbd aria-hidden="true" className="text-xs text-slate-600 dark:text-slate-300">⌘N</kbd>}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
