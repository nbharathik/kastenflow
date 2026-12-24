// Keys inside a menu: the arrows move between its items, wrapping round,
// Home and End go to the first and the last, and a letter goes to the next
// item that starts with it. Shared by every menu that takes focus, so they
// all answer the same keys.

/** The menu's items that can take focus, in order. Those of a submenu open inside it (`data-menu-sub`) are its own, not the menu's. */
export function menuItems(menu: HTMLElement | null): HTMLElement[] {
  if (!menu) return [];
  const own = menu.hasAttribute("data-menu-sub") ? menu : null;
  // Custom content (`data-menu-focus`) offers its buttons, and the one checked choice of a radio group.
  const focusable = '[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [data-menu-focus] button:not([role="radio"]), [data-menu-focus] [role="radio"][tabindex="0"]';
  return [...menu.querySelectorAll<HTMLElement>(focusable)].filter(
    (item) => !item.hasAttribute("disabled") && item.getAttribute("aria-disabled") !== "true" && item.closest("[data-menu-sub]") === own,
  );
}

/** Moves focus for an arrow, Home or End key; returns whether the key was one. */
export function moveInMenu(event: { key: string; defaultPrevented?: boolean; preventDefault(): void }, menu: HTMLElement | null): boolean {
  // A control inside the menu (a radio group) already used this key.
  if (event.defaultPrevented) return false;
  const items = menuItems(menu);
  if (items.length === 0) return false;
  const at = items.indexOf(document.activeElement as HTMLElement);
  let next: number;
  if (event.key === "ArrowDown") next = at < 0 ? 0 : (at + 1) % items.length;
  else if (event.key === "ArrowUp") next = at < 0 ? items.length - 1 : (at - 1 + items.length) % items.length;
  else if (event.key === "Home") next = 0;
  else if (event.key === "End") next = items.length - 1;
  else return false;
  event.preventDefault();
  items[next]!.focus();
  return true;
}

/** Letters typed closer together than this are one word. */
const WORD_MS = 700;
let typed = { word: "", at: 0 };

/** What an item is called: its text, without the shortcut at its right. */
const nameOf = (item: HTMLElement) => (item.querySelector("[data-menu-label]") ?? item).textContent?.trim().toLowerCase() ?? "";

/** Which item typing goes to: the next one after `at` that starts with `word`; the same letter again goes on to the
 * one after, and a longer word may stay where it is. -1 when none does. */
export function itemTyped(names: readonly string[], at: number, word: string): number {
  const same = [...word].every((c) => c === word[0]);
  const wanted = same ? word[0]! : word;
  const from = same ? at + 1 : Math.max(at, 0);
  for (let i = 0; i < names.length; i++) {
    const to = (from + i) % names.length;
    if (names[to]!.startsWith(wanted)) return to;
  }
  return -1;
}

/** Goes to the item that starts with what is typed; returns whether the key was a letter for the menu. */
export function typeInMenu(
  event: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; target: EventTarget | null; timeStamp: number; defaultPrevented?: boolean; preventDefault(): void },
  menu: HTMLElement | null,
): boolean {
  if (event.defaultPrevented || event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) return false;
  const going = event.timeStamp - typed.at < WORD_MS && typed.word !== "";
  // Space presses the item, unless it is in the middle of a word.
  if (event.key === " " && !going) return false;
  const target = event.target as HTMLElement | null;
  if (target?.isContentEditable || target?.matches?.("input, textarea, select")) return false;
  const items = menuItems(menu);
  if (items.length === 0) return false;
  const letter = event.key.toLowerCase();
  const go = (word: string) => {
    typed = { word, at: event.timeStamp };
    return itemTyped(items.map(nameOf), items.indexOf(document.activeElement as HTMLElement), word);
  };
  let to = go((going ? typed.word : "") + letter);
  // Two letters in a row that are no word together are two letters.
  if (to < 0 && going && letter !== " ") to = go(letter);
  event.preventDefault();
  if (to >= 0) items[to]!.focus();
  return true;
}
