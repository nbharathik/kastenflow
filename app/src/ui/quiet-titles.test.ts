// The browser's own boxes in the presenter's window: none over what can be read.

import { afterEach, expect, it } from "vitest";

import { quietTitles } from "./quiet-titles";

let stop = () => {};
afterEach(() => {
  stop();
  document.body.innerHTML = "";
});

const over = (el: Element) => el.dispatchEvent(new Event("pointerover", { bubbles: true }));

it("takes the title off while the pointer is on a button whose words can be read, and gives it back", () => {
  document.body.innerHTML = `<button id="end" title="End the show (Esc twice)">End</button><p id="away">Notes</p>`;
  stop = quietTitles();
  const [end, away] = ["end", "away"].map((id) => document.getElementById(id)!) as [HTMLElement, HTMLElement];
  over(end);
  expect(end.hasAttribute("title")).toBe(false);
  over(away);
  expect(end.getAttribute("title")).toBe("End the show (Esc twice)");
});

it("leaves the title of an icon that does not explain itself", () => {
  document.body.innerHTML = `<button aria-label="Show beside the slide" title="Show beside the slide"><svg data-icon="monitor-play"></svg></button>`;
  stop = quietTitles();
  const button = document.querySelector("button")!;
  over(button.firstElementChild!);
  expect(button.getAttribute("title")).toBe("Show beside the slide");
});

it("keeps a title the control was given meanwhile", () => {
  document.body.innerHTML = `<button title="Black screen (B)">Black</button><p>Notes</p>`;
  stop = quietTitles();
  const button = document.querySelector("button")!;
  over(button);
  button.title = "Show the slide again (B)";
  over(document.querySelector("p")!);
  expect(button.title).toBe("Show the slide again (B)");
});
