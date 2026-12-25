// Values written as the person's own computer writes them.

import type { Value } from "./types";
import { dayNumber } from "./values";

export interface FigureStyle {
  unit?: string | undefined;
  decimals?: number | undefined;
  /** Another language than the computer's own, for tests. */
  locale?: string | undefined;
}

const CURRENCIES = new Map([["€", "EUR"], ["$", "USD"], ["£", "GBP"], ["¥", "JPY"], ["₹", "INR"]]);
/** A narrow space that does not break, so that a unit never stands alone on the next line. */
const NARROW = "\u202f";

// Making a format is slow; a slider's drag asks for the same few each time.
const formats = new Map<string, Intl.NumberFormat>();
const days = new Map<string, Intl.DateTimeFormat>();

function format(locale: string | undefined, least: number, most: number, currency: string | undefined, small: boolean): Intl.NumberFormat {
  const key = `${locale} ${least} ${most} ${currency} ${small}`;
  let made = formats.get(key);
  if (!made) {
    const digits = small ? { maximumSignificantDigits: 3 } : { minimumFractionDigits: least, maximumFractionDigits: most };
    made = new Intl.NumberFormat(locale, { ...digits, ...(currency && { style: "currency", currency, currencyDisplay: "narrowSymbol" }) });
    formats.set(key, made);
  }
  return made;
}

function dayFigure(value: string, locale: string | undefined): string | null {
  const day = dayNumber(value);
  if (day === null) return null;
  let made = days.get(locale ?? "");
  if (!made) {
    made = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
    days.set(locale ?? "", made);
  }
  return made.format(day * 86_400_000);
}

/** A value for the eye: `1,251.56`, `€1,251.56` or `1.251,56 €`, `12 km`, `35%`, “yes”, a day; a dash for nothing. */
export function figure(value: Value, style: FigureStyle = {}): string {
  if (value === null || value === "") return "–";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "string") return dayFigure(value, style.locale) ?? value;
  if (typeof value !== "number") return value.map((one) => figure(one, style)).join(", ");
  if (!Number.isFinite(value)) return "–";
  const unit = style.unit?.trim() ?? "";
  const currency = CURRENCIES.get(unit);
  const decimals = style.decimals === undefined ? undefined : Math.min(20, Math.max(0, Math.round(style.decimals)));
  // Without a word on decimals two are enough, but a small number keeps its first digits.
  const small = decimals === undefined && value !== 0 && Math.abs(value) < 0.1;
  const cents = currency !== undefined && Math.abs(value - Math.round(value)) >= 0.005;
  const text = format(style.locale, decimals ?? (cents ? 2 : 0), decimals ?? 2, currency, small).format(value);
  if (currency || unit === "") return text;
  return unit === "%" || unit === "°" ? text + unit : text + NARROW + unit;
}
