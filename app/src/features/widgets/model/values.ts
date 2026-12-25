// What people and models write as a number, a day or a length of time, read
// the same way wherever it stands.

const CURRENCY = "€$£¥₹";
const MONEY = new RegExp(`^(?:[${CURRENCY}]|EUR|USD|GBP|JPY|INR|CHF)\\s*|\\s*(?:[${CURRENCY}%]|EUR|USD|GBP|JPY|INR|CHF)$`, "gi");
const PLAIN = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

/** The digits of a number with the marks between them taken out, or null when they do not stand as in a number. */
function ungrouped(text: string): string | null {
  const marks = [...text].filter((char) => char === "," || char === ".");
  const last = marks[marks.length - 1];
  const spaced = text.replace(/(\d)[ \u00a0\u202f'’](?=\d{3}(?!\d))/g, "$1");
  if (/[^\d.,]/.test(spaced)) return null;
  if (!last) return spaced;
  const other = marks.some((mark) => mark !== last);
  const several = marks.filter((mark) => mark === last).length > 1;
  // One comma before three digits parts the thousands; one point never does,
  // as a widget writes its own numbers with a point.
  const thousands = !other && (several || (last === "," && /^[1-9]\d{0,2},\d{3}$/.test(spaced)));
  if (thousands) {
    const groups = spaced.split(last);
    return groups.slice(1).every((group) => group.length === 3) ? groups.join("") : null;
  }
  if (several) return null;
  const cut = spaced.lastIndexOf(last);
  const groups = spaced.slice(0, cut).split(last === "," ? "." : ",");
  if (!groups.slice(1).every((group) => group.length === 3)) return null;
  return `${groups.join("")}.${spaced.slice(cut + 1)}`;
}

/** The number a text is: `1,250.5`, `1.250,5`, `1 250`, `€ 12`, `3.5 %`, `1e3`. Undefined when it is something else. */
export function numberOf(text: string): number | undefined {
  const bare = text.trim();
  if (PLAIN.test(bare)) return finite(Number(bare));
  const [, sign = "", rest = ""] = /^([+\-−]?)\s*(.*)$/s.exec(bare)!;
  const inner = /^([+\-−]?)\s*(.*)$/s.exec(rest.replace(MONEY, "").trim())!;
  const digits = inner[2]!.trim();
  if (!/^[\d.,]/.test(digits) || !/\d/.test(digits)) return undefined;
  const value = PLAIN.test(digits) && !digits.includes(",") ? digits : ungrouped(digits);
  if (value === null) return undefined;
  const minus = (sign !== "" && sign !== "+") !== (inner[1] !== "" && inner[1] !== "+");
  return finite(Number(value) * (minus ? -1 : 1));
}

/** The same, with a word for its unit after it: `12 pages`, `70kg`. */
export function amountOf(text: string): { value: number; unit: string } | undefined {
  const plain = numberOf(text);
  if (plain !== undefined) {
    const unit = new RegExp(`[${CURRENCY}%]|\\b(?:EUR|USD|GBP|JPY|INR|CHF)\\b`, "i").exec(text)?.[0] ?? "";
    return { value: plain, unit };
  }
  const [, digits, unit] = /^([+\-−]?[\d.,\s]*\d)\s*([^\d\s.,:|=+\-−*()][^\d\s:|=]*)$/.exec(text.trim()) ?? [];
  if (!digits || !unit) return undefined;
  const value = numberOf(digits);
  return value === undefined ? undefined : { value, unit };
}

function finite(value: number): number | undefined {
  if (!Number.isFinite(value)) return undefined;
  return value === 0 ? 0 : value;
}

const DAY = 86_400_000;
/** The most days one line is read as, so that a range across the ages does not fill the memory. */
const MOST_DAYS = 20_000;

/** The number of a day that exists, counted from 1970, or null. */
export function dayNumber(day: string): number | null {
  const [, y, m, d] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day.trim()) ?? [];
  if (!y || !m || !d) return null;
  const date = new Date(0);
  date.setUTCFullYear(Number(y), Number(m) - 1, Number(d));
  return date.getUTCMonth() === Number(m) - 1 && date.getUTCDate() === Number(d) ? date.getTime() / DAY : null;
}

export function dayAt(number: number): string {
  return new Date(number * DAY).toISOString().slice(0, 10);
}

function sorted(numbers: Iterable<number>): number[] {
  return [...new Set(numbers)].sort((a, b) => a - b);
}

/** The days of `2026-12-01, 2026-12-03..2026-12-06`, in order, each once; days that do not exist are left out. */
export function daysOf(text: string): string[] {
  const days: number[] = [];
  for (const [, first = "", last] of text.matchAll(/(?<![\d-])(\d{4}-\d{2}-\d{2})(?![\d-])(?:\s*\.\.\s*(\d{4}-\d{2}-\d{2})(?![\d-]))?/g)) {
    const from = dayNumber(first);
    const to = last === undefined ? from : dayNumber(last);
    // A range with an end that does not exist still has its other end.
    if (from === null || to === null) {
      const one = from ?? to;
      if (one !== null) days.push(one);
      continue;
    }
    const end = Math.max(from, to);
    for (let day = Math.min(from, to); day <= end && days.length < MOST_DAYS; day++) days.push(day);
  }
  return sorted(days).map(dayAt);
}

/** Days as one line; three or more in a row are written as a range. */
export function daysLine(days: readonly string[]): string {
  const numbers = sorted(days.map(dayNumber).filter((day) => day !== null));
  const out: string[] = [];
  for (let at = 0; at < numbers.length; ) {
    let end = at;
    while (numbers[end + 1] === numbers[end]! + 1) end++;
    if (end - at >= 2) out.push(`${dayAt(numbers[at]!)}..${dayAt(numbers[end]!)}`);
    else for (let one = at; one <= end; one++) out.push(dayAt(numbers[one]!));
    at = end + 1;
  }
  return out.join(", ");
}

const SECONDS: Record<string, number> = { d: 86_400, h: 3600, m: 60, s: 1 };

/** The seconds of `25m`, `1h 30m`, `90s`, `1.5 hours`, `25:00`; a number alone is minutes. Null when it is no length of time. */
export function secondsOf(text: string): number | null {
  const bare = text.trim().toLowerCase();
  const clock = /^(?:(\d+):)?(\d{1,3}):(\d{2})$/.exec(bare);
  if (clock) return positive(Number(clock[1] ?? 0) * 3600 + Number(clock[2]) * 60 + Number(clock[3]));
  if (/^\d+(?:[.,]\d+)?$/.test(bare)) return positive(Number(bare.replace(",", ".")) * 60);
  let total = 0;
  const left = bare.replace(/(\d+(?:[.,]\d+)?)\s*(days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)(?![a-z])/g, (_, count: string, unit: string) => {
    total += Number(count.replace(",", ".")) * SECONDS[unit[0]!]!;
    return "";
  });
  return /^(?:\s|,|and)*$/.test(left) ? positive(total) : null;
}

function positive(seconds: number): number | null {
  const whole = Math.round(seconds);
  return whole > 0 && Number.isFinite(whole) ? whole : null;
}
