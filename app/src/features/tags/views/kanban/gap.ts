// Room for a carried card: the cards after its place make way by its height,
// and those after where it stood close up. Nothing in React knows of it: each
// slot is shifted by hand, from where the page has laid it out.

import { GAP } from "./heights";

/** A place in a column: the path of the card it is before, and of the one it is after. */
export interface Spot {
  before: string | null;
  after: string | null;
}

interface Slot {
  el: HTMLElement;
  path: string;
  top: number;
  height: number;
  /** One of those carried. */
  carried: boolean;
}

/** The cards of one column as laid out, with none of them shifted. */
export interface Laid {
  list: HTMLElement;
  slots: Slot[];
  /** The line under the cards. */
  foot: HTMLElement | null;
}

export function laidOut(column: HTMLElement, moving: ReadonlySet<string>): Laid | null {
  const list = column.querySelector<HTMLElement>("[data-cards]");
  if (!list) return null;
  const slots = [...list.querySelectorAll<HTMLElement>("[data-flip]")].map((el) => ({ el, path: el.dataset.flip!, top: el.offsetTop, height: el.offsetHeight, carried: moving.has(el.dataset.flip!) }));
  return { list, slots, foot: list.querySelector<HTMLElement>("[data-foot]") };
}

/** Where a card whose top is at `y` in the window lands. The line to pass is a card's middle, whether it has made way or not, so a gap never jumps to and fro. Null where the page cannot be measured. */
export function spotAt({ list, slots }: Laid, y: number): Spot | null {
  const top = y - list.getBoundingClientRect().top + list.scrollTop;
  const others = slots.filter((slot) => !slot.carried);
  if (slots.length > 0 && slots.every((slot) => slot.height === 0)) return null;
  let closed = 0;
  let after: string | null = null;
  for (const slot of slots) {
    if (slot.carried) {
      closed += slot.height;
      continue;
    }
    if (top < slot.top - closed + slot.height / 2) return { before: slot.path, after };
    after = slot.path;
  }
  return { before: null, after: others.length > 0 ? after : null };
}

const shift = (el: HTMLElement, by: number) => {
  const to = by === 0 ? "" : `0 ${by}px`;
  if (el.style.translate !== to) el.style.translate = to;
};

/** How far the line under the cards goes when they grow by `by`: under a long column it sticks to the bottom, and stays there. In a page a column is as high as its cards, and the line goes along. */
function footShift(list: HTMLElement, foot: HTMLElement, by: number): number {
  const last = foot.previousElementSibling;
  if (by === 0 || !(last instanceof HTMLElement) || list.closest(".is-in-page")) return by;
  const under = last.offsetTop + last.offsetHeight;
  const stuck = list.scrollTop + list.clientHeight - foot.offsetHeight;
  return Math.min(under + by, stuck) - Math.min(under, stuck);
}

/** Opens a gap for a card as high as `height` at `spot` of the column (null: none), and closes up where the carried ones stood, but for the one at `keep`. */
export function openGap({ list, slots, foot }: Laid, spot: Spot | null, height: number, keep: string | null): void {
  const room = height + GAP;
  const first = spot === null || spot.before === null ? null : slots.find((slot) => slot.path === spot.before);
  let closed = 0;
  let opened = 0;
  let bottom = slots[0]?.top ?? foot?.offsetTop ?? 0;
  let gap = bottom;
  for (const slot of slots) {
    if (slot.carried) {
      if (slot.path !== keep) closed += slot.height;
      slot.el.setAttribute("data-carried", "");
      continue;
    }
    if (slot === first) {
      opened = room;
      gap = bottom;
    }
    shift(slot.el, opened - closed);
    bottom = slot.top - closed + slot.height;
  }
  if (spot && !first) {
    opened = room;
    gap = bottom;
  }
  if (foot) shift(foot, footShift(list, foot, opened - closed));
  if (spot) {
    list.style.setProperty("--gap-top", `${gap}px`);
    list.style.setProperty("--gap-height", `${height}px`);
  }
  list.toggleAttribute("data-gap", spot !== null);
}

/** All as the page lays it out. */
export function closeGap(root: HTMLElement): void {
  for (const el of root.querySelectorAll<HTMLElement>("[data-flip], [data-foot]")) {
    shift(el, 0);
    el.removeAttribute("data-carried");
  }
  for (const list of root.querySelectorAll<HTMLElement>("[data-cards]")) {
    list.removeAttribute("data-gap");
    list.style.removeProperty("--gap-top");
    list.style.removeProperty("--gap-height");
  }
}
