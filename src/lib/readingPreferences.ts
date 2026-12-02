export const captureShortcuts = [
  { kind: "note", label: "Note" },
  { kind: "highlight", label: "Highlight" },
  { kind: "quote", label: "Quote" },
] as const;

export type CaptureKind = (typeof captureShortcuts)[number]["kind"];
export type CapturePreferences = Record<CaptureKind, boolean>;

export function capturePreferenceKey(kind: CaptureKind) {
  return `bookorner.reading.capture.${kind}.enabled`;
}

export function loadCapturePreferences(storage: Pick<Storage, "getItem">): CapturePreferences {
  return {
    note: storage.getItem(capturePreferenceKey("note")) !== "false",
    highlight: storage.getItem(capturePreferenceKey("highlight")) !== "false",
    quote: storage.getItem(capturePreferenceKey("quote")) !== "false",
  };
}

export interface PomodoroPreferences {
  readonly focus: number;
  readonly break: number;
}

export const defaultPomodoro = { focus: 25, break: 5 };
export const maxPomodoroMinutes = 180;

export function pomodoroPreferenceKey(block: keyof PomodoroPreferences) {
  return `bookorner.reading.pomodoro.${block}.minutes`;
}

export function validPomodoroMinutes(minutes: number): boolean {
  return Number.isInteger(minutes) && minutes >= 1 && minutes <= maxPomodoroMinutes;
}

export function loadPomodoroPreferences(storage: Pick<Storage, "getItem">): PomodoroPreferences {
  const focus = Number(storage.getItem(pomodoroPreferenceKey("focus")));
  const rest = Number(storage.getItem(pomodoroPreferenceKey("break")));
  return {
    focus: validPomodoroMinutes(focus) ? focus : defaultPomodoro.focus,
    break: validPomodoroMinutes(rest) ? rest : defaultPomodoro.break,
  };
}
