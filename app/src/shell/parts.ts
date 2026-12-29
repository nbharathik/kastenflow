// The parts of the window that F6 and Shift+F6 go between, in the order the
// eye reads them: the sidebar, then each pane's tabs, page and panel, the side
// stack, the AI panels, the chat, a page peek and the notices. Each part
// remembers where the keyboard was in it. A deck has parts of its own: its
// editor goes through those first and then hands the key on (LEAVES below).

import { placeOf, returnTo, type Place } from "../ui/place";
import { firstVisible, isShown } from "./visible-dom";

interface Part {
  /** Where the part is on the page. */
  root: string;
  /** What takes the keys the first time, the best first; without one of them the part itself does. */
  first: string;
}

const SIDEBAR: Part = { root: 'nav[aria-label="Sidebar"]', first: '[data-nav-main][aria-current="page"], [role="tree"], [data-nav-main]' };
/** In each pane. */
const TABS: Part = { root: ".kasten-tabs", first: '[role="tab"][aria-selected="true"], [role="tab"]' };
const PAGE: Part = { root: "[data-scroll-root]", first: ".ks-stage, .kasten-board, .xterm-helper-textarea, [data-list-keys][tabindex='0']" };
const PANEL: Part = { root: "aside.kasten-side-panel", first: '[role="tab"][aria-selected="true"], button:not([disabled])' };
const BESIDE: Part[] = [
  { root: "aside.kasten-stack", first: "button:not([disabled])" },
  { root: "aside.kasten-ai-panels", first: "textarea" },
  { root: "aside.kasten-chat-dock", first: "textarea" },
  { root: "aside.kasten-peek-side", first: "button:not([disabled])" },
  { root: ".kasten-toasts:not(:empty)", first: "button" },
];
const ANY = [SIDEBAR, TABS, PAGE, PANEL, ...BESIDE].map((p) => p.root).join(", ");

/** A deck editor's own parts, in its order. F6 goes in at the first and Shift+F6 at the last, so that all of them are on the way. */
const DECK = [".ks-toolbar button:not([disabled]):not([tabindex='-1'])", ".ks-fs-list", ".ks-stage", ".ks-notes-text", ".ks-side-panel [role='tab'][aria-selected='true']"];

/** What the deck editor sends when F6 goes past its last part, or Shift+F6 past its first. */
export const LEAVES = "ks-leave-parts";

interface Shown {
  el: HTMLElement;
  part: Part;
}

/** The parts on show now, in order. */
function shownParts(): Shown[] {
  const all = (within: ParentNode, part: Part): Shown[] => [...within.querySelectorAll<HTMLElement>(part.root)].filter((el) => !el.closest("[inert]") && isShown(el)).map((el) => ({ el, part }));
  const panes = [...document.querySelectorAll<HTMLElement>(".kasten-pane")];
  return [
    ...all(document, SIDEBAR),
    ...panes.flatMap((pane) => [...all(pane, TABS), ...all(pane, PAGE).slice(0, 1), ...all(pane, PANEL)]),
    ...BESIDE.flatMap((part) => all(document, part)),
  ];
}

/** Where the keyboard last was in each part. */
const last = new WeakMap<Element, Place>();

/** Gives the focus to a part, and shows what has it: a row may have been scrolled away since. */
function goTo(shown: Shown, step?: 1 | -1, asked = true): boolean {
  if (!land(shown, step, asked)) return false;
  // A tree has the keys itself and points at its row.
  const row = document.activeElement?.getAttribute("aria-activedescendant");
  const now = (row && document.getElementById(row)) || document.activeElement;
  // Not the part itself, nor text, a board or a slide that fills it: those would jump to their start.
  const part = shown.el.getBoundingClientRect().height;
  if (now instanceof HTMLElement && now !== shown.el && !now.isContentEditable && now.getBoundingClientRect().height <= part) now.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  return true;
}

/** Where the keyboard was in the part, else its usual place, else the part itself (a page's own box, which is what scrolls), so that the arrows scroll it. */
function land({ el, part }: Shown, step: 1 | -1 | undefined, asked: boolean): boolean {
  if (step && el.querySelector(".ks-editor")) {
    for (const own of step > 0 ? DECK : [...DECK].reverse()) if (returnTo([...el.querySelectorAll<HTMLElement>(own)].filter(isShown).slice(0, 1))) return true;
  }
  const was = (last.get(el) ?? []).filter((one) => one !== el && el.contains(one));
  if (returnTo(was)) return true;
  for (const first of part.first.split(", ")) if (returnTo([...el.querySelectorAll<HTMLElement>(first)].filter(isShown).slice(0, 1))) return true;
  const box = part === PAGE ? (firstVisible<HTMLElement>(".kasten-page-main", el) ?? el) : el;
  if (!box.hasAttribute("tabindex")) box.tabIndex = -1;
  // Only a part that was gone to has a ring round all of it, not one that has the focus because it was opened.
  if (asked) {
    box.dataset.gone = "";
    box.addEventListener("blur", () => delete box.dataset.gone, { once: true });
  } else box.dataset.focusRests = "";
  box.focus({ preventScroll: true });
  return document.activeElement === box;
}

/** F6 (1) and Shift+F6 (-1): the next part that takes the focus, round from the last to the first. */
export function goToPart(step: 1 | -1): void {
  const parts = shownParts();
  if (parts.length === 0) return;
  // The innermost, for a part inside another.
  const now = document.activeElement?.closest(ANY);
  let at = parts.findIndex((p) => p.el === now);
  if (at < 0) at = step > 0 ? -1 : 0;
  for (let i = 1; i <= parts.length; i++) {
    if (goTo(parts[(((at + step * i) % parts.length) + parts.length) % parts.length]!, step)) return;
  }
}

/** The page of the pane in use takes the focus ("Go to the page"). `asked`: by the person, who is shown where the keys are now. */
export function goToPage(asked = true): void {
  const parts = shownParts().filter((p) => p.part === PAGE);
  const inUse = parts.find((p) => p.el.closest(".kasten-pane.is-focused")) ?? parts[0];
  if (inUse) goTo(inUse, undefined, asked);
}

/** The sidebar takes the focus, where the keyboard last was in it. */
export function goToSidebar(): void {
  const sidebar = shownParts().find((p) => p.part === SIDEBAR);
  if (sidebar) goTo(sidebar);
}

/** Remembers the keyboard's place in each part, and takes F6 on from a deck. Returns how to stop. */
export function watchParts(): () => void {
  const onFocus = (event: FocusEvent) => {
    const el = event.target;
    if (!(el instanceof HTMLElement)) return;
    const part = el.closest(ANY);
    if (part && part !== el) last.set(part, placeOf(el));
  };
  const onLeave = (event: Event) => {
    event.preventDefault();
    goToPart((event as CustomEvent<{ back: boolean }>).detail.back ? -1 : 1);
  };
  document.addEventListener("focusin", onFocus);
  document.addEventListener(LEAVES, onLeave);
  return () => {
    document.removeEventListener("focusin", onFocus);
    document.removeEventListener(LEAVES, onLeave);
  };
}
