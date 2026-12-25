// The show's toolbar at the bottom left: the mouse's way to the keys, and the menu of the displays the show may be on. Each button runs
// what its key runs. The app's show has one; the exported page has none, and carries this file only because chrome.js names it.

import { make } from "./dom.js";

/**
 * @param {HTMLElement} host where to put it
 * @param {[id: string, glyph: string, label: string, key: string, run: () => void][]} tools its buttons; the one called `screen` opens the menu of the displays
 * @param {{ list(): Promise<{label: string, primary?: boolean, current?: boolean}[]>, swap(): void, moveTo(label: string): void, identify?(): void }} [screens]
 * @param {(id: string) => SVGElement | null} [icon] the drawing of a button; its sign is shown where there is none
 * @returns {{ press(id: string, on: boolean): void, closeMenu(): boolean, destroy(): void }} `closeMenu` says whether the menu was open
 */
export function attachToolbar(host, tools, screens, icon) {
  const doc = host.ownerDocument;
  const win = doc.defaultView;
  const bar = make(doc, "div", "ks-show-toolbar");
  let menu = null;
  let gone = false;

  const closeMenu = () => {
    if (menu === null) return false;
    menu.remove();
    menu = null;
    bar.removeAttribute("data-open");
    return true;
  };
  // A press anywhere but in the toolbar puts the menu away.
  const outside = (event) => {
    if (!bar.contains(event.target)) closeMenu();
  };

  const row = (text, run, checked) => {
    const item = make(doc, "button", "ks-show-menu-item", text);
    item.type = "button";
    item.tabIndex = -1;
    item.setAttribute("role", checked === undefined ? "menuitem" : "menuitemradio");
    if (checked !== undefined) item.setAttribute("aria-checked", String(checked));
    item.addEventListener("mousedown", (event) => event.preventDefault());
    item.addEventListener("click", (event) => {
      event.stopPropagation();
      closeMenu();
      run();
    });
    return item;
  };
  const openMenu = async () => {
    if (closeMenu() || !screens) return;
    const shown = await Promise.resolve(screens.list()).catch(() => []);
    // The list may arrive after the menu was opened another way, or after the toolbar was taken away.
    if (menu !== null || gone) return;
    menu = make(doc, "div", "ks-show-menu");
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", "Screen to show on");
    if (shown.length < 2) menu.append(make(doc, "p", "ks-show-menu-note", "There is only one screen."));
    else {
      menu.append(row("Swap screens", () => screens.swap()));
      shown.forEach((s, i) => menu.append(row(`${i + 1}. ${s.label}${s.primary ? " (main)" : ""}`, () => screens.moveTo(s.label), Boolean(s.current))));
      if (screens.identify) menu.append(row("Identify screens", () => screens.identify()));
    }
    bar.setAttribute("data-open", "");
    bar.append(menu);
  };

  bar.setAttribute("role", "toolbar");
  bar.setAttribute("aria-label", "Slide show tools");
  for (const [id, glyph, label, key, run] of tools) {
    const drawing = icon?.(id);
    const button = make(doc, "button", "ks-show-tool", drawing ? undefined : glyph);
    if (drawing) button.append(drawing);
    button.type = "button";
    // Keys already do all of this; a focused button would also act on Space and Enter, which belong to the show.
    button.tabIndex = -1;
    button.dataset.tool = id;
    button.setAttribute("aria-label", label);
    button.title = key ? `${label} (${key})` : label;
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      if (id === "screen") void openMenu();
      else run();
    });
    bar.append(button);
  }
  host.append(bar);
  win.addEventListener("pointerdown", outside, true);

  return {
    press: (id, on) => void bar.querySelector(`[data-tool="${id}"]`)?.setAttribute("aria-pressed", String(on)),
    closeMenu,
    destroy() {
      gone = true;
      menu = null;
      win.removeEventListener("pointerdown", outside, true);
      bar.remove();
    },
  };
}
