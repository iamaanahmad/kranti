/**
 * Calendar dates in India. Dates are plain YYYY-MM-DD strings, read in Indian Standard Time,
 * because the citizens and offices Kranti serves are in India.
 */
const IST_OFFSET_MINUTES = 330;

/** Today's calendar date in India, as YYYY-MM-DD. */
export function todayInIndia(now: Date = new Date()): string {
  return new Date(now.getTime() + IST_OFFSET_MINUTES * 60 * 1000).toISOString().slice(0, 10);
}

/** Rejects impossible dates such as 2026-02-30, which JavaScript would otherwise roll into March. */
export function isRealCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}

/** The instant a calendar date begins in India, as an ISO string. */
export function indiaMidnightIso(date: string): string {
  return new Date(`${date}T00:00:00+05:30`).toISOString();
}

/** A calendar date shifted by whole days. Input and output are YYYY-MM-DD. */
export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}
