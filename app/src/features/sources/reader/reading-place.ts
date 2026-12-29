// Where each PDF was left: its page and the point at the top of the view,
// how many pages it has and when it was last read, kept in this browser so a
// PDF opens again where the reader stopped. The newest 200 are kept. A plain
// number is a page as older versions kept it.

const KEY = "kasten.readerPages";
const MOST = 200;

export interface ReadingPlace {
  /** From 1. */
  page: number;
  /** How many pages the PDF has; 0 when that was not kept. */
  pages: number;
  /** How far down the page the view starts, as a part of the page's height; below 0 when the end of the page before is still in view. */
  down: number;
  /** When it was read, in milliseconds; 0 when that was not kept. */
  at: number;
}

const whole = (value: unknown, least: number) => (typeof value === "number" && Number.isFinite(value) && value >= least ? value : null);

function placeFrom(value: unknown): ReadingPlace | null {
  if (typeof value === "number") return value >= 1 ? { page: Math.floor(value), pages: 0, down: 0, at: 0 } : null;
  if (!value || typeof value !== "object") return null;
  const kept = value as Record<string, unknown>;
  const page = whole(kept.page, 1);
  if (page === null) return null;
  return { page: Math.floor(page), pages: whole(kept.pages, 0) ?? 0, down: Math.min(whole(kept.down, -1) ?? 0, 1), at: whole(kept.at, 0) ?? 0 };
}

function all(): Record<string, unknown> {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "{}") as unknown;
    return kept && typeof kept === "object" ? (kept as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function save(places: Record<string, unknown>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(places));
  } catch {
    // Storage full or blocked: the PDF opens at the top next time.
  }
}

/** Where the PDF at `path` was left, if it was read before. */
export const lastPlace = (path: string): ReadingPlace | null => placeFrom(all()[path]);

/** Remembers where the PDF at `path` is read. */
export function keepPlace(path: string, place: Omit<ReadingPlace, "at">, now = Date.now()): void {
  const rest = Object.entries(all()).filter(([p]) => p !== path);
  save(Object.fromEntries([...rest.slice(-(MOST - 1)), [path, { page: place.page, pages: place.pages, down: Math.round(place.down * 1000) / 1000, at: now }]]));
}

/** A renamed PDF keeps its place. */
export function movePlace(from: string, to: string): void {
  const places = all();
  if (!(from in places)) return;
  save(Object.fromEntries(Object.entries(places).map(([path, place]) => [path === from ? to : path, place])));
}

/** The PDFs read, the last one first. */
export function recentPlaces(): { path: string; page: number; pages: number; at: number }[] {
  return Object.entries(all())
    .flatMap(([path, value]) => {
      const place = placeFrom(value);
      return place && place.at > 0 ? [{ path, page: place.page, pages: place.pages, at: place.at }] : [];
    })
    .sort((a, b) => b.at - a.at);
}
