/**
 * Date-only helpers.
 *
 * A date of birth is a calendar date, not a moment in time. It is kept as a
 * plain "YYYY-MM-DD" string everywhere (form, API, database) and is never
 * passed through `new Date(string)`, which would read it as UTC midnight and
 * show the previous day to anyone west of Greenwich.
 */

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface DateParts {
  year: number;
  month: number;
  day: number;
}

/** Splits "YYYY-MM-DD" into numbers, or returns null if it is not a real calendar date. */
export function parseIsoDate(value: string): DateParts | null {
  const match = ISO_DATE.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  // Round-trip through UTC to reject dates such as 2023-02-30.
  const check = new Date(Date.UTC(year, month - 1, day));
  const isReal =
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day;

  return isReal ? { year, month, day } : null;
}

const TYPED_WITH_SEPARATORS = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/;
const TYPED_DIGITS_ONLY = /^(\d{2})(\d{2})(\d{4})$/;

/**
 * Reads a date typed month-first, the way it is written in the US, and returns
 * it as "YYYY-MM-DD". Accepts 4/17/1988, 04-17-1988, 4.17.1988, 04171988 and
 * 1988-04-17. Returns null for anything else, including a two-digit year,
 * which would be a guess about the century.
 */
export function parseTypedDate(input: string): string | null {
  const text = input.trim();
  const match = TYPED_WITH_SEPARATORS.exec(text) ?? TYPED_DIGITS_ONLY.exec(text);
  const iso = match
    ? `${match[3]}-${match[1]!.padStart(2, "0")}-${match[2]!.padStart(2, "0")}`
    : text;
  return parseIsoDate(iso) ? iso : null;
}

/** Formats a Date as "YYYY-MM-DD" using its local calendar day. */
export function toIsoDate(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Today's calendar date where the code is running. */
export function todayIsoDate(now: Date = new Date()): string {
  return toIsoDate(now);
}

/** Whole years between a date of birth and today. Returns null for an invalid date. */
export function calculateAge(dateOfBirth: string, today: string = todayIsoDate()): number | null {
  const birth = parseIsoDate(dateOfBirth);
  const current = parseIsoDate(today);
  if (!birth || !current) return null;

  const hadBirthdayThisYear =
    current.month > birth.month || (current.month === birth.month && current.day >= birth.day);

  return current.year - birth.year - (hadBirthdayThisYear ? 0 : 1);
}

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/** "1988-04-17" becomes "Apr 17, 1988". Invalid input is returned unchanged. */
export function formatIsoDate(value: string): string {
  const parts = parseIsoDate(value);
  if (!parts) return value;
  return `${MONTH_NAMES[parts.month - 1]} ${parts.day}, ${parts.year}`;
}
