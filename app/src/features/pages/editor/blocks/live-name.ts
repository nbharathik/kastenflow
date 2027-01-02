// The line over what is live in a page and as high as what it holds: a
// database, a project's view. Its name is the one button in it, and opens the
// whole. The rest of the line is the page's: a press there picks the block.

import "./live-embed.css";

import { glyphElement } from "../../../../ui/icon-dom";
import { el } from "../ui/dom";

export class LiveName {
  readonly dom = el("span", "kasten-embed-head");
  private readonly button = el("button", "kasten-live-name", { type: "button" });
  private readonly icon = el("span", "kasten-embed-icon");
  private readonly title = el("span", "kasten-embed-title");

  /** `open` opens the whole of it, with Ctrl or the middle button in a new tab. */
  constructor(open: (how: "here" | "tab") => void) {
    this.button.append(this.icon, this.title, glyphElement("icon:arrow-up-right", 14));
    this.button.addEventListener("mousedown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.button !== 2) open(event.ctrlKey || event.metaKey || event.button === 1 ? "tab" : "here");
    });
    // The keyboard presses the button: Enter and Space arrive as a click that no mouse press came before.
    this.button.addEventListener("click", (event) => {
      if (event.detail === 0) open(event.ctrlKey || event.metaKey ? "tab" : "here");
    });
    this.dom.append(this.button);
  }

  /** `says` is the button's name for screen readers, with the words in it. Without it there is nothing to open. */
  show(icon: string, words: string, says: string | null): void {
    this.icon.replaceChildren(glyphElement(icon, 16));
    this.title.textContent = words;
    this.button.disabled = says === null;
    this.button.setAttribute("aria-label", says ?? words);
  }

  /** Whether an event belongs to the button, so the page leaves it alone. */
  owns(target: EventTarget | null): boolean {
    return target instanceof Node && !this.button.disabled && this.button.contains(target);
  }
}
