// What a control says as the pointer rests on it. As a rule nothing, so that
// nothing pops up while somebody works: not what can be read already, and not
// what an icon everybody knows is for. What is left: a name in full where
// there was no room for it, the name and the keys of an icon that does not
// explain itself, and what is said nowhere else, such as what is wrong with a
// thing (`data-tip`) or why it cannot be done just now.
//
// The words come from each control's `title`.

/** Brackets at the end of a title that hold keys rather than words. */
const KEYS = /^(?:\S{1,3}|.*(?:Ctrl|Shift|Alt|Cmd|Option|⌘|⌥|⇧|Esc|Enter|Tab|Space|scroll|\+).*|[A-Z] then [A-Z])$/;

/** What a tip shows: words, and the keys that do the same. */
export interface Said {
  text: string;
  keys?: string;
}

/** A title's words, and the shortcut in brackets it ends with, if any. */
export function splitTip(title: string): Said {
  const found = /^(.*\S)\s+\(([^()]{1,32})\)$/.exec(title.trim());
  if (!found || !KEYS.test(found[2]!)) return { text: title.trim() };
  return { text: found[1]!, keys: found[2]! };
}

/** Icons that say by themselves what they do, by their names in the app's set (icons.ts) and in the slide editor's. */
const CLEAR = new Set(
  `close x back arrow-left forward more ellipsis more-vertical chevron chevron-left chevron-right chevron-down chevron-up chevrons-up-down fold plus minus
  search settings split peek-side peek-center peek-close expand shrink maximize minimize sidebar panel panel-left panel-right home compose edit trash
  undo undo-2 redo redo-2 copy scissors clipboard-paste download file-down upload print printer send play pause stop star pin zoom-in zoom-out
  external external-link arrow-up-right attach filter sort list dashboard table kanban timeline gallery cards calendar calendar-days grip grip-vertical
  bold italic underline strikethrough text-align-start text-align-center text-align-end text-align-justify list-ordered image move`.split(/\s+/),
);

/** A control that shows its state or itself: a box to tick, a switch, an edge to drag. */
const SHOWS_ITSELF = "[role='checkbox'], [role='switch'], [role='separator'], input[type='checkbox'], input[type='radio']";
/** One of several things to pick, each of them its own picture: a colour, an emoji, a shape. */
const PICTURE = "[role='option'], [role='radio'], [role='menuitemradio'], [role='gridcell']";

/** A name has letters in it: a number, an emoji or a key does not say what a control is. */
const NAME = /\p{L}{2}/u;

const spaced = (words: string) => words.replace(/\s+/g, " ").trim();

/** Signs that are typed rather than drawn, and as well known as the icons. */
const SIGNS = new Set(["×", "…", "+", "−"]);

/** Whether the words in it can be seen. */
const inSight = (el: Element) => !el.matches(".sr-only, select, svg") && (el.checkVisibility?.({ visibilityProperty: true }) ?? true);

/** The words a control shows, without those only a screen reader gets. */
function shownWords(el: Element): string {
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return el.value || el.placeholder;
  if (el instanceof HTMLSelectElement) return el.selectedOptions[0]?.textContent ?? "";
  return [...el.childNodes].map((node) => (node instanceof Text ? node.data : node instanceof Element && inSight(node) ? ` ${shownWords(node)} ` : "")).join("");
}

/** Less than a line of any text: a letter that reaches out of its line cuts nothing. */
const SPILL = 10;

/** Whether a part shows only the first lines of its words, as a card does with a long name. */
export const cutAfterLines = (part: Element): boolean => part.scrollHeight > part.clientHeight + SPILL && !["", "none"].includes(getComputedStyle(part).webkitLineClamp ?? "");

/** The part of a control that has no room for its name. */
function cutPart(el: HTMLElement): HTMLElement | undefined {
  return [el, ...el.querySelectorAll<HTMLElement>("*")].find(
    (part) =>
      ((part.scrollWidth > part.clientWidth + 1 && getComputedStyle(part).overflowX !== "visible") || cutAfterLines(part)) && !part.closest(".sr-only") && NAME.test(shownWords(part)),
  );
}

/** What stands in a part in full; several things beside each other (chips) as a list. */
function inFull(part: HTMLElement): string {
  const things = [...part.children].map((child) => spaced(shownWords(child))).filter(Boolean);
  const alone = [...part.childNodes].every((node) => !(node instanceof Text) || node.data.trim() === "");
  return alone && things.length > 1 ? things.join(", ") : spaced(shownWords(part));
}

/** What the tip of a control says, or null where there is nothing to say. */
export function tipOf(el: HTMLElement, title: string): Said | null {
  const said = splitTip(title.split("\n", 1)[0]!);
  if (!said.text) return null;
  if (el.dataset.tip !== undefined) return said;
  // Its menu is open, and says it all.
  if (el.getAttribute("aria-expanded") === "true" && el.hasAttribute("aria-haspopup")) return null;
  const words = spaced(shownWords(el));
  const named = spaced(el.getAttribute("aria-label") ?? words);
  // Why it is off, where that is said and not only its name.
  if (el.matches(":disabled, [aria-disabled='true']") && said.text !== named && !words.includes(said.text)) return said;
  if (NAME.test(words)) {
    const part = cutPart(el);
    if (part) return { text: inFull(part) };
    // Cut by hand: "A long na…".
    return words.endsWith("…") && said.text.startsWith(words.slice(0, -1)) && said.text !== words ? { text: said.text } : null;
  }
  const icon = el.querySelector<SVGElement>("svg[data-icon]")?.dataset.icon;
  if (icon ? CLEAR.has(icon) : SIGNS.has(words) || el.matches(PICTURE)) return null;
  return el.matches(SHOWS_ITSELF) ? null : said;
}
