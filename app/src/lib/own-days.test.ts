// A date field shows its day in the reader's language, and one digit of it is
// corrected there: what the field writes, it has to read.

import { describe, expect, it } from "vitest";

import { CLOCK_STYLE, DATE_STYLE } from "./dates";
import { ownDays } from "./own-days";
import { readTyped, type TypedOptions } from "./typed-day";

const LOCALES = [
  ..."en-GB en-US en-CA de fr es es-MX it pt-BR pt-PT ca gl eu nl da nb sv fi is et lv lt pl cs sk sl hr sr hu ro bg mk ru uk el tr sq".split(" "),
  ..."he ar ar-EG fa ur hi bn ta te mr th vi id ms fil ko ja zh-CN zh-TW sw af ka hy az kk".split(" "),
];
const NOW = new Date(2026, 11, 24, 23, 30);
const pad = (n: number) => String(n).padStart(2, "0");

describe("a day as the app writes it", () => {
  it.each(LOCALES)("is read back in %s, for every month, with its time and without", (locale) => {
    const own = ownDays(locale);
    const [date, clock] = [new Intl.DateTimeFormat(locale, DATE_STYLE), new Intl.DateTimeFormat(locale, CLOCK_STYLE)];
    for (let i = 0; i < 12; i++) {
      const at = new Date(2026 + (i % 2), i, 2 + 2 * i, i * 2, 5 * i);
      const [day, time] = [`${at.getFullYear()}-${pad(i + 1)}-${pad(at.getDate())}`, `${pad(at.getHours())}:${pad(at.getMinutes())}`];
      const shown = date.format(at);
      expect(readTyped(shown, { now: NOW, own })?.value, shown).toBe(day);
      const timed = `${shown}, ${clock.format(at)}`;
      expect(readTyped(timed, { now: NOW, own, time: true })?.value, timed).toBe(`${day}T${time}`);
    }
  });

  const read = (locale: string, text: string, options: TypedOptions = {}) => readTyped(text, { now: NOW, own: ownDays(locale), ...options })?.value ?? null;

  it("is read with a digit corrected, in short, and with the reader's own words", () => {
    expect(read("pt-BR", "28 de dez. de 2026")).toBe("2026-12-28");
    expect(read("pt-BR", "31 de nov. de 2026")).toBeNull();
    expect(["28 dez 2026", "28 de dezembro de 2026", "28 dez", "28 de dez.", "sexta-feira"].map((t) => read("pt-BR", t))).toEqual(["2026-12-28", "2026-12-28", "2026-12-28", "2026-12-28", "2026-12-25"]);
    expect(["28 декабря 2026 г.", "28 дек", "пятница"].map((t) => read("ru", t))).toEqual(["2026-12-28", "2026-12-28", "2026-12-25"]);
    expect(["28 dic", "mar", "5 mar"].map((t) => read("es", t))).toEqual(["2026-12-28", "2026-12-29", "2027-03-05"]);
    expect(read("ja", "12月28日")).toBe("2026-12-28");
    expect(["28 ธ.ค. 2569", "28/12/2569"].map((t) => read("th", t))).toEqual(["2026-12-28", "2026-12-28"]);
  });

  it("is read in digits, in the reader's order", () => {
    expect(["24.12.2026", "24/12/2026", "24-12-2026", "24/12", "1.10.", "24.12.26"].map((t) => read("en-GB", t))).toEqual(["2026-12-24", "2026-12-24", "2026-12-24", "2026-12-24", "2027-10-01", "2026-12-24"]);
    expect(["02.10.2026", "2.10.", "2. 10. 2026"].map((t) => read("de-DE", t))).toEqual(["2026-10-02", "2027-10-02", "2026-10-02"]);
    // The month leads here, unless it cannot be one.
    expect(["10/2/2026", "10/2", "24/12/2026", "2.10.2026"].map((t) => read("en-US", t))).toEqual(["2026-10-02", "2027-10-02", "2026-12-24", "2026-10-02"]);
    expect(["31.11.2026", "13/13/2026", "9:10", "0.0."].map((t) => read("fi", t, { time: true }))).toEqual([null, null, null, null]);
    expect(read("fi", "2.10.2026 9.05", { time: true })).toBe("2026-10-02T09:05");
  });
});
