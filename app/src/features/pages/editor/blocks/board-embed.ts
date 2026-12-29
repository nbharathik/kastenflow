// A whiteboard shown inside a page: `![[path/board.canvas]]` on a line of
// its own, as Obsidian embeds a canvas. The board is live: after
// a click on it, it pans, zooms and edits as it does in its own tab, and its
// bars (tools, zoom) appear; a click outside hands the page its scrolling and
// keys back and the bars go. A slim header names it, opens it and presents it;
// a grip on its bottom edge sets how tall it is, which is kept per board. The
// window draws the board (LinkProvider.mountBoard); the Markdown stays the link.

import "./board-embed.css";

import type { Ctx } from "@milkdown/kit/ctx";

import { findBoard, linksOf, parseWikiTarget } from "../links";
import { el, withGlyph } from "../ui/dom";
import { clampHeight, heightOf, keepHeight } from "./embed-heights";
import { freshHost } from "./embed-host";
import { embedTool } from "./embed-tools";

/** The key presses on the grip that make the embed taller or shorter, in pixels. */
const STEP = 40;
/** The menus and panels a board opens are drawn over the window, and are part of it all the same. */
const ITS_OWN = "[role='menu'], [role='dialog'], .kasten-board-layer";

export class BoardEmbed {
  private readonly body: HTMLElement;
  private readonly cover: HTMLElement;
  private readonly title: HTMLElement;
  private readonly chrome: HTMLElement[];
  private mounted: { path: string; unmount: () => void } | null = null;
  private path: string | null = null;
  private readonly outside = (event: PointerEvent) => {
    const target = event.target as Element;
    if (!this.dom.contains(target) && !target.closest?.(ITS_OWN)) this.setActive(false);
  };

  constructor(
    private readonly dom: HTMLElement,
    private readonly ctx: Ctx,
  ) {
    this.title = el("span", "kasten-embed-title");
    // Two icons, no words: the names are for screen readers and the tooltips.
    const open = embedTool("kasten-board-embed-open", "icon:arrow-up-right", "Open whiteboard", "Open the whiteboard (Ctrl+click for a new tab)");
    const openBoard = (how: "here" | "tab" | "stack") => {
      if (this.path) linksOf(this.ctx).openBoard?.(this.path, how);
    };
    open.addEventListener("mousedown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      openBoard(event.ctrlKey || event.metaKey || event.button === 1 ? "tab" : event.shiftKey ? "stack" : "here");
    });
    // The keyboard presses the button: Enter and Space arrive as a click that no mouse press came before.
    open.addEventListener("click", (event) => {
      if (event.detail === 0) openBoard(event.ctrlKey || event.metaKey ? "tab" : event.shiftKey ? "stack" : "here");
    });
    const present = embedTool("kasten-board-embed-present", "icon:present", "Present whiteboard", "Present the whiteboard's sections");
    const presentBoard = () => {
      // The board inside answers: it is the one that knows its sections.
      this.dom.dispatchEvent(new CustomEvent("kasten:present"));
    };
    present.addEventListener("mousedown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      presentBoard();
    });
    present.addEventListener("click", (event) => {
      if (event.detail === 0) presentBoard();
    });
    // Undo and redo ask the board inside, which owns its history (Ctrl+Z works there once it is clicked).
    const history = (name: "undo" | "redo", label: string) => {
      const tool = embedTool(`kasten-board-embed-${name}`, `icon:${name}`, label, label);
      const ask = () => this.dom.dispatchEvent(new CustomEvent(`kasten:${name}`));
      tool.addEventListener("mousedown", (event) => {
        event.preventDefault();
        event.stopPropagation();
        ask();
      });
      tool.addEventListener("click", (event) => {
        if (event.detail === 0) ask();
      });
      return tool;
    };
    const undo = history("undo", "Undo whiteboard edit");
    const redo = history("redo", "Redo whiteboard edit");
    // The board inside says when it has nothing to undo or redo; the buttons grey out meanwhile.
    this.dom.addEventListener("kasten:history", (event) => {
      const { canUndo, canRedo } = (event as CustomEvent<{ canUndo: boolean; canRedo: boolean }>).detail;
      undo.disabled = !canUndo;
      redo.disabled = !canRedo;
    });
    const head = el("span", "kasten-embed-head");
    head.append(withGlyph(el("span", "kasten-embed-icon"), "icon:board", 16), this.title, undo, redo, present, open);
    this.body = el("div", "kasten-board-embed-body");
    this.cover = el("button", "kasten-board-embed-cover", { type: "button", textContent: "Click to work on the whiteboard" });
    this.cover.addEventListener("mousedown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.setActive(true);
    });
    const grip = this.grip();
    this.dom.replaceChildren(head, this.body, this.cover, grip);
    this.chrome = [open, present, undo, redo, grip];
  }

  /** The grip on the bottom edge: drag it, or use the arrow keys on it, to set the height. */
  private grip(): HTMLElement {
    const grip = el("div", "kasten-board-embed-grip", { tabIndex: 0, title: "Drag to set the height" });
    grip.setAttribute("role", "separator");
    grip.setAttribute("aria-orientation", "horizontal");
    grip.setAttribute("aria-label", "Whiteboard height");
    const set = (height: number) => {
      const value = clampHeight(height);
      this.body.style.height = `${value}px`;
      grip.setAttribute("aria-valuenow", String(value));
      return value;
    };
    const current = () => this.body.offsetHeight || heightOf(this.path ?? "");
    grip.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      const y0 = event.clientY;
      const h0 = current();
      let height = h0;
      const move = (e: PointerEvent) => {
        height = set(h0 + e.clientY - y0);
      };
      const cancel = () => {
        height = set(h0);
        end();
      };
      const key = (e: KeyboardEvent) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        cancel();
      };
      const end = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", end);
        window.removeEventListener("pointercancel", cancel);
        window.removeEventListener("keydown", key, true);
        if (this.path) keepHeight(this.path, height);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", end);
      window.addEventListener("pointercancel", cancel);
      window.addEventListener("keydown", key, true);
    });
    grip.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
      event.preventDefault();
      event.stopPropagation();
      const height = set(current() + (event.key === "ArrowDown" ? STEP : -STEP));
      if (this.path) keepHeight(this.path, height);
    });
    return grip;
  }

  /** Whether an event belongs to the board, so the page leaves it alone. */
  owns(target: EventTarget | null): boolean {
    return target instanceof Node && (this.body.contains(target) || this.cover.contains(target) || this.chrome.some((part) => part.contains(target)));
  }

  render(value: string): void {
    const target = parseWikiTarget(value).title;
    const links = linksOf(this.ctx);
    const board = findBoard(links.boards?.() ?? [], target);
    this.title.textContent = board?.title ?? target.replace(/^.*\//, "").replace(/\.canvas$/i, "");
    this.path = board?.path ?? null;
    if (board) this.body.style.height = `${heightOf(board.path)}px`;
    if (!board || !links.mountBoard) {
      this.unmount();
      this.body.replaceChildren(el("p", "kasten-embed-note", { textContent: board ? "Whiteboards show here in the app." : `No whiteboard “${target}”.` }));
      this.cover.hidden = true;
      return;
    }
    this.cover.hidden = this.dom.dataset.active === "true";
    if (this.mounted?.path === board.path) return;
    this.unmount();
    this.mounted = { path: board.path, unmount: links.mountBoard(freshHost(this.body), board.path, { embedded: true }) };
  }

  destroy(): void {
    this.setActive(false);
    this.unmount();
  }

  private setActive(active: boolean): void {
    if (active) {
      this.dom.dataset.active = "true";
      this.cover.hidden = true;
      document.addEventListener("pointerdown", this.outside, true);
      // The board takes the keys, so Ctrl+Z undoes its edits and not the page's.
      this.body.querySelector<HTMLElement>(".kasten-board")?.focus({ preventScroll: true });
    } else {
      delete this.dom.dataset.active;
      this.cover.hidden = !this.mounted;
      document.removeEventListener("pointerdown", this.outside, true);
    }
  }

  private unmount(): void {
    const mounted = this.mounted;
    this.mounted = null;
    // The page may be going away inside React's own update: let it finish.
    if (mounted) queueMicrotask(mounted.unmount);
  }
}
