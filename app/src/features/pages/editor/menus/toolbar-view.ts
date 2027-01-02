// The bar over picked words. It comes once the selection has settled: not
// while a pointer button is held, nor while keys still change it. It goes when
// something is typed, with Escape (which keeps the words picked), and when the
// text loses the focus. Alt+F10 goes to its buttons, where the arrows move.

import type { Ctx } from "@milkdown/kit/ctx";
import { Plugin, PluginKey, TextSelection, type EditorState } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

import { scrollerOf } from "../../../../ui/pointer-drag";
import { el, type Rect } from "../ui/dom";
import { composing } from "../ui/ime";
import { toolbarGroups } from "./toolbar";
import type { ToolbarItem } from "./toolbar-groups";
import { placeToolbar, type Side } from "./toolbar-place";

/** After the last change by keyboard. */
const AFTER_KEYS = 200;
/** After the pointer let go. */
const AFTER_POINTER = 50;
/** After a double click, which a third may follow. */
const AFTER_DOUBLE = 250;

/** A key in the words `aria-keyshortcuts` takes; none for a bare digit, which does nothing in the text. */
function spokenKeys(shortcut: string | undefined): string | null {
  if (!shortcut || shortcut.length === 1) return null;
  return shortcut.replace("Ctrl+", "Control+").replace("⌘", "Meta+").replace("⌥", "Alt+").replace("⇧", "Shift+");
}

const hasWords = ({ selection, doc }: EditorState) => selection instanceof TextSelection && !selection.empty && doc.textBetween(selection.from, selection.to).length > 0;

class ToolbarView {
  private bar: HTMLElement | null = null;
  private buttons: { item: ToolbarItem; button: HTMLButtonElement }[] = [];
  /** The bar is wanted; it may still have no room beside the words. */
  private wanted = false;
  /** Asked for by its key, so it shows even where it must cover the words. */
  private asked = false;
  /** Sent away with Escape: it stays away until the selection changes. */
  private dismissed = false;
  private side: Side = "above";
  private held = false;
  /** The key held down, which may repeat. */
  private key: string | null = null;
  private pointer: { x: number; y: number } | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private frame = 0;

  constructor(
    private readonly ctx: Ctx,
    private readonly view: EditorView,
  ) {
    document.addEventListener("pointerdown", this.onDown, true);
    document.addEventListener("pointermove", this.onMove, { capture: true, passive: true });
    document.addEventListener("pointerup", this.onUp, true);
    document.addEventListener("pointercancel", this.onUp, true);
    document.addEventListener("dragend", this.onUp, true);
    document.addEventListener("mouseup", this.onMouseUp, true);
    document.addEventListener("keyup", this.onKeyUp, true);
    document.addEventListener("scroll", this.onScroll, { capture: true, passive: true });
    window.addEventListener("resize", this.onScroll);
    window.addEventListener("blur", this.onAway);
  }

  update(view: EditorView, before: EditorState): void {
    const { state } = view;
    const moved = !before.selection.eq(state.selection);
    const changed = before.doc !== state.doc;
    if (!moved && !changed) return;
    if (!(state.selection instanceof TextSelection) || state.selection.empty || !view.editable) {
      this.dismissed = false;
      this.hide();
    } else if (changed && this.wanted) {
      // The words were made bold, or turned into a heading: they stay picked, and the bar with them.
      this.refresh();
      this.onScroll();
    } else if (moved) {
      this.dismissed = false;
      this.hide();
      this.settle(AFTER_KEYS);
    }
  }

  destroy(): void {
    clearTimeout(this.timer);
    cancelAnimationFrame(this.frame);
    document.removeEventListener("pointerdown", this.onDown, true);
    document.removeEventListener("pointermove", this.onMove, true);
    document.removeEventListener("pointerup", this.onUp, true);
    document.removeEventListener("pointercancel", this.onUp, true);
    document.removeEventListener("dragend", this.onUp, true);
    document.removeEventListener("mouseup", this.onMouseUp, true);
    document.removeEventListener("keyup", this.onKeyUp, true);
    document.removeEventListener("scroll", this.onScroll, true);
    window.removeEventListener("resize", this.onScroll);
    window.removeEventListener("blur", this.onAway);
    this.bar?.remove();
  }

  /** A key in the text; true when it was the bar's. */
  onKey(event: KeyboardEvent): boolean {
    if (composing(event)) return false;
    const bare = !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
    if (event.key === "Escape" && bare && this.wanted) {
      this.dismiss();
      return true;
    }
    if (event.key === "F10" && event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      if (!this.view.editable || !hasWords(this.view.state)) return false;
      this.show(true);
      this.go(0);
      return true;
    }
    if (!["Shift", "Control", "Alt", "Meta"].includes(event.key)) this.key = event.code;
    return false;
  }

  /** The focus left the text or the bar: the bar stays while it is in one of them. */
  readonly onBlur = () => {
    setTimeout(() => {
      // Another window has the focus: the words are still picked here.
      if (!document.hasFocus() || this.focused()) return;
      this.hide();
    });
  };

  readonly onFocus = () => {
    if (!this.wanted && !this.dismissed) this.settle(AFTER_KEYS);
  };

  private focused(): boolean {
    return this.view.hasFocus() || !!this.bar?.contains(document.activeElement);
  }

  private readonly onDown = (event: PointerEvent) => {
    if (this.bar?.contains(event.target as Node)) return;
    this.held = true;
    clearTimeout(this.timer);
  };

  private readonly onMove = (event: PointerEvent) => {
    this.pointer = { x: event.clientX, y: event.clientY };
  };

  private readonly onUp = () => {
    if (!this.held) return;
    this.held = false;
    this.settle(AFTER_POINTER);
  };

  private readonly onMouseUp = (event: MouseEvent) => {
    if (event.detail === 2 && !this.wanted) this.settle(AFTER_DOUBLE);
  };

  private readonly onKeyUp = () => {
    if (this.key === null) return;
    this.key = null;
    if (!this.wanted) this.settle(AFTER_KEYS);
  };

  /** The window lost the focus: what was held there is not heard of again. */
  private readonly onAway = () => {
    this.held = false;
    this.key = null;
  };

  private readonly onScroll = () => {
    if (!this.wanted || this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.place(null);
    });
  };

  /** Shows the bar after `wait`, unless something is still held down then. */
  private settle(wait: number): void {
    clearTimeout(this.timer);
    const { selection } = this.view.state;
    if (this.held || this.key !== null || this.dismissed || selection.empty || !(selection instanceof TextSelection)) return;
    this.timer = setTimeout(() => {
      if (!this.view.isDestroyed && this.view.editable && this.focused() && hasWords(this.view.state)) this.show(false);
    }, wait);
  }

  private show(asked: boolean): void {
    clearTimeout(this.timer);
    this.asked = asked;
    this.dismissed = false;
    this.bar ??= this.build();
    if (!this.wanted) this.side = "above";
    this.wanted = true;
    this.refresh();
    this.place(asked ? null : this.pointer);
  }

  private hide(): void {
    clearTimeout(this.timer);
    this.wanted = false;
    this.asked = false;
    if (this.bar) this.bar.dataset.show = "false";
  }

  private dismiss(): void {
    this.hide();
    this.dismissed = true;
    if (!this.view.hasFocus()) this.view.focus();
  }

  /** The part of the page that shows, below the pane's bar. */
  private bounds(): Rect {
    const pane = this.view.dom.closest<HTMLElement>(".kasten-page-main") ?? scrollerOf(this.view.dom);
    const box = pane?.getBoundingClientRect();
    const { clientWidth, clientHeight } = document.documentElement;
    if (!box) return { left: 0, top: 0, right: clientWidth, bottom: clientHeight };
    return { left: Math.max(0, box.left), top: Math.max(0, box.top), right: Math.min(clientWidth, box.right), bottom: Math.min(clientHeight, box.bottom) };
  }

  private place(pointer: { x: number; y: number } | null): void {
    const { bar, view } = this;
    if (!bar || !this.wanted || view.isDestroyed) return;
    const bounds = this.bounds();
    bar.style.maxWidth = `${Math.max(120, bounds.right - bounds.left - 16)}px`;
    const { from, to } = view.state.selection;
    const size = { width: bar.offsetWidth, height: bar.offsetHeight };
    const start = view.coordsAtPos(from, 1);
    const at = placeToolbar({ start, end: view.coordsAtPos(to, -1), size, bounds, pointer, prefer: this.side });
    // Words that fill the pane leave no room beside them: the bar waits until an end shows, unless it was asked for.
    const place = at ?? (this.asked ? { left: Math.max(bounds.left + 8, start.left), top: bounds.top + 8, side: this.side } : null);
    bar.dataset.show = String(place !== null);
    if (!place) return;
    this.side = place.side;
    const root = (bar.offsetParent ?? document.body).getBoundingClientRect();
    bar.style.transform = `translate(${Math.round(place.left - root.left)}px, ${Math.round(place.top - root.top)}px)`;
  }

  private build(): HTMLElement {
    const bar = el("div", "kasten-text-bar");
    bar.dataset.show = "false";
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", "Selected text");
    toolbarGroups().forEach((group, i) => {
      if (i > 0) bar.append(el("span", "kasten-text-bar-line", { ariaHidden: "true" }));
      for (const item of group.items) bar.append(this.button(item));
    });
    // The words stay picked, and the text keeps the focus, while the bar is pressed.
    bar.addEventListener("pointerdown", (event) => event.preventDefault());
    bar.addEventListener("mousedown", (event) => event.preventDefault());
    bar.addEventListener("keydown", this.onBarKey);
    bar.addEventListener("focusout", this.onBlur);
    (this.view.dom.parentElement ?? document.body).append(bar);
    return bar;
  }

  private button(item: ToolbarItem): HTMLButtonElement {
    const button = el("button", "kasten-text-bar-item", { type: "button", tabIndex: this.buttons.length === 0 ? 0 : -1, innerHTML: item.icon });
    button.dataset.toolbarItem = item.key;
    button.title = item.shortcut ? `${item.label} (${item.shortcut})` : item.label;
    button.setAttribute("aria-label", item.label);
    const keys = spokenKeys(item.shortcut);
    if (keys) button.setAttribute("aria-keyshortcuts", keys);
    if (item.menu) button.setAttribute("aria-haspopup", "menu");
    button.addEventListener("click", () => {
      item.onRun(this.ctx);
      this.refresh();
    });
    this.buttons.push({ item, button });
    return button;
  }

  private refresh(): void {
    for (const { item, button } of this.buttons) {
      const on = item.active(this.ctx);
      button.classList.toggle("is-on", on);
      if (item.toggles) button.setAttribute("aria-pressed", String(on));
    }
  }

  /** Puts the focus on a button by its place among those that show; it is then the bar's one Tab stop. */
  private go(index: number): void {
    const shown = this.shownButtons();
    const next = shown.at(index % shown.length);
    if (!next) return;
    for (const { button } of this.buttons) button.tabIndex = button === next ? 0 : -1;
    next.focus();
  }

  /** The highlight colours are in the bar on every page and show on one kept from the web. */
  private shownButtons(): HTMLButtonElement[] {
    return this.buttons.map(({ button }) => button).filter((button) => getComputedStyle(button).display !== "none");
  }

  private readonly onBarKey = (event: KeyboardEvent) => {
    const at = this.shownButtons().indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "Escape") this.dismiss();
    else if (event.key === "ArrowRight") this.go(at + 1);
    else if (event.key === "ArrowLeft") this.go(at - 1);
    else if (event.key === "Home") this.go(0);
    else if (event.key === "End") this.go(-1);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
}

export const selectionToolbar = $prose((ctx) => {
  /** The bar of each page the editor shows, one after another. */
  const bars = new WeakMap<EditorView, ToolbarView>();
  return new Plugin({
    key: new PluginKey("KASTEN_TOOLBAR"),
    view: (view) => {
      const bar = new ToolbarView(ctx, view);
      bars.set(view, bar);
      return { update: (next, before) => bar.update(next, before), destroy: () => bar.destroy() };
    },
    props: {
      handleDOMEvents: {
        keydown(view, event) {
          const used = bars.get(view)?.onKey(event) ?? false;
          if (used) event.preventDefault();
          return used;
        },
        blur: (view) => (bars.get(view)?.onBlur(), false),
        focus: (view) => (bars.get(view)?.onFocus(), false),
      },
    },
  });
});
