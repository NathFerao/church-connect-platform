/**
 * Date-only helpers for member birthdays. Dates are handled as UTC midnight so a
 * birthday never shifts a day because of the server's timezone.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
/** Earliest birth year we accept; anything older is almost certainly a typo. */
export const MIN_BIRTH_YEAR = 1900;
/** How long "remind me later" hides the complete-your-profile prompt. */
export const PROMPT_SNOOZE_DAYS = 7;
/** How far ahead the upcoming list looks (today is listed separately). */
export const UPCOMING_WINDOW_DAYS = 7;

const isLeapYear = (year: number): boolean =>
  (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

/** Parses a strict YYYY-MM-DD string into a UTC-midnight Date, or null if it is not a real calendar date. */
export function parseDateOnly(value: unknown): Date | null {
  if (typeof value !== 'string') return null;
  const match = DATE_ONLY.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  const isReal =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return isReal ? date : null;
}

/** Formats a Date as YYYY-MM-DD using its UTC calendar date. */
export const formatDateOnly = (date: Date): string => date.toISOString().slice(0, 10);

/** Today's UTC calendar date at midnight. */
export const todayUtc = (): Date => parseDateOnly(formatDateOnly(new Date())) as Date;

/** True when a birth date is a real date between MIN_BIRTH_YEAR and tomorrow (a day of slack for timezones). */
export function isPlausibleBirthDate(value: unknown): boolean {
  const date = parseDateOnly(value);
  if (!date || date.getUTCFullYear() < MIN_BIRTH_YEAR) return false;
  return date.getTime() <= todayUtc().getTime() + DAY_MS;
}

/**
 * The next time a birthday falls on or after `today`. A 29 February birthday is
 * celebrated on 28 February in non-leap years.
 */
export function nextBirthday(birthDate: Date, today: Date): Date {
  const month = birthDate.getUTCMonth();
  const day = birthDate.getUTCDate();
  const occurrence = (year: number): number => {
    const celebratedDay = month === 1 && day === 29 && !isLeapYear(year) ? 28 : day;
    return Date.UTC(year, month, celebratedDay);
  };
  const thisYear = occurrence(today.getUTCFullYear());
  return new Date(thisYear >= today.getTime() ? thisYear : occurrence(today.getUTCFullYear() + 1));
}

/** Whole days from `today` to `date`. */
export const daysBetween = (today: Date, date: Date): number =>
  Math.round((date.getTime() - today.getTime()) / DAY_MS);
