// The views under the introduction: a row of tabs above a window. The page and its Markdown file are live from the start; the whiteboard,
// the history and the chat start the first time they are opened; the others are pictures of the app. A view changes only when somebody
// picks one, and the page scrolls past it like past anything else.

import filesDemo from "./demo-files.js";
import { setupHeroExamples } from "./hero-examples.js";

const LIVE = {
  board: () => import("./demo-board.js"),
  history: () => import("./demo-history.js"),
  ai: () => import("./demo-ai.js"),
};

/** `load(name)` fetches a live view's script. */
export function setupHero(root = document.querySelector("[data-hero]"), { load = (name) => LIVE[name]() } = {}) {
  if (!root) return;
  const row = root.querySelector(".tabs");
  const tabs = [...row.querySelectorAll('[role="tab"]')];
  const panels = tabs.map((tab) => root.querySelector(`#${tab.getAttribute("aria-controls")}`));
  const started = new Set();
  let current = 0;

  function start(index) {
    const name = tabs[index].id.replace(/^tab-/, "");
    const el = panels[index].querySelector("[data-demo]");
    if (!(name in LIVE) || !el || started.has(name)) return;
    started.add(name);
    load(name)
      .then((demo) => demo.default(el))
      .catch(() => started.delete(name));
  }

  /** Keeps the view in use in sight where the row scrolls sideways. */
  function centre(tab) {
    if (row.scrollWidth <= row.clientWidth) return;
    const at = tab.getBoundingClientRect().left - row.getBoundingClientRect().left + row.scrollLeft;
    row.scrollTo({ left: at - (row.clientWidth - tab.offsetWidth) / 2 });
  }

  function show(index, focus = false) {
    current = index;
    tabs.forEach((tab, i) => {
      const on = i === index;
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
      panels[i].classList.toggle("is-active", on);
      panels[i].toggleAttribute("inert", !on);
    });
    if (focus) tabs[index].focus();
    centre(tabs[index]);
    start(index);
  }

  tabs.forEach((tab, i) => tab.addEventListener("click", () => show(i)));
  row.addEventListener("keydown", (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    let next;
    if (step) next = (current + step + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    show(next, true);
  });

  const pages = root.querySelector("#view-pages");
  const demo = filesDemo(pages.querySelector("[data-demo]"));
  setupHeroExamples(pages, demo);
  show(0);
  return { show, demo };
}
