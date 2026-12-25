// The window's side of "G, then a letter" (go-keys.ts). G alone is free only
// outside a text, a menu and a dialog; the letter after it is heard before
// any list or view, so G T goes to Tasks and tags nothing.

import { modalOpen, typingIn } from "../../lib/keys";
import { say } from "../../lib/say";
import { goCommand } from "./go-keys";

/** How long the second key may take. */
export const GO_WAIT_MS = 2500;
/** Whoever knows the letters is faster than this and never sees the hint. */
const HINT_MS = 450;

/** Places with letters of their own: menus and popups, and editors where G does something or a letter starts a text. */
const OWN_LETTERS = '[role="menu"], [role="dialog"], .kasten-popup, .kasten-board, .ks-editor, .kasten-graph input';

const plain = (event: KeyboardEvent) => !event.ctrlKey && !event.metaKey && !event.altKey;

/** The Latin letter of a key, also where the keyboard types another alphabet. */
function letterOf(event: KeyboardEvent): string | null {
  if (/^[a-z]$/i.test(event.key)) return event.key.toUpperCase();
  return event.key.length === 1 && event.key > "\u007f" ? (/^Key([A-Z])$/.exec(event.code ?? "")?.[1] ?? null) : null;
}

/** Whether this press starts it. */
export function startsGoing(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.isComposing || event.repeat || event.shiftKey || !plain(event) || letterOf(event) !== "G") return false;
  const el = event.target instanceof Element ? event.target : null;
  return !typingIn(el) && !el?.closest(OWN_LETTERS) && !modalOpen();
}

let stop: (() => void) | null = null;

/** Waits for the letter after G and runs its command. Any other key, a click or the time ends it. */
export function waitForLetter(run: (command: string) => void): void {
  stop?.();
  let hide: (() => void) | null = null;
  let over = false;
  const end = () => {
    over = true;
    clearTimeout(late);
    clearTimeout(slow);
    hide?.();
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("pointerdown", end, true);
    window.removeEventListener("blur", end);
    stop = null;
  };
  const onKey = (event: KeyboardEvent) => {
    if (["Shift", "Control", "Alt", "Meta", "CapsLock"].includes(event.key)) return;
    // The G that started it, still held.
    if (event.repeat) return swallow(event);
    end();
    // A command's own key, and a key that is no letter, do what they always do; Escape only ends this.
    const letter = plain(event) ? letterOf(event) : null;
    if (event.key === "Escape") return swallow(event);
    // The focus went into a field meanwhile: what is typed belongs there.
    if (!letter || typingIn(event.target)) return;
    // A letter that leads nowhere does nothing at all: a slip must not tag or move a row.
    swallow(event);
    const command = goCommand(letter);
    if (command) run(command);
    else say(`G ${letter} goes nowhere`);
  };
  const late = setTimeout(end, GO_WAIT_MS);
  const slow = setTimeout(() => {
    say("Go to: press the letter of a view", { about: "go" });
    void import("./go-hint").then(({ showGoHint }) => {
      if (!over) hide = showGoHint();
    });
  }, HINT_MS);
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("pointerdown", end, true);
  window.addEventListener("blur", end);
  stop = end;
}

function swallow(event: KeyboardEvent): void {
  event.preventDefault();
  event.stopImmediatePropagation();
}
