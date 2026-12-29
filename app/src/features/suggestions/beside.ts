// What stands beside a change in the page: Keep, Undo and a way to ask for it
// otherwise. Drawn as plain elements, since the editor puts them in the page
// (changes/draw.ts). The keys are the bar's (use-suggestions.ts).

import { el } from "../pages/editor/ui/dom";

/** What can be done with a change; `chosen` marks what the person decided while the page is still being written. */
export type Choice = "keep" | "undo";

export interface Beside {
  /** What the change is, for someone who hears it: "Change by Claude Code". */
  name: string;
  /** The agent's name, shown where more than one suggests something. */
  by?: string;
  chosen?: Choice;
  choose(choice: Choice): void;
  /** Opens the field for a wish; left out where nobody is there to ask. */
  wish?(anchor: HTMLElement): void;
}

export function besideChange({ name, by, chosen, choose, wish }: Beside): HTMLElement {
  const box = el("div", "sg-beside");
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", name);
  if (chosen) markChosen(box, chosen);
  if (by) box.append(el("span", "sg-by", { textContent: by }));
  box.append(labelled("Keep", "sg-keep", "K", () => choose("keep")), labelled("Undo", "sg-undo", "U", () => choose("undo")));
  if (wish) box.append(labelled("Change this…", "sg-wish", null, wish));
  return box;
}

function labelled(text: string, className: string, key: string | null, run: (at: HTMLElement) => void): HTMLElement {
  const button = el("button", className, { type: "button", textContent: text });
  if (key) button.setAttribute("aria-keyshortcuts", key);
  // The caret stays in the text for who clicks.
  button.addEventListener("mousedown", (event) => event.preventDefault());
  button.addEventListener("click", () => run(button));
  return button;
}

/** Shows in the same frame what was chosen; null lets it be chosen again. */
export function markChosen(box: HTMLElement, choice: Choice | null): void {
  if (choice) box.dataset.chosen = choice;
  else delete box.dataset.chosen;
}
