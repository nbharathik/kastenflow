// The views this person used last, so that a window fetches the code of those
// first. Names of views only, kept in the browser's storage for this window's
// next start.

const KEY = "kasten.usedViews";
const MOST = 6;

/** The views used last, the latest first. */
export function usedViews(): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(kept) ? kept.filter((view): view is string => typeof view === "string").slice(0, MOST) : [];
  } catch {
    return [];
  }
}

/** Notes that `view` was opened. */
export function usedView(view: string): void {
  // A page and Home are there from the start.
  if (view === "page" || view === "home") return;
  const before = usedViews();
  if (before[0] === view) return;
  try {
    localStorage.setItem(KEY, JSON.stringify([view, ...before.filter((one) => one !== view)].slice(0, MOST)));
  } catch {
    // Without storage the usual order is used.
  }
}
