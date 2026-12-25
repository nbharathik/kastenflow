// What can be pressed in the window now: found from the page itself, so a
// view has nothing to do to have its letters.

import { MOST } from "./names";
import { areaOf, shared, type Box, type Spot } from "./boxes";

/** What a key or a click does something to. */
const PRESSABLE = [
  "a[href]",
  "button",
  'input:not([type="hidden"])',
  "select",
  "textarea",
  "summary",
  ...["button", "link", "tab", "menuitem", "menuitemcheckbox", "menuitemradio", "option", "checkbox", "switch", "radio", "treeitem", "slider", "combobox", "textbox"].map((role) => `[role="${role}"]`),
  '[role="row"][data-row]',
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]:not([tabindex="-1"])',
].join(",");

/** What opens over the window and has the keys until it is closed. */
const LAYERS = '[aria-modal="true"], [role="menu"], .kasten-popup, .ks-popover';
/** Over every layer. */
const ALWAYS = ".kasten-toasts";
const NOT = '[inert], [aria-hidden="true"], .kasten-letters';
/** What only holds things that take the keys: pressing it does nothing of its own. */
const HOLDERS = '[role="grid"], [role="listbox"], [role="list"], [role="tablist"], [role="toolbar"], [role="tabpanel"], [role="separator"], [role="menu"], [role="menubar"], [role="radiogroup"], [role="tree"], [role="group"], [role="region"], [role="dialog"]';
/** The parts of the window, each with letters that start alike. */
const PARTS = "aside, nav, header, footer, .kasten-pane, .ui-panebar, .ks-toolbar, .ks-panel, [role='tablist'], [role='toolbar'], [role='complementary'], [role='navigation'], main";

/** The smallest side of something that can be seen. */
const SEEN = 4;
/** A thing's words are read from this many pieces of text at most. */
const MOST_TEXTS = 6;

export interface Found extends Spot {
  el: HTMLElement;
  /** The part of the window it is in. */
  part: Element | null;
}

export const isEditor = (el: Element): boolean => el.matches('[contenteditable]:not([contenteditable="false"])');
export const isField = (el: Element): boolean => el.matches('textarea, input:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"], [type="reset"], [type="file"], [type="image"], [type="range"], [type="color"])');

/** The layer that has the keys now: the one opened last. Null is the window itself. */
export function topLayer(root: ParentNode = document): HTMLElement | null {
  const open = [...root.querySelectorAll<HTMLElement>(LAYERS)].filter((el) => !el.closest(NOT) && el.getClientRects().length > 0);
  // A menu's box and the menu in it are one: the outer. A menu opened from a row of another is not in it on the page.
  return open.filter((el) => !open.some((other) => other !== el && other.contains(el) && !other.matches('[aria-modal="true"]'))).at(-1) ?? null;
}

/** How much of each element can be seen, what scrolls around it taken into account. Each box is asked for once. */
function clipper(room: Box): (el: Element | null) => Box | null {
  const known = new Map<Element, Box | null>();
  const clip = (el: Element | null): Box | null => {
    if (!el || el === document.body || el === document.documentElement) return room;
    const was = known.get(el);
    if (was !== undefined) return was;
    const style = getComputedStyle(el);
    const around = style.position === "fixed" ? room : clip(el.parentElement);
    const mine = around && `${style.overflowX}${style.overflowY}`.replaceAll("visible", "") ? shared(around, el.getBoundingClientRect()) : around;
    known.set(el, mine);
    return mine;
  };
  return clip;
}

/** The box a thing is seen by. A checkbox drawn by its label is the label's. */
function boxOf(el: HTMLElement): Box {
  const box = el.getBoundingClientRect();
  if (box.width > SEEN && box.height > SEEN) return box;
  const label = el instanceof HTMLInputElement ? (el.labels?.[0] ?? el.nextElementSibling) : null;
  return label?.getBoundingClientRect() ?? box;
}

/** Whether a press at `box` would reach `el`: nothing else lies over it. */
function reached(el: HTMLElement, box: Box): boolean {
  const x = (box.left + box.right) / 2;
  const y = (box.top + box.bottom) / 2;
  const near = Math.min(6, (box.right - box.left) / 4);
  const down = Math.min(6, (box.bottom - box.top) / 4);
  const points = [[x, y], [box.left + near, y], [box.right - near, y], [box.left + near, box.top + down], [box.right - near, box.bottom - down]] as const;
  return points.some(([px, py]) => {
    const hit = document.elementFromPoint(px, py);
    // What shows only under the pointer lets a press through to what holds it.
    return hit !== null && (el.contains(hit) || hit.contains(el) || (el instanceof HTMLInputElement && [...(el.labels ?? [])].some((label) => label.contains(hit))));
  });
}

/** Whether a piece of text is there to be read: an emoji is a picture, and some text is for screen readers alone. */
const read = (node: Node): boolean => /[\p{L}\p{N}]/u.test(node.nodeValue ?? "") && !node.parentElement?.closest(".sr-only");

/** This many pieces of text around a thing are looked at, this many levels up. */
const AROUND_TEXTS = 24;
const AROUND_LEVELS = 3;

/** The words beside a thing that are not its own, so that its letters leave them alone too. Each piece of text is measured once. */
function besides(): (el: HTMLElement) => Box[] {
  const known = new Map<Node, Box[]>();
  const range = document.createRange();
  const rectsOf = (node: Node): Box[] => {
    const was = known.get(node);
    if (was) return was;
    range.selectNodeContents(node);
    const rects = [...range.getClientRects()];
    known.set(node, rects);
    return rects;
  };
  const inside = new Map<Element, Node[] | null>();
  /** The pieces of text in `at`, or null when there are too many for them to be beside anything. */
  const textsOf = (at: Element): Node[] | null => {
    const was = inside.get(at);
    if (was !== undefined) return was;
    const texts = document.createTreeWalker(at, NodeFilter.SHOW_TEXT);
    const nodes: Node[] = [];
    for (let node = texts.nextNode(); node && nodes.length <= AROUND_TEXTS; node = texts.nextNode()) if (read(node)) nodes.push(node);
    const few = nodes.length > AROUND_TEXTS ? null : nodes;
    inside.set(at, few);
    return few;
  };
  return (el) => {
    let nodes: Node[] = [];
    let at = el.parentElement;
    for (let level = 0; at && level < AROUND_LEVELS; level += 1, at = at.parentElement) {
      const around = textsOf(at);
      if (!around) break;
      nodes = around;
    }
    return nodes.filter((node) => !el.contains(node)).flatMap(rectsOf);
  };
}

/** The words of a thing: the rectangles of its text, else of its picture. */
function wordsOf(el: HTMLElement, box: Box): Box[] {
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
    if (el.matches('[type="checkbox"], [type="radio"]')) return [box];
    // What is written starts at the left; its end is free, or nearly.
    return [{ ...box, right: box.left + (box.right - box.left) * 0.7 }];
  }
  const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const out: Box[] = [];
  for (let node = texts.nextNode(); node && out.length < MOST_TEXTS; node = texts.nextNode()) {
    if (!read(node)) continue;
    range.selectNodeContents(node);
    for (const rect of range.getClientRects()) {
      const seen = shared(rect, box);
      if (seen) out.push(seen);
    }
  }
  if (out.length > 0) return out;
  const picture = el.querySelector("svg, img, canvas")?.getBoundingClientRect();
  return [(picture && shared(picture, box)) ?? box];
}

const off = (el: HTMLElement): boolean => el.matches(':disabled, [aria-disabled="true"], [aria-readonly="true"][role="option"]') || el.closest(NOT) !== null;

/** Whether `outer` is only the frame of the one thing in it: the two are one press. */
function isFrame(outer: Found, inner: readonly Found[]): boolean {
  if (inner.length === 0) return false;
  if (outer.el.matches(HOLDERS)) return true;
  if (inner.length > 1 || outer.el.matches("a[href], button, input, select, textarea, summary") || isEditor(outer.el)) return false;
  return areaOf(inner[0]!.box) >= areaOf(outer.box) * 0.6;
}

/** Everything that can be pressed, part by part and in each part as it is read. */
export function findPressable(room: Box = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight }): Found[] {
  const layer = topLayer();
  const roots: ParentNode[] = layer ? [layer, ...document.querySelectorAll(ALWAYS)] : [document];
  const clip = clipper(room);
  const found: Found[] = [];
  for (const el of roots.flatMap((root) => [...root.querySelectorAll<HTMLElement>(PRESSABLE)])) {
    // Where it is comes first: on a long page nearly all of it is out of view.
    const whole = boxOf(el);
    if (whole.right <= room.left || whole.bottom <= room.top || whole.left >= room.right || whole.top >= room.bottom) continue;
    if (off(el)) continue;
    // An editor in an editor is the same text.
    if (isEditor(el) && el.parentElement?.isContentEditable) continue;
    const around = clip(el.parentElement);
    const box = (around && shared(whole, around)) ?? (layer ? shared(whole, room) : null);
    if (!box || box.right - box.left < SEEN || box.bottom - box.top < SEEN) continue;
    // The box to pick a row, before any is picked, is on every row: Ctrl+Space does it, and once one is picked they all have letters.
    const pick = el.closest("[data-pick]");
    if (pick && [pick, el].some((one) => getComputedStyle(one).opacity === "0")) continue;
    if (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true })) continue;
    if (!reached(el, box)) continue;
    found.push({ el, box, words: [], beside: [], part: el.closest(PARTS) });
  }
  const inside = new Map<Found, Found[]>();
  const stack: Found[] = [];
  // In the order of the page: what holds a thing is on the stack when the thing comes.
  for (const one of found) {
    while (stack.length > 0 && !stack.at(-1)!.el.contains(one.el)) stack.pop();
    for (const outer of stack) inside.set(outer, [...(inside.get(outer) ?? []), one]);
    stack.push(one);
  }
  const kept = found.filter((one) => !one.el.matches('[role="separator"]') && !isFrame(one, inside.get(one) ?? []));
  const parts = [...new Set(kept.map((one) => one.part))];
  const beside = besides();
  return parts
    .flatMap((part) => kept.filter((one) => one.part === part))
    .slice(0, MOST)
    .map((one) => ({ ...one, words: wordsOf(one.el, one.box), beside: beside(one.el) }));
}

/** How many things each part has, in the order they come. */
export function sizesOf(found: readonly Found[]): number[] {
  const sizes = new Map<Element | null, number>();
  for (const { part } of found) sizes.set(part, (sizes.get(part) ?? 0) + 1);
  return [...sizes.values()];
}
