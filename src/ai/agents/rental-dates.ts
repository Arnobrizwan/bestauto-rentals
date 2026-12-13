const DAY = 86_400_000;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = String.raw`(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?`;
const DATE = String.raw`\d{1,2}(?:st|nd|rd|th)?`;
const JOIN = String.raw`\s*(?:to\b|through\b|until\b|and\b|[–—-])\s*`;
const YEAR = String.raw`(?:\s*,?\s*(20\d{2}))?`;
const NAMED_RANGE = new RegExp(String.raw`\b(${MONTH})\s+(${DATE})${YEAR}${JOIN}(?:(${MONTH})\s+)?(${DATE})${YEAR}\b`, "i");
const DAY_FIRST_RANGE = new RegExp(String.raw`\b(${DATE})(?:\s+(${MONTH}))?${JOIN}(${DATE})\s+(${MONTH})${YEAR}\b`, "i");
const NAMED_DAY = new RegExp(String.raw`\b(${MONTH})\s+(${DATE})${YEAR}\b`, "i");
const DAY_FIRST = new RegExp(String.raw`\b(${DATE})\s+(${MONTH})${YEAR}\b`, "i");
const LABELLED_DATE = new RegExp(String.raw`\b(pick[ -]?up|collect(?:ion)?|return(?:ing)?|drop[ -]?off)\b\s*(?:date\b\s*)?[:=]?\s*(?:on\s+)?(\d{4}-\d{2}-\d{2}|${MONTH}\s+${DATE}${YEAR}|${DATE}\s+${MONTH}${YEAR})\b`, "gi");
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

function namedDateParts(text: string): [month: string, day: string, year: string | undefined] | undefined {
  const iso = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(text);
  if (iso) return [MONTHS[Number(iso[2]) - 1] ?? "", iso[3], iso[1]];
  const named = NAMED_DAY.exec(text);
  const dayFirst = DAY_FIRST.exec(text);
  if (named && (!dayFirst || named.index <= dayFirst.index)) return [named[1], named[2], named[3]];
  if (dayFirst) return [dayFirst[2], dayFirst[1], dayFirst[3]];
}

export function parseRentalDates(text: string, now = new Date()): RentalDates | undefined {
  // Explicit labels still define a range when sentences or pickup times separate the dates.
  const labelled = [...text.matchAll(LABELLED_DATE)];
  const start = labelled.filter((match) => /^(?:pick|collect)/i.test(match[1])).at(-1);
  const end = labelled.filter((match) => /^(?:return|drop)/i.test(match[1])).at(-1);
  const startParts = start && namedDateParts(start[2]);
  const endParts = end && namedDateParts(end[2]);
  if (startParts && endParts) return namedRange(startParts[0], startParts[1], endParts[0], endParts[1], startParts[2], endParts[2], now);

  const iso = text.match(ISO) ?? [];
  const [firstIso, secondIso] = iso;
  if (firstIso && secondIso) return makeRentalRange(firstIso, secondIso);
  const named = NAMED_RANGE.exec(text);
  if (named) return namedRange(named[1], named[2], named[4] ?? named[1], named[5], named[3], named[6], now);
  const reversed = DAY_FIRST_RANGE.exec(text);
  if (reversed) return namedRange(reversed[2] ?? reversed[4], reversed[1], reversed[4], reversed[3], undefined, reversed[5], now);
  if (firstIso) return isIsoDay(firstIso) ? { pickup: firstIso } : { pickup: firstIso, invalid: true };
  const single = namedDateParts(start?.[2] ?? end?.[2] ?? text);
  if (!single) return undefined;
  const [name, day, year] = single;
  const m = month(name), d = parseInt(day, 10);
  const value = isoDay(year ? Number(year) : yearFor(m, d, now), m, d);
  return value ? { pickup: value } : { pickup: "", invalid: true };
}
