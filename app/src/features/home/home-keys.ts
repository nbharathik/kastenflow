// The keys of Home. ↓ from the line at the top goes through every part to the
// last, ↑ back into the line; ← and → go along cards that stand side by side,
// and to the other controls of a row. Enter opens, Space opens beside, C and /
// go to the line. A part is one stop for Tab: on the way in, where the keys
// were last. What can be stood on carries `data-rove`; a group that reads
// across, `data-rove-across`. Parts that stand in a page (HomePart.tsx) have
// the same keys once the focus is in one, and go on from one to the next.

import { useEffect, useLayoutEffect, type RefObject } from "react";

import { usePrefs } from "../workspace/prefs";
import { useWorkspace } from "../workspace/store";
import { editing, freeKey, inFocusedPane, modalOpen } from "../../lib/keys";
import { rovers } from "./roving";

const CONTROLS = 'button, a[href], input[type="checkbox"], [role="button"]';
/** A list with keys of its own (ui/RowList.tsx): it takes them itself, and is one stop already. */
const OWN = "[data-list-keys]";

const seen = (el: Element) => !el.closest("[inert]") && !(el as HTMLButtonElement).disabled;

/** Every place ↓ can stop at, in order: each row, card, field and list of its own. */
export function stops(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(`[data-rove], ${OWN}, [data-home-field]`)].filter((el) => seen(el) && (el.matches(OWN) ? el.querySelector("[data-row]") !== null : !el.closest(OWN)));
}

const mid = (el: HTMLElement) => {
  const box = el.getBoundingClientRect();
  return { x: box.left + box.width / 2, top: box.top, bottom: box.bottom };
};

/** Where ↓ or ↑ goes from `here`: along a group that reads across, to the one under or over it, and else out of the group. */
export function nextStop(all: readonly HTMLElement[], here: HTMLElement, down: boolean): HTMLElement | null {
  const at = all.indexOf(here);
  if (at < 0) return null;
  const group = here.closest("[data-rove-across]");
  const ahead = down ? all.slice(at + 1) : all.slice(0, at).reverse();
  if (!group) {
    const next = ahead[0] ?? null;
    // Into a group from below: its first, not its last, so that the way in is always the same.
    const into = !down && next?.closest<HTMLElement>("[data-rove-across]");
    return into ? (all.find((el) => into.contains(el)) ?? next) : next;
  }
  const from = mid(here);
  const lines = ahead.filter((el) => group.contains(el) && (down ? mid(el).top >= from.bottom - 1 : mid(el).bottom <= from.top + 1));
  if (lines.length > 0) {
    const line = mid(lines[0]!).top;
    return lines.filter((el) => Math.abs(mid(el).top - line) < 2).sort((a, b) => Math.abs(mid(a).x - from.x) - Math.abs(mid(b).x - from.x))[0]!;
  }
  return ahead.find((el) => !group.contains(el)) ?? null;
}

/** Where ← or → goes: the neighbour in a group that reads across, else the next control of the same row. */
export function sideStop(here: HTMLElement, right: boolean): HTMLElement | null {
  const row = here.closest<HTMLElement>("[data-rove-row]");
  const group = here.closest<HTMLElement>("[data-rove-across]");
  const all = group ? rovers(group) : row ? [...row.querySelectorAll<HTMLElement>(CONTROLS)].filter(seen) : [];
  const at = all.indexOf(here);
  return at < 0 ? null : (all[at + (right ? 1 : -1)] ?? null);
}

/** One stop for Tab in each part: where the keys were last, or its first. */
export function oneTabStop(root: HTMLElement): void {
  for (const part of root.querySelectorAll<HTMLElement>("[data-section]")) {
    const all = [...part.querySelectorAll<HTMLElement>(CONTROLS)].filter((el) => !el.closest(OWN) && !el.closest('[role="dialog"], [role="menu"]'));
    const places = all.filter((el) => el.matches("[data-rove]") && seen(el));
    const stop = places.find((el) => el === document.activeElement) ?? places.find((el) => el.tabIndex === 0) ?? places[0] ?? all[0];
    for (const el of all) {
      const index = el === stop ? 0 : -1;
      if (el.tabIndex !== index) el.tabIndex = index;
    }
  }
}

/** The parts that belong together: Home, or those of the page the part at `el` stands in, in order. */
export const partsAround = (el: HTMLElement): HTMLElement[] => (el.matches(".kasten-home-part") ? [...(el.closest(".ProseMirror") ?? el.parentElement ?? el).querySelectorAll<HTMLElement>(".kasten-home-part")] : [el]);

const line = (root: HTMLElement) => partsAround(root).map((part) => part.querySelector<HTMLElement>("[data-capture-box]")).find(Boolean) ?? null;

/** Home's keys, for as long as it is drawn. `inPage`: `root` is a part in a page, whose own keys are the page's while the focus is outside the part. */
export function useHomeKeys(root: RefObject<HTMLElement | null>, inPage = false): void {
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    oneTabStop(el);
    const watch = new MutationObserver(() => oneTabStop(el));
    watch.observe(el, { childList: true, subtree: true });
    const came = (event: FocusEvent) => {
      const at = event.target as HTMLElement;
      if (!at.matches("[data-rove]")) return;
      const part = at.closest("[data-section]");
      for (const other of part?.querySelectorAll<HTMLElement>("[data-rove]") ?? []) if (other !== at && other.tabIndex === 0) other.tabIndex = -1;
      at.tabIndex = 0;
    };
    el.addEventListener("focusin", came);
    return () => {
      watch.disconnect();
      el.removeEventListener("focusin", came);
    };
  }, [root]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const el = root.current;
      if (!el || event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      const inside = target !== null && el.contains(target);
      // The window, or the part of it Home stands in: G then H puts the focus on that.
      const nowhere = target === null || (!inside && target.contains(el));
      if ((!inside && (inPage || !nowhere)) || !inFocusedPane(el) || modalOpen()) return;
      if (inside && target.closest('[role="dialog"], [role="menu"], [role="listbox"]')) return;
      const go = (to: HTMLElement | null) => {
        event.preventDefault();
        to?.focus();
        to?.scrollIntoView?.({ block: "nearest" });
      };
      if ((event.key === "c" || event.key === "C" || event.key === "/") && freeKey(event) && !editing(target) && (event.key === "/" || usePrefs.getState().singleKeys)) return go(line(el));
      const up = event.key === "ArrowUp";
      const down = event.key === "ArrowDown";
      if (nowhere) return up || down ? go(line(el)) : undefined;
      const field = target.closest<HTMLElement>("[data-home-field]");
      if (editing(target) && !field) return;
      const own = target.closest<HTMLElement>(OWN);
      if (own) {
        // The list goes to its own ends first; past them the keys go on to the next part.
        const rows = [...own.querySelectorAll<HTMLElement>("[data-row]")];
        const current = rows.findIndex((row) => row.hasAttribute("data-current"));
        if (!(down ? current === rows.length - 1 : up && current <= 0)) return;
      }
      const here = own ?? field ?? target.closest<HTMLElement>("[data-rove]") ?? target.closest<HTMLElement>("[data-rove-row]")?.querySelector<HTMLElement>("[data-rove]") ?? null;
      if (up || down) {
        const all = partsAround(el).flatMap(stops);
        const to = here ? nextStop(all, here, down) : (all[0] ?? null);
        return go(to ?? (up ? line(el) : here));
      }
      if (field || own) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") return target.closest("[data-rove-row], [data-rove-across]") ? go(sideStop(target, event.key === "ArrowRight") ?? target) : undefined;
      if (event.key === "Home" || event.key === "End") {
        const part = rovers(target.closest<HTMLElement>("[data-section]") ?? el);
        return go((event.key === "Home" ? part[0] : part.at(-1)) ?? null);
      }
      // A box is ticked with Space; everything else that names a file is shown beside.
      const opens = target.closest<HTMLElement>("[data-rove]")?.dataset.opens;
      if (event.key === " " && opens && !target.matches('input[type="checkbox"]')) {
        event.preventDefault();
        useWorkspace.getState().openPath(opens, "peek-side");
      }
    };
    // Before a list of its own has taken the key.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [root, inPage]);
}
