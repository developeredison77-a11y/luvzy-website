
/** Preserve the site's Indian English number formatting. */
const NUMBER_LOCALE = 'en-IN';

export const formatNumber = (value: number, options?: Intl.NumberFormatOptions): string => new Intl.NumberFormat(NUMBER_LOCALE, options).format(value);

type InrOptions = { minimumFractionDigits?: number; maximumFractionDigits?: number; compact?: boolean };
/** INR with two decimals by default; English renders as `₹1,50,000.00`. */
export function formatInr(value: number, { minimumFractionDigits = 2, maximumFractionDigits = 2, compact = false }: InrOptions = {}): string {
  return new Intl.NumberFormat(NUMBER_LOCALE, {
    style: 'currency', currency: 'INR',
    ...(compact ? { notation: 'compact', maximumFractionDigits: maximumFractionDigits === 2 ? 1 : maximumFractionDigits } : { minimumFractionDigits, maximumFractionDigits }),
  }).format(value);
}

export type DateStyle = 'date' | 'dateLong' | 'monthDay' | 'time' | 'dateTime';
const DATE_OPTIONS: Record<DateStyle, Intl.DateTimeFormatOptions> = {
  date: { day: 'numeric', month: 'short', year: 'numeric' },
  dateLong: { weekday: 'long', month: 'long', day: 'numeric' },
  monthDay: { month: 'short', day: 'numeric' },
  time: { hour: 'numeric', minute: '2-digit' },
  dateTime: { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' },
};

/** English India keeps the site's existing day-before-month dates and Latin digits. */
const toDate = (value: Date | string | number): Date => (value instanceof Date ? value : new Date(value));

export function formatDate(value: Date | string | number, style: DateStyle = 'date'): string {
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(NUMBER_LOCALE, DATE_OPTIONS[style]).format(date);
  } catch {
    return new Intl.DateTimeFormat('en', DATE_OPTIONS[style]).format(date);
  }
}

const RELATIVE_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [['day', 86400], ['hour', 3600], ['minute', 60]];
/** "2 hours ago", "yesterday", "in 5 minutes" in English. */
export function formatRelative(value: Date | string | number, now: Date | number = Date.now()): string {
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return '';
  const nowMs = now instanceof Date ? now.getTime() : now;
  const seconds = Math.round((date.getTime() - nowMs) / 1000);
  let formatter: Intl.RelativeTimeFormat;
  try { formatter = new Intl.RelativeTimeFormat(NUMBER_LOCALE, { numeric: 'auto' }); } catch { formatter = new Intl.RelativeTimeFormat('en', { numeric: 'auto' }); }
  for (const [unit, size] of RELATIVE_UNITS) if (Math.abs(seconds) >= size) return formatter.format(Math.round(seconds / size), unit);
  return formatter.format(seconds, 'second');
}
