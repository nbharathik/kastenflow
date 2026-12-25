// Letters on everything that can be pressed: one or two on each button, link,
// tab, row and field in view. Typing them presses it. Esc, a click, a scroll or
// a change of the window's size takes them away. Plain elements over the
// window, which take no focus: what had it keeps it, so an open menu stays.

import "./letters.css";

import { say } from "../../lib/say";
import { overlaps } from "../browser/bounds";
import { startInterval } from "../../lib/use-interval";
import { useOcclusion } from "../browser/occlusion";
import { placeLabels } from "./boxes";
import { findPressable, sizesOf } from "./find";
import { letterOf, namesFor } from "./names";
import { pressIt } from "./press";

const HOLD = "letters";
/** How often it is looked whether the things are still there. */
const LOOK_MS = 250;
/** What shows only under the pointer shows while it has letters. */
const SHOWN = "data-lettered";

interface Label {
  name: string;
  el: HTMLElement;
  tag: HTMLElement;
}

let labels: Label[] = [];
let typed = "";
let stop: (() => void) | null = null;

/** Takes the letters away. */
export function endLetters(): void {
  stop?.();
}

export function toggle(): void {
  if (stop) endLetters();
  else show();
}

/** What is see-through until the pointer is over it: the thing, or what it is in. */
function hiddenAt(el: HTMLElement): HTMLElement | null {
  for (let at: HTMLElement | null = el, up = 0; at && up < 4; at = at.parentElement, up += 1) if (getComputedStyle(at).opacity === "0") return at;
  return null;
}

function show(): void {
  const found = findPressable();
  if (found.length === 0) return say("Nothing to press here", { about: HOLD });
  const names = namesFor(sizesOf(found));
  const layer = document.createElement("div");
  layer.className = "kasten-letters";
  layer.setAttribute("aria-hidden", "true");
  labels = found.map(({ el }, i) => {
    const tag = document.createElement("span");
    tag.className = "kasten-letter";
    for (const letter of names[i]!) tag.append(Object.assign(document.createElement("b"), { textContent: letter.toUpperCase() }));
    layer.append(tag);
    return { name: names[i]!, el, tag };
  });
  const hidden = [...new Set(found.map(({ el }) => hiddenAt(el)))].filter((el) => el !== null);
  document.body.append(layer);
  // Read all sizes first, then write all places: one layout, not one for each label.
  const sizes = labels.map(({ tag }) => ({ width: tag.offsetWidth, height: tag.offsetHeight }));
  const places = placeLabels(found, sizes, { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight });
  labels.forEach(({ tag }, i) => (tag.style.translate = `${Math.round(places[i]!.left)}px ${Math.round(places[i]!.top)}px`));
  hidden.forEach((el) => el.setAttribute(SHOWN, ""));
  coverWebPages(places.map((place, i) => ({ ...place, right: place.left + sizes[i]!.width, bottom: place.top + sizes[i]!.height })));

  typed = "";
  const away = [
    ["scroll", true],
    ["wheel", true],
    ["pointerdown", true],
    ["resize", false],
    ["blur", false],
  ] as const;
  window.addEventListener("keydown", take, true);
  away.forEach(([type, capture]) => window.addEventListener(type, endLetters, { capture, passive: true }));
  // A view that was still loading, or changed by itself: letters for what is gone go too, and all of them when most of it is.
  const stopLooking = startInterval(() => {
    const here = labels.filter(({ el }) => el.isConnected);
    if (here.length < found.length / 2) return endLetters();
    labels.forEach(({ el, tag }) => el.isConnected || tag.remove());
    labels = here;
  }, LOOK_MS);
  stop = () => {
    stop = null;
    stopLooking();
    window.removeEventListener("keydown", take, true);
    away.forEach(([type, capture]) => window.removeEventListener(type, endLetters, { capture }));
    layer.remove();
    hidden.forEach((el) => el.removeAttribute(SHOWN));
    useOcclusion.getState().release(HOLD);
    labels = [];
  };
  say(`Letters: ${labels.length} ${labels.length === 1 ? "thing" : "things"} to press`, { about: HOLD });
}

/** A browser tab's page is drawn over the window: where a label lies on one, the page steps aside. */
function coverWebPages(boxes: { left: number; top: number; right: number; bottom: number }[]): void {
  const { areas, hold } = useOcclusion.getState();
  const over = boxes.find((box) => Object.values(areas).some((area) => overlaps(area, box)));
  if (over) hold(HOLD, over);
}

/** A key while the letters show. All that would write something is theirs; another shortcut ends them and does its own thing. */
export function take(event: KeyboardEvent): void {
  if (!stop || ["Shift", "Control", "Alt", "Meta", "AltGraph", "CapsLock"].includes(event.key)) return;
  const letter = event.ctrlKey || event.metaKey || event.altKey ? null : letterOf(event);
  const writes = event.key.length === 1 || ["Enter", "Backspace", "Escape", "Process", "Dead"].includes(event.key);
  if (event.ctrlKey || event.metaKey || event.altKey || (!letter && !writes)) return endLetters();
  event.preventDefault();
  event.stopImmediatePropagation();
  if (event.key === "Escape") return endLetters();
  if (event.repeat) return;
  if (event.key === "Backspace") {
    if (typed === "") return endLetters();
    return narrow(typed.slice(0, -1));
  }
  // A letter that nothing goes on with is not taken.
  if (!letter || !labels.some(({ name }) => name.startsWith(typed + letter))) return;
  narrow(typed + letter);
}

function narrow(to: string): void {
  typed = to;
  const hit = labels.find(({ name }) => name === typed);
  if (hit) {
    endLetters();
    pressIt(hit.el);
    return;
  }
  for (const { name, tag } of labels) {
    tag.hidden = !name.startsWith(typed);
    [...tag.children].forEach((letter, i) => letter.toggleAttribute("data-typed", i < typed.length));
  }
}
