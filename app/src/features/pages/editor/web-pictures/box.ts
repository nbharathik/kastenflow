// The quiet box in the place of a picture that is on the web: what it shows,
// the site it is on, and what can be done. In a line of text it is a chip that
// opens the same choices as a menu. It never holds an <img> with the address:
// only one with the bytes the person asked for.

import "./web-pictures.css";

import type { EditorView } from "@milkdown/kit/prose/view";

import { openWeb } from "../../../../shell/web-links";
import type { WebPictures } from "../files";
import { closesWith } from "../ui/close-with-editor";
import { el, withGlyph } from "../ui/dom";
import { Popover } from "../ui/popover";
import { describe, siteOf, webPicturesIn } from "./address";
import { countOnWeb, keepPictures, notDrawn, redraw, showOnce, webPicturesOf } from "./state";

export interface Picture {
  address: string;
  /** Its description, as the page has it. */
  alt: string;
  caption: string;
}

interface Choice {
  key: string;
  label: string;
  run: (event?: MouseEvent) => void;
}

interface Around {
  view: EditorView;
  /** The page's way to the web, asked for as it is needed: one editor serves several pages. Without one the box only says what is there. */
  web: () => WebPictures | undefined;
  /** In a line of text: a chip. */
  inline: boolean;
  /** In a page shown inside another, which is only read: its pictures are kept from the page itself. */
  embedded: boolean;
}

export class WebPictureBox {
  readonly dom: HTMLElement;
  private drawnEditable = true;

  constructor(
    private picture: Picture,
    private readonly around: Around,
  ) {
    this.dom = el(around.inline ? "span" : "div", `kasten-web-picture${around.inline ? " is-inline" : ""}`, { contentEditable: "false" });
    if (!around.embedded) {
      webPicturesOf(around.view).boxes.add(this);
      // The others may offer to keep all of them now.
      redraw(around.view);
    }
    // The editor's own keys and clicks are for the text: a button here is only pressed.
    for (const type of ["mousedown", "click", "keydown"] as const) this.dom.addEventListener(type, (event) => this.keepFromText(event));
    this.draw();
  }

  get address(): string {
    return this.picture.address;
  }

  show(picture: Picture): void {
    const { address, alt, caption } = this.picture;
    if (picture.address === address && picture.alt === alt && picture.caption === caption && this.drawnEditable === this.around.view.editable) return;
    if (picture.address !== address) redraw(this.around.view);
    this.picture = picture;
    this.draw();
  }

  destroy(): void {
    webPicturesOf(this.around.view).boxes.delete(this);
    redraw(this.around.view);
  }

  /** Goes to the first choice, or opens the chip's menu: Enter or Tab on a picked picture. */
  enter(): boolean {
    const button = this.dom.querySelector("button");
    if (!button) return false;
    if (this.around.inline) button.click();
    else button.focus();
    return true;
  }

  draw(): void {
    this.drawnEditable = this.around.view.editable;
    const active = this.dom.ownerDocument.activeElement;
    const had = active instanceof HTMLElement && this.dom.contains(active) ? (active.dataset.key ?? "") : null;
    this.dom.replaceChildren(...(this.around.inline ? this.chip() : this.block()));
    // The button pressed was drawn again: the keyboard stays where it was.
    if (had !== null) (this.dom.querySelector<HTMLElement>(`[data-key="${had}"]`) ?? this.dom.querySelector("button") ?? this.around.view).focus();
  }

  private get name(): string {
    return describe(this.picture.alt, this.picture.caption);
  }

  /** What the second line says: the site, what is going on, or what went wrong. */
  private line(): string {
    const now = webPicturesOf(this.around.view);
    const { address } = this.picture;
    if (now.run?.at === address) return `Keeping picture ${Math.min(now.run.done + 1, now.run.total)} of ${now.run.total}…`;
    if (now.busy.has(address)) return "Loading…";
    const failed = now.failed.get(address);
    if (failed) return failed;
    // The name is the description when there is one: the caption would not be seen otherwise.
    const caption = this.picture.caption.trim();
    return caption && caption !== this.name ? `${siteOf(address)} · ${caption}` : siteOf(address);
  }

  private choices(): Choice[] {
    const { view, embedded } = this.around;
    const web = this.around.web();
    const { address } = this.picture;
    if (!web) return [];
    const now = webPicturesOf(view);
    const after = () => embedded && this.draw();
    const choices: Choice[] = [];
    if (!now.shown.has(address)) {
      choices.push({
        key: "show",
        label: "Show once",
        run: () => {
          void showOnce(view, web, address).then(after);
          after();
        },
      });
    }
    const open: Choice = { key: "open", label: "Open", run: (event) => openWeb(address, event?.shiftKey ?? false) };
    if (embedded || !view.editable) return [...choices, open];
    choices.push({ key: "keep", label: "Keep in my notes", run: () => void keepPictures(view, web, [address]) });
    const count = countOnWeb(view);
    if (count > 1) choices.push({ key: "all", label: `Keep all ${count}`, run: () => void keepPictures(view, web, [...webPicturesIn(view.state.doc)]) });
    return [...choices, open];
  }

  /** The picture itself, once it was asked for. */
  private image(): HTMLImageElement | null {
    const { view, embedded } = this.around;
    const { address, alt, caption } = this.picture;
    const url = webPicturesOf(view).shown.get(address)?.url;
    if (!url) return null;
    const img = el("img", "kasten-web-picture-image", { alt: alt || caption, draggable: false });
    img.addEventListener("error", () => {
      notDrawn(view, address);
      if (embedded) this.draw();
    });
    img.src = url;
    return img;
  }

  private block(): Node[] {
    const image = this.image();
    const busy = webPicturesOf(this.around.view).busy.has(this.address);
    this.dom.classList.toggle("is-shown", image !== null);
    this.dom.setAttribute("role", "group");
    this.dom.setAttribute("aria-label", `${this.name === "Picture from the web" ? this.name : `Picture from the web: ${this.name}`}, ${siteOf(this.address)}`);
    this.dom.setAttribute("aria-busy", String(busy));
    const text = el("span", "kasten-web-picture-text");
    text.append(el("span", "kasten-web-picture-name", { textContent: this.name, title: this.name }), el("span", "kasten-web-picture-line", { textContent: this.line(), title: this.line() }));
    const actions = el("span", "kasten-web-picture-actions");
    for (const { key, label, run } of this.choices()) {
      const button = el("button", "kasten-web-picture-button", { type: "button", textContent: label });
      button.dataset.key = key;
      // Not `disabled`, which would drop the keyboard's place.
      button.setAttribute("aria-disabled", String(busy));
      button.addEventListener("click", (event) => void (busy || run(event)));
      actions.append(button);
    }
    const bar = el("div", "kasten-web-picture-bar");
    bar.append(withGlyph(el("span", "kasten-web-picture-icon"), "icon:image", 16), text, actions);
    return image ? [image, bar] : [bar];
  }

  private chip(): Node[] {
    const image = this.image();
    const choices = this.choices();
    const busy = webPicturesOf(this.around.view).busy.has(this.address);
    this.dom.classList.toggle("is-shown", image !== null);
    this.dom.title = `${this.name}, ${this.line()}`;
    const inside = image ? [image] : [withGlyph(el("span", "kasten-web-picture-icon"), "icon:image", 14), el("span", "kasten-web-picture-name", { textContent: this.name }), el("span", "kasten-web-picture-line", { textContent: this.line() })];
    if (choices.length === 0) return inside;
    const button = el("button", "kasten-web-picture-chip", { type: "button" });
    button.dataset.key = "chip";
    button.setAttribute("aria-haspopup", "menu");
    button.setAttribute("aria-disabled", String(busy));
    button.setAttribute("aria-label", `${this.name === "Picture from the web" ? this.name : `Picture from the web: ${this.name}`}, ${this.line()}`);
    button.append(...inside);
    button.addEventListener("click", () => void (busy || this.openMenu(choices)));
    return [button];
  }

  private openMenu(choices: Choice[]): void {
    const icons: Record<string, string> = { show: "icon:eye", keep: "icon:download", all: "icon:download", open: "icon:arrow-up-right" };
    const items = choices.map(({ key, label, run }) => ({ key, label, icon: icons[key]!, onPick: () => run() }));
    closesWith(this.around.view, new Popover([{ items }], { anchor: () => this.dom.getBoundingClientRect(), label: "Picture from the web", ownKeys: true }));
  }

  private keepFromText(event: MouseEvent | KeyboardEvent): void {
    if (!(event.target instanceof Element) || !event.target.closest("button")) return;
    if (event instanceof KeyboardEvent) {
      // Ctrl+Z and the like are still the page's.
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "Escape") {
        event.preventDefault();
        this.around.view.focus();
      }
    }
    event.stopPropagation();
  }
}
