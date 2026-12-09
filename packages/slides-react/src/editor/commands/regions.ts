// The regions of the editor that F6 moves between, in the order the eye reads them. The order and the choice of the next one are plain
// functions; the rest finds each region in the page and gives the focus to the place in it that takes the keys.

/** A region of the editor. */
export type RegionName = "toolbar" | "filmstrip" | "slide" | "notes" | "panel";

/** The order F6 goes in; Shift+F6 goes the other way. */
export const REGION_ORDER: readonly RegionName[] = ["toolbar", "filmstrip", "slide", "notes", "panel"];

/**
 * The region after `from` (before it, going back) among the ones shown, wrapping at the ends. With the focus in none of them
 * (`from` is null, or is not shown) it is the first going on and the last going back. Null when none is shown.
 */
export function nextRegion(shown: readonly RegionName[], from: RegionName | null, back: boolean): RegionName | null {
  const ordered = REGION_ORDER.filter((name) => shown.includes(name));
  if (ordered.length === 0) return null;
  const at = from === null ? -1 : ordered.indexOf(from);
  if (at < 0) return (back ? ordered[ordered.length - 1] : ordered[0]) ?? null;
  return ordered[(at + (back ? -1 : 1) + ordered.length) % ordered.length] ?? null;
}

/** Where each region is, and the place in it that takes the focus: the slide list (its current slide), the slide, the notes' field, the open tab. */
const PLACES: Record<RegionName, { region: string; focus: string }> = {
  toolbar: { region: ".ks-toolbar", focus: "button:not([disabled]):not([tabindex='-1']), [tabindex='0']" },
  filmstrip: { region: ".ks-filmstrip", focus: ".ks-fs-list" },
  slide: { region: ".ks-stage", focus: ".ks-stage" },
  notes: { region: ".ks-notes", focus: ".ks-notes-text" },
  panel: { region: ".ks-side-panel", focus: "[role='tab'][aria-selected='true'], [role='tab']" },
};

/** The element of a region that takes the focus, when the region is shown and can take it. */
function targetOf(root: HTMLElement, name: RegionName): HTMLElement | null {
  const place = PLACES[name];
  const region = root.querySelector<HTMLElement>(place.region);
  if (!region || region.closest("[inert]")) return null;
  const found = region.matches(place.focus) ? region : region.querySelector<HTMLElement>(place.focus);
  return found && !found.closest("[hidden]") ? found : null;
}

/** The region the focus is in now, if it is in one. */
function regionAt(root: HTMLElement, active: Element | null): RegionName | null {
  if (!active) return null;
  return REGION_ORDER.find((name) => root.querySelector(PLACES[name].region)?.contains(active)) ?? null;
}

/** Gives the focus to the next region (the one before it when `back`) of the editor `root`. Answers whether the focus moved. */
export function moveToRegion(root: HTMLElement, back: boolean, active: Element | null = document.activeElement): boolean {
  const shown = REGION_ORDER.filter((name) => targetOf(root, name) !== null);
  const next = nextRegion(shown, regionAt(root, active), back);
  const target = next ? targetOf(root, next) : null;
  if (!target) return false;
  target.focus({ preventScroll: true });
  return document.activeElement === target;
}
