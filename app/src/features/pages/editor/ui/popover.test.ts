import { afterEach, describe, expect, it, vi } from "vitest";

import { Popover, type MenuSection } from "./popover";

const anchor = () => ({ left: 10, top: 10, right: 20, bottom: 20 });
const rows = () => [...document.querySelectorAll<HTMLElement>(".kasten-menu-item")].map((r) => r.dataset.key);
const selected = () => document.querySelector<HTMLElement>(".kasten-menu-item.is-selected")?.dataset.key;
const key = (k: string, init: KeyboardEventInit = {}) =>
  window.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init }));

let open: Popover | null = null;
afterEach(() => open?.close());

function menu(picked: string[]): MenuSection[] {
  const item = (k: string) => ({ key: k, label: k, onPick: () => void picked.push(k) });
  return [
    { title: "One", items: [item("a"), item("b")] },
    { items: [{ key: "more", label: "More", submenu: () => [{ items: [item("deep")] }] }, { ...item("del"), keys: ["Delete"] }] },
  ];
}

describe("popover menus", () => {
  it("move with the arrow keys, wrapping around, and pick with Enter", () => {
    const picked: string[] = [];
    open = new Popover(menu(picked), { anchor, ownKeys: true });
    expect(rows()).toEqual(["a", "b", "more", "del"]);
    expect(selected()).toBe("a");
    key("ArrowUp");
    expect(selected()).toBe("del");
    key("ArrowDown");
    key("ArrowDown");
    key("Enter");
    expect(picked).toEqual(["b"]);
    expect(open.isOpen).toBe(false);
  });

  it("open submenus to the side and pick inside them", () => {
    const picked: string[] = [];
    open = new Popover(menu(picked), { anchor, ownKeys: true });
    key("ArrowDown");
    key("ArrowDown");
    key("ArrowRight");
    expect(rows()).toContain("deep");
    key("ArrowLeft");
    expect(rows()).not.toContain("deep");
    key("Enter");
    key("Enter");
    expect(picked).toEqual(["deep"]);
  });

  it("pick items by their own keys and keep typing away from the page", () => {
    const picked: string[] = [];
    const typed = vi.fn();
    document.addEventListener("keydown", typed);
    open = new Popover(menu(picked), { anchor, ownKeys: true });
    key("x");
    key("Delete");
    document.removeEventListener("keydown", typed);
    expect(typed).not.toHaveBeenCalled();
    expect(picked).toEqual(["del"]);
  });

  it("match a key with Alt or Shift in it exactly, so Ctrl+Alt+T groups into a toggle and Ctrl+D is not Ctrl+Alt+D", () => {
    const picked: string[] = [];
    const item = (k: string, keys: string[]) => ({ key: k, label: k, keys, onPick: () => void picked.push(k) });
    open = new Popover([{ items: [item("group", ["Mod-Alt-t"]), item("copy", ["Mod-d"]), item("up", ["Mod-Shift-u"])] }], { anchor, ownKeys: true });
    key("t", { ctrlKey: true, altKey: true });
    expect(picked).toEqual(["group"]);
    open = new Popover([{ items: [item("group", ["Mod-Alt-t"]), item("copy", ["Mod-d"]), item("up", ["Mod-Shift-u"])] }], { anchor, ownKeys: true });
    key("d", { ctrlKey: true, altKey: true });
    key("t", { ctrlKey: true });
    key("U", { ctrlKey: true });
    expect(picked, "none of them is the key that was pressed").toEqual(["group"]);
    key("d", { metaKey: true });
    expect(picked).toEqual(["group", "copy"]);
    open = new Popover([{ items: [item("up", ["Mod-Shift-u"])] }], { anchor, ownKeys: true });
    key("U", { ctrlKey: true, shiftKey: true });
    expect(picked).toEqual(["group", "copy", "up"]);
  });

  it("close on Escape and on a click outside", () => {
    const onClose = vi.fn();
    open = new Popover(menu([]), { anchor, ownKeys: true, onClose });
    key("Escape");
    expect(onClose).toHaveBeenCalledTimes(1);

    open = new Popover(menu([]), { anchor, onClose });
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    expect(open.isOpen).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("keep the picked row when more comes in, and start at the top for other words", () => {
    const row = (k: string) => ({ key: k, label: k });
    open = new Popover([{ items: [row("a"), row("b")] }], { anchor, ownKeys: true });
    key("ArrowDown");
    open.setSections([{ items: [row("new"), row("a"), row("b")] }], true);
    expect(selected()).toBe("b");
    open.setSections([{ items: [row("a"), row("b")] }]);
    expect(selected()).toBe("a");
  });

  it("stay on their side of the line, hanging from it when above, and follow it", () => {
    let top = window.innerHeight - 40;
    const height = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(300);
    open = new Popover(menu([]), { anchor: () => ({ left: 10, right: 20, top, bottom: top + 20 }) });
    const { style } = open.el;
    expect([style.top, style.bottom]).toEqual(["auto", "44px"]);
    height.mockReturnValue(28);
    open.setSections([{ items: [{ key: "a", label: "a" }] }]);
    expect([style.top, style.bottom]).toEqual(["auto", "44px"]);
    top -= 100;
    window.dispatchEvent(new Event("scroll"));
    expect([style.top, style.bottom]).toEqual(["auto", "144px"]);
    height.mockRestore();
  });

  it("show a key as the system writes it, and Markdown as it is typed", () => {
    open = new Popover([{ items: [{ key: "a", label: "a", hint: "Mod+Alt+0" }, { key: "b", label: "b", hint: "[[" }] }], { anchor });
    expect([...document.querySelectorAll(".kasten-menu-hint")].map((h) => h.textContent)).toEqual(["Ctrl+Alt+0", "[["]);
  });

  it("say so when there is nothing to pick", () => {
    open = new Popover([{ items: [] }], { anchor, emptyText: "No results" });
    expect(document.querySelector(".kasten-menu")?.textContent).toBe("No results");
  });
});
