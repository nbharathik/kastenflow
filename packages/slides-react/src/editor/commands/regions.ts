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

/**
 * Where each region is, and the places in it that take the focus, the best first: the slide list (its current slide), the slide, the notes'
 * field (or the line they are folded to), the name of the panel or the open tab of the column in its place.
 */
const PLACES: Record<RegionName, { region: string; focus: readonly string[] }> = {
  toolbar: { region: ".ks-toolbar", focus: ["button:not([disabled]):not([tabindex='-1']), [tabindex='0']"] },
  filmstrip: { region: ".ks-filmstrip", focus: [".ks-fs-list"] },
  slide: { region: ".ks-stage", focus: [".ks-stage"] },
  notes: { region: ".ks-notes, .ks-notes-line", focus: [".ks-notes-text", ".ks-notes-line"] },
  panel: { region: ".ks-side-panel, .ks-dock", focus: [".ks-sp-name", "[role='tab'][aria-selected='true']"] },
};

/** The element of a region that takes the focus, when the region is shown and can take it. */
function targetOf(root: HTMLElement, name: RegionName): HTMLElement | null {
  const place = PLACES[name];
  const region = root.querySelector<HTMLElement>(place.region);
  if (!region || region.closest("[inert]")) return null;
  for (const focus of place.focus) {
    const found = region.matches(focus) ? region : region.querySelector<HTMLElement>(focus);
    if (found && !found.closest("[hidden]")) return found;
  }
  return null;
}

/** The region the focus is in now, if it is in one. */
function regionAt(root: HTMLElement, active: Element | null): RegionName | null {
  if (!active) return null;
  return REGION_ORDER.find((name) => root.querySelector(PLACES[name].region)?.contains(active)) ?? null;
}

/** Sent from the editor when a step goes past its last region, or before its first: a host with parts of its own moves the focus on to
 * the next of those and cancels the event. Where nobody does, the step wraps round. */
export const LEAVE_REGIONS = "ks-leave-parts";

/** Whether the step from `from` leaves the editor's own regions. */
export function leavesRegions(shown: readonly RegionName[], from: RegionName | null, back: boolean): boolean {
  const ordered = REGION_ORDER.filter((name) => shown.includes(name));
  return from !== null && from === ordered[back ? 0 : ordered.length - 1];
}

/** Gives the focus to the next region (the one before it when `back`) of the editor `root`. Answers whether the focus moved. */
export function moveToRegion(root: HTMLElement, back: boolean, active: Element | null = document.activeElement): boolean {
  const shown = REGION_ORDER.filter((name) => targetOf(root, name) !== null);
  const from = regionAt(root, active);
  if (leavesRegions(shown, from, back) && !root.dispatchEvent(new CustomEvent(LEAVE_REGIONS, { bubbles: true, cancelable: true, detail: { back } }))) return true;
  const next = nextRegion(shown, from, back);
  const target = next ? targetOf(root, next) : null;
  if (!target) return false;
  target.focus({ preventScroll: true });
  return document.activeElement === target;
}
