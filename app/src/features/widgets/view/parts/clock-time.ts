// The time in a zone, as a clock writes it, and how far it is from the time here.

export interface Zone {
  name: string;
  /** Undefined is the zone the computer is in. */
  zone: string | undefined;
}

/** `Tokyo = Asia/Tokyo`, or `Asia/Tokyo` alone, which is called after its city. */
export function zoneOf(line: string): Zone {
  const cut = line.indexOf("=");
  const zone = line.slice(cut + 1).trim();
  const name = cut < 0 ? "" : line.slice(0, cut).trim();
  return { name: name || zone.slice(zone.lastIndexOf("/") + 1).replaceAll("_", " "), zone };
}

/** Formatters are slow to make and a clock asks for the same ones each second. Null for a zone that does not exist. */
const formatters = new Map<string, Intl.DateTimeFormat | null>();

function formatter(zone: string | undefined, how: Intl.DateTimeFormatOptions): Intl.DateTimeFormat | null {
  const key = JSON.stringify([zone ?? null, how]);
  let made = formatters.get(key);
  if (made === undefined) {
    try {
      made = new Intl.DateTimeFormat(undefined, { ...how, timeZone: zone });
    } catch {
      made = null;
    }
    // The computer's own zone can change on a journey, so what it was is not kept.
    if (zone !== undefined) formatters.set(key, made);
  }
  return made;
}

export interface Face {
  time: string;
  /** The time without its seconds. */
  minute: string;
  day: string;
}

export function faceAt(at: number, zone: string | undefined, { hours, seconds, brief }: { hours?: "12" | "24"; seconds: boolean; brief: boolean }): Face | null {
  const cycle: Intl.DateTimeFormatOptions = hours === "24" ? { hour: "2-digit", hourCycle: "h23" } : { hour: "numeric", ...(hours === "12" ? { hourCycle: "h12" } : {}) };
  const minute = formatter(zone, { ...cycle, minute: "2-digit" });
  const time = seconds ? formatter(zone, { ...cycle, minute: "2-digit", second: "2-digit" }) : minute;
  const day = formatter(zone, brief ? { weekday: "short", day: "numeric", month: "short" } : { weekday: "long", day: "numeric", month: "long" });
  if (!minute || !time || !day) return null;
  return { time: time.format(at), minute: minute.format(at), day: day.format(at) };
}

/** The clock on the wall there, counted as if it were UTC, in whole seconds. */
function wall(at: number, zone: string | undefined): number {
  const parts = formatter(zone, { year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23", calendar: "gregory", numberingSystem: "latn" })?.formatToParts(at) ?? [];
  const of = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return Date.UTC(of("year"), of("month") - 1, of("day"), of("hour"), of("minute"), of("second"));
}

/** "+3 h", "−4 h 30 min"; empty when it is as late there as here. */
export function differenceTo(at: number, zone: string): string {
  const minutes = Math.round((wall(at, zone) - wall(at, undefined)) / 60_000);
  if (minutes === 0) return "";
  const [h, min] = [Math.floor(Math.abs(minutes) / 60), Math.abs(minutes) % 60];
  return `${minutes < 0 ? "−" : "+"}${[h && `${h} h`, min && `${min} min`].filter(Boolean).join(" ")}`;
}

/** How far each hand has turned since midnight, in degrees: it only ever goes on, so that no hand runs back at the hour. */
export function handsAt(at: number, zone: string | undefined): { hour: number; minute: number; second: number } {
  const seconds = (((wall(at, zone) / 1000) % 86_400) + 86_400) % 86_400;
  return { hour: seconds / 120, minute: Math.floor(seconds / 60) * 6, second: seconds * 6 };
}
