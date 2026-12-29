// "Another page…" in the popup: the list of places names the pages changed
// last, and this field finds any other by words of its title.

import { h } from "./dom.js";
import type { Targets } from "./model.js";
import { words } from "./popup-env.js";

type Page = Targets["pages"][number];

/** How long typing rests before KastenFlow is asked. */
const REST_MS = 200;

/** Whether `page` is one that `typed` asks for. (A KastenFlow from before searching names the pages changed last whatever is asked.) */
const fits = ({ path, title }: Page, typed: string): boolean => {
  const name = title.toLowerCase();
  return path === typed || typed.toLowerCase().split(/\s+/).every((word) => name.includes(word));
};

export const findPages = async (ask: (page: string) => Promise<Targets>, typed: string): Promise<Page[]> => (await ask(typed)).pages.filter((page) => fits(page, typed));

/** The field and what it found. `pick` takes the page that was chosen. */
export function pageFinder(ask: (page: string) => Promise<Targets>, pick: (page: Page) => void): { element: HTMLElement; field: HTMLInputElement } {
  const said = h("p", { class: "hint", role: "status", hidden: true });
  const list = h("ul", { class: "found", "aria-label": "Pages found", hidden: true });
  const field = h("input", { id: "find", name: "find", autocomplete: "off", spellcheck: "false", placeholder: "Words of its title" });
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** The words the list is for: an answer to earlier ones comes too late. */
  let wanted = "";
  const show = (pages: Page[], text: string) => {
    list.replaceChildren(...pages.map((page) => h("li", {}, h("button", { type: "button", title: page.path, onclick: () => pick(page) }, page.title || page.path))));
    list.hidden = pages.length === 0;
    said.textContent = text;
    said.hidden = !text;
  };
  const search = async () => {
    const typed = wanted;
    try {
      const pages = await findPages(ask, typed);
      if (typed === wanted) show(pages, pages.length > 0 ? "" : "No page has these words in its title.");
    } catch (error) {
      if (typed === wanted) show([], words(error));
    }
  };
  field.addEventListener("input", () => {
    clearTimeout(timer);
    wanted = field.value.trim();
    if (!wanted) return show([], "");
    timer = setTimeout(() => void search(), REST_MS);
  });
  const buttons = () => [...list.querySelectorAll("button")];
  const element = h("div", { class: "fields" }, h("label", { for: "find" }, "Find a page"), field, said, list);
  // Down goes into the list and Up comes back; Enter takes the first, and does not send the form.
  element.addEventListener("keydown", (event) => {
    const all = buttons();
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next = at + (event.key === "ArrowDown" ? 1 : -1);
      (next < 0 ? field : all[Math.min(next, all.length - 1)])?.focus();
    } else if (event.key === "Enter" && at < 0) {
      event.preventDefault();
      all[0]?.click();
    }
  });
  return { element, field };
}
