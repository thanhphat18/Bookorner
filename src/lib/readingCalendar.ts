import { localDate } from "./localDate";

export function activityBand(seconds: number): number {
  const thresholds = [0, 15 * 60, 30 * 60, 60 * 60];
  return seconds > 0 ? thresholds.filter((threshold) => seconds >= threshold).length : 0;
}

export function formatFocusDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  const parts = [];
  if (minutes || !remainder) parts.push(`${minutes} ${minutes === 1 ? "minute" : "minutes"}`);
  if (remainder) parts.push(`${remainder} ${remainder === 1 ? "second" : "seconds"}`);
  return parts.join(" ");
}

export function calendarDay(key: string): Date {
  // Noon keeps date-only values away from midnight offset transitions.
  return new Date(`${key}T12:00:00`);
}

export function readingCalendar(today: Date) {
  const end = calendarDay(localDate(today));
  const from = new Date(end.getFullYear() - 1, end.getMonth(), 1, 12);
  const daysInMonth = new Date(from.getFullYear(), from.getMonth() + 1, 0).getDate();
  from.setDate(Math.min(end.getDate(), daysInMonth) + 1);
  const cursor = new Date(from);
  cursor.setDate(cursor.getDate() - (cursor.getDay() + 6) % 7);
  const weeks: (string | null)[][] = [];
  while (cursor <= end) {
    const week: (string | null)[] = [];
    for (let day = 0; day < 7; day += 1) {
      week.push(cursor >= from && cursor <= end ? localDate(cursor) : null);
      cursor.setDate(cursor.getDate() + 1);
    }
    weeks.push(week);
  }
  return { from: localDate(from), to: localDate(end), weeks };
}
