const DAY = 86_400_000;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = String.raw`(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?`;
const DATE = String.raw`\d{1,2}(?:st|nd|rd|th)?`;
const JOIN = String.raw`\s*(?:to\b|through\b|until\b|and\b|[–—-])\s*`;
const YEAR = String.raw`(?:\s*,?\s*(20\d{2}))?`;
const NAMED_RANGE = new RegExp(String.raw`\b(${MONTH})\s+(${DATE})${YEAR}${JOIN}(?:(${MONTH})\s+)?(${DATE})${YEAR}\b`, "i");
const DAY_FIRST_RANGE = new RegExp(String.raw`\b(${DATE})(?:\s+(${MONTH}))?${JOIN}(${DATE})\s+(${MONTH})${YEAR}\b`, "i");
const NAMED_DAY = new RegExp(String.raw`\b(${MONTH})\s+(${DATE})${YEAR}\b`, "i");
const ISO = /\b\d{4}-\d{2}-\d{2}\b/g;

export type RentalDates = { pickup: string; dropoff?: string; days?: number; invalid?: true };

function isoDay(y: number, m: number, d: number): string {
  if (y < 2000 || y > 2099 || m < 0 || m > 11 || d < 1 || d > 31) return "";
  const date = new Date(Date.UTC(y, m, d));
  return date.getUTCMonth() === m ? date.toISOString().slice(0, 10) : "";
}

function month(text: string): number {
  return MONTHS.indexOf(text.slice(0, 3).toLowerCase());
}

function yearFor(m: number, d: number, now: Date): number {
  // Use the branch's calendar day, independent of the server time zone.
  const today = new Date(now.getTime() + 6 * 3_600_000).toISOString().slice(0, 10);
  const year = Number(today.slice(0, 4));
  const candidate = isoDay(year, m, d);
  return candidate && candidate < today ? year + 1 : year;
}

export function isIsoDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  return isoDay(y, m - 1, d) === value;
}

export function makeRentalRange(pickup: string, dropoff: string): RentalDates {
  if (!isIsoDay(pickup) || !isIsoDay(dropoff)) return { pickup, dropoff, invalid: true };
  const days = (Date.parse(dropoff) - Date.parse(pickup)) / DAY;
  return days >= 1 && days <= 90 ? { pickup, dropoff, days } : { pickup, dropoff, invalid: true };
}

export function addRentalDays(pickup: string, days: number): string {
  if (!isIsoDay(pickup) || !Number.isInteger(days) || days < 1 || days > 90) return "";
  return new Date(Date.parse(pickup) + days * DAY).toISOString().slice(0, 10);
}

function namedRange(a: string, b: string, c: string, d: string, fromYear: string | undefined, toYear: string | undefined, now: Date) {
  const m1 = month(a), m2 = month(c), d1 = parseInt(b, 10), d2 = parseInt(d, 10);
  const rollover = m2 < m1 ? 1 : 0;
  const y1 = fromYear ? Number(fromYear) : toYear ? Number(toYear) - rollover : yearFor(m1, d1, now);
  const y2 = toYear ? Number(toYear) : y1 + rollover;
  return makeRentalRange(isoDay(y1, m1, d1), isoDay(y2, m2, d2));
}

export function parseRentalDates(text: string, now = new Date()): RentalDates | undefined {
  const iso = text.match(ISO) ?? [];
  const [firstIso, secondIso] = iso;
  if (firstIso && secondIso) return makeRentalRange(firstIso, secondIso);
  const named = NAMED_RANGE.exec(text);
  if (named) return namedRange(named[1], named[2], named[4] ?? named[1], named[5], named[3], named[6], now);
  const reversed = DAY_FIRST_RANGE.exec(text);
  if (reversed) return namedRange(reversed[2] ?? reversed[4], reversed[1], reversed[4], reversed[3], undefined, reversed[5], now);
  if (firstIso) return isIsoDay(firstIso) ? { pickup: firstIso } : { pickup: firstIso, invalid: true };
  const single = NAMED_DAY.exec(text);
  if (!single) return undefined;
  const m = month(single[1]), d = parseInt(single[2], 10);
  const value = isoDay(single[3] ? Number(single[3]) : yearFor(m, d, now), m, d);
  return value ? { pickup: value } : { pickup: "", invalid: true };
}
