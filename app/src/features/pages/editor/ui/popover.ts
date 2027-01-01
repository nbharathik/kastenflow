// Notion-style popover menus: sections of rows with an icon, a label and a
// hint, driven by mouse or keyboard, with flyout submenus. The slash menu, the
// block menu, the colour picker and the callout icon all use it.

import { say } from "../../../../lib/say";
import { iconElement } from "../../../../ui/icon-dom";
import type { IconName } from "../../../../ui/icons";
import { occludeElement } from "../../../browser/occlusion";
import { formatBinding, isMac } from "../../../shortcuts/keymap";
import { el, type Rect } from "./dom";
import { composing } from "./ime";

export interface MenuItem {
  key: string;
  label: string;
  /** Text or emoji for the icon box, or an icon from the app's set as
   * `icon:name`, drawn without a box. */
  icon?: string;
  /** Extra classes on the icon box, e.g. to tint a colour swatch. */
  iconClass?: string;
  /** Draws an `icon:name` in the place of the icon box, so that it lines up with the swatches of the same menu. */
  boxed?: boolean;
  /** Right-aligned hint: the Markdown to type, or a key such as `Mod+Alt+0`, which is shown as this system writes it. */
  hint?: string;
  /** Longer help, shown as a tooltip. */
  description?: string;
  /** Marks the current choice with a check. */
  active?: boolean;
  danger?: boolean;
  /** Keys that pick the item while the menu is open, e.g. "Delete" or "Mod-d". */
  keys?: string[];
  /** Opens a flyout instead of picking. */
  submenu?: () => MenuSection[];
  onPick?: () => void;
}

export interface MenuSection {
  title?: string;
  items: MenuItem[];
  /** Shown instead of the menu's own `emptyText` when there is nothing to pick. */
  empty?: string;
}

export interface PopoverOptions {
  /** The popover opens below this rectangle, or above it when there is no room. */
  anchor: () => Rect;
  /** Open beside the anchor instead, as submenus do. */
  side?: boolean;
  /** Listen to the keyboard itself. The slash menu forwards the editor's keys instead. */
  ownKeys?: boolean;
  /** Shown when there is nothing to pick. */
  emptyText?: string;
  label?: string;
  /** Called once when the popover closes, for whatever reason. */
  onClose?: () => void;
}

const GAP = 4;
const MARGIN = 8;
const PREFERRED_BELOW = 220;
/** With less room than this on its side of the line, the menu goes to the other one. */
const LEAST_ROOM = 80;

const hintText = (hint: string) => (/^(?:Mod|Ctrl|Alt|Shift)\+/.test(hint) ? formatBinding(hint.replace(/^Ctrl\+/, "Mod+"), isMac()) : hint);

/** A key written as `Mod-Alt-t`, `Mod-Shift-u`, `Mod-d` or `Delete`: the modifiers must be exactly those named. */
function matchesKey(event: KeyboardEvent, key: string): boolean {
  let rest = key;
  const wanted = { mod: false, alt: false, shift: false };
  for (;;) {
    if (rest.startsWith("Mod-")) wanted.mod = true;
    else if (rest.startsWith("Alt-")) wanted.alt = true;
    else if (rest.startsWith("Shift-")) wanted.shift = true;
    else break;
    rest = rest.slice(rest.indexOf("-") + 1);
  }
  if (wanted.mod !== (event.ctrlKey || event.metaKey) || wanted.alt !== event.altKey || wanted.shift !== event.shiftKey) return false;
  if (rest.length > 1) return event.key === rest;
  // A letter: by what it types, or by the key it is on (Alt changes what a Mac types).
  return event.key.toLowerCase() === rest.toLowerCase() || event.code === `Key${rest.toUpperCase()}`;
}

export class Popover {
  readonly el: HTMLElement;
  private items: MenuItem[] = [];
  private rows: HTMLElement[] = [];
  private index = 0;
  private child: Popover | null = null;
  private childIndex = -1;
  private emptyText = "";
  private hoverTimer: ReturnType<typeof setTimeout> | undefined;
  private closed = false;
  /** The side of the line it opened on; it stays there while the list grows and shrinks. */
  private above: boolean | null = null;
  /** The widest it has been: a shorter list does not make it jump sideways. */
  private width = 0;
  /** Lets go of the area this menu covers: a browser tab's page beside it steps aside while the menu is open. */
  private uncover: () => void = () => {};

  constructor(
    sections: MenuSection[],
    private readonly options: PopoverOptions,
    private readonly parent: Popover | null = null,
  ) {
    this.el = el("div", "kasten-menu");
    this.el.setAttribute("role", "menu");
    if (options.label) this.el.setAttribute("aria-label", options.label);
    // Keep the editor's focus and selection while the menu is used.
    this.el.addEventListener("pointerdown", (event) => event.preventDefault());
    this.el.addEventListener("mousedown", (event) => event.preventDefault());
    document.body.append(this.el);
    this.fill(sections);
    this.tell(true);
    this.uncover = occludeElement(this.el);
    if (options.ownKeys) window.addEventListener("keydown", this.onKey, true);
    if (parent) return;
    document.addEventListener("pointerdown", this.onOutside, true);
    window.addEventListener("scroll", this.onMoved, true);
    window.addEventListener("resize", this.onMoved);
  }

  get isOpen(): boolean {
    return !this.closed;
  }

  get selected(): MenuItem | undefined {
    return this.items[this.index];
  }

  /** Shows other rows. With `keepPick` (more came in for the same words) the picked row stays picked, and where it is. */
  setSections(sections: MenuSection[], keepPick = false): void {
    const row = this.rows[this.index];
    const picked = keepPick && row ? this.selected!.key : null;
    this.fill(sections, picked !== null ? { key: picked, top: row!.offsetTop - this.el.scrollTop } : null);
    // The same row again was said already; how many there are now comes with the next one.
    if (picked === null || this.selected?.key !== picked) this.tell();
  }

  private fill(sections: MenuSection[], kept: { key: string; top: number } | null = null): void {
    this.closeChild();
    this.el.replaceChildren();
    this.items = [];
    this.rows = [];
    for (const section of sections) {
      if (section.items.length === 0) continue;
      const group = el("div", "kasten-menu-section");
      group.setAttribute("role", "group");
      if (section.title) group.setAttribute("aria-label", section.title);
      if (section.title) group.append(el("div", "kasten-menu-title", { textContent: section.title }));
      for (const item of section.items) group.append(this.renderItem(item));
      this.el.append(group);
    }
    this.emptyText = sections.find((section) => section.empty)?.empty ?? this.options.emptyText ?? "No results";
    if (this.items.length === 0) this.el.append(el("div", "kasten-menu-empty", { textContent: this.emptyText }));
    const again = kept ? this.items.findIndex((item) => item.key === kept.key) : -1;
    this.position();
    if (kept && again >= 0) this.el.scrollTop = this.rows[again]!.offsetTop - kept.top;
    this.select(Math.max(0, again));
  }

  /** Handles a key for the menu; true when the menu used it. */
  handleKey(event: KeyboardEvent): boolean {
    if (composing(event)) return false;
    if (this.child) {
      if (event.key === "ArrowLeft" || event.key === "Escape") {
        this.closeChild();
        return true;
      }
      return this.child.handleKey(event);
    }
    switch (event.key) {
      case "ArrowDown":
        this.move(1);
        return true;
      case "ArrowUp":
        this.move(-1);
        return true;
      case "ArrowRight":
        if (!this.selected?.submenu) return false;
        this.openChild(this.index);
        return true;
      case "Enter":
      case "Tab":
        if (this.items.length === 0) return false;
        this.pickAt(this.index);
        return true;
      case "Escape":
        this.close();
        return true;
      default: {
        const index = this.items.findIndex((item) => item.keys?.some((key) => matchesKey(event, key)));
        if (index < 0) return false;
        this.pickAt(index);
        return true;
      }
    }
  }

  move(delta: number): void {
    if (this.items.length === 0) return;
    this.select((this.index + delta + this.items.length) % this.items.length);
    this.tell();
  }

  /** Says the chosen row and its place: the focus stays in the text, so a screen reader does not read the menu by itself.
   * A newer row takes the place of the last, so walking down the list never lags behind. */
  private tell(opening = false): void {
    const item = this.selected;
    const { label } = this.options;
    const row = item ? `${item.label}${item.submenu ? ", opens a menu" : item.active ? ", chosen" : ""}, ${this.index + 1} of ${this.items.length}` : this.emptyText;
    say(opening && label ? `${label}: ${row}` : row, { about: "editor-menu" });
  }

  /** Places the popover next to its anchor again, e.g. after the caret moved. It never covers the anchor. */
  position(): void {
    const anchor = this.options.anchor();
    const { style } = this.el;
    const { innerWidth, innerHeight } = window;
    const width = this.el.offsetWidth;
    if (this.options.side) {
      const beside = anchor.right + GAP;
      style.left = `${beside + width > innerWidth - MARGIN ? Math.max(MARGIN, anchor.left - width - GAP) : beside}px`;
      style.top = `${Math.max(MARGIN, Math.min(anchor.top - 6, innerHeight - MARGIN - this.el.offsetHeight))}px`;
      return;
    }
    if (width > this.width) {
      this.width = width;
      style.minWidth = `${width}px`;
    }
    const below = innerHeight - anchor.bottom - GAP - MARGIN;
    const above = anchor.top - GAP - MARGIN;
    // Below the anchor, as Notion prefers, unless that leaves too little room.
    this.above ??= this.el.offsetHeight > below && below < Math.min(above, PREFERRED_BELOW);
    // Only the page scrolling the line to an edge moves the menu to the other side.
    const [room, other] = this.above ? [above, below] : [below, above];
    if (room < LEAST_ROOM && other > room) this.above = !this.above;
    style.left = `${Math.max(MARGIN, Math.min(anchor.left, innerWidth - MARGIN - width))}px`;
    // Above, it hangs from the line by its lower edge, so a shorter list stays beside the line.
    style.top = this.above ? "auto" : `${anchor.bottom + GAP}px`;
    style.bottom = this.above ? `${innerHeight - anchor.top + GAP}px` : "auto";
    style.maxHeight = `min(60vh, 440px, ${Math.max(this.above ? above : below, 0)}px)`;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.hoverTimer);
    this.closeChild();
    this.uncover();
    this.el.remove();
    window.removeEventListener("keydown", this.onKey, true);
    window.removeEventListener("scroll", this.onMoved, true);
    window.removeEventListener("resize", this.onMoved);
    document.removeEventListener("pointerdown", this.onOutside, true);
    this.options.onClose?.();
  }

  private renderItem(item: MenuItem): HTMLElement {
    const index = this.items.length;
    const row = el("div", `kasten-menu-item${item.danger ? " is-danger" : ""}`);
    row.setAttribute("role", "menuitem");
    row.dataset.key = item.key;
    if (item.description) row.setAttribute("aria-description", item.description);
    if (item.icon?.startsWith("icon:")) {
      const glyph = el("span", item.boxed ? "kasten-menu-icon" : "kasten-menu-glyph");
      glyph.append(iconElement(item.icon.slice(5) as IconName, 16));
      row.append(glyph);
    } else if (item.icon !== undefined) {
      row.append(el("span", `kasten-menu-icon${item.iconClass ? ` ${item.iconClass}` : ""}`, { textContent: item.icon }));
    }
    row.append(el("span", "kasten-menu-label", { textContent: item.label }));
    const hint = item.submenu ? "›" : item.active ? "✓" : item.hint && hintText(item.hint);
    if (hint) row.append(el("span", `kasten-menu-hint${item.active && !item.submenu ? " is-check" : ""}`, { textContent: hint }));
    if (item.submenu) row.setAttribute("aria-haspopup", "menu");
    // Pointer movement, not scrolling under a still pointer, moves the selection.
    row.addEventListener("pointermove", () => {
      if (this.index !== index) this.select(index);
      if (item.submenu && this.childIndex !== index) this.openChildSoon(index);
      else if (!item.submenu) this.closeChild();
    });
    row.addEventListener("click", () => this.pickAt(index));
    this.items.push(item);
    this.rows.push(row);
    return row;
  }

  private select(index: number): void {
    this.rows[this.index]?.classList.remove("is-selected");
    this.rows[this.index]?.removeAttribute("aria-current");
    this.index = index;
    const row = this.rows[index];
    if (!row) return;
    row.classList.add("is-selected");
    row.setAttribute("aria-current", "true");
    // The first row brings its section's title with it.
    if (index === 0) this.el.scrollTop = 0;
    else row.scrollIntoView({ block: "nearest" });
  }

  private pickAt(index: number): void {
    const item = this.items[index];
    if (!item) return;
    if (item.submenu) {
      this.openChild(index);
      return;
    }
    // Pick first: the slash menu still needs to know where its "/" is.
    try {
      item.onPick?.();
    } finally {
      this.root().close();
    }
  }

  private openChildSoon(index: number): void {
    clearTimeout(this.hoverTimer);
    this.hoverTimer = setTimeout(() => this.openChild(index), 120);
  }

  private openChild(index: number): void {
    clearTimeout(this.hoverTimer);
    const item = this.items[index];
    const row = this.rows[index];
    if (!item?.submenu || !row || this.closed) return;
    this.closeChild();
    this.childIndex = index;
    const child: Popover = new Popover(
      item.submenu(),
      { anchor: () => row.getBoundingClientRect(), side: true, label: item.label, onClose: () => this.forget(child) },
      this,
    );
    this.child = child;
  }

  private forget(child: Popover): void {
    if (this.child !== child) return;
    this.child = null;
    this.childIndex = -1;
    if (!this.closed) this.tell();
  }

  private closeChild(): void {
    this.child?.close();
  }

  private root(): Popover {
    return this.parent ? this.parent.root() : this;
  }

  private contains(target: Node): boolean {
    return this.el.contains(target) || (this.child?.contains(target) ?? false);
  }

  private readonly onKey = (event: KeyboardEvent) => {
    // A composition's keys are the input method's, and its text is typed into the editor as usual.
    if (composing(event)) return;
    const used = this.handleKey(event);
    // A menu that owns the keyboard also keeps plain typing away from the editor.
    if (used || !(event.ctrlKey || event.metaKey || event.altKey)) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  /** The page scrolled, or the window changed: the menu goes with its line, and a flyout with its row. */
  private readonly onMoved = (event: Event) => {
    const inside = event.target instanceof Node && this.contains(event.target);
    if (!inside) this.position();
    this.child?.onMoved(event);
  };

  private readonly onOutside = (event: Event) => {
    if (!this.contains(event.target as Node)) this.close();
  };
}
