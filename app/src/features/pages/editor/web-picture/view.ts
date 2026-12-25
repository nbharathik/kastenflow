// A picture from the web, which the window never loads by itself: a card says
// what it shows and where it is, and offers to keep it in the vault or to open
// it. Nothing is asked of its site before a press. Any other picture is drawn by
// Crepe's own view, wrapped only to change over when its address does.

import "./web-picture.css";

import { nodeViewCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import { imageSchema } from "@milkdown/kit/preset/commonmark";
import type { Node } from "@milkdown/kit/prose/model";
import { NodeSelection, Plugin, PluginKey } from "@milkdown/kit/prose/state";
import type { EditorView, NodeView, NodeViewConstructor } from "@milkdown/kit/prose/view";
import { $prose, $view } from "@milkdown/kit/utils";

import { openWeb } from "../../../../shell/web-links";
import { imageBlock } from "../blocks/image-block";
import { keepRoom } from "../blocks/image-room";
import { filesOf } from "../files";
import { el, withGlyph } from "../ui/dom";
import { describe, siteOf, webAddress } from "./address";
import { webPicturesOf, type WebPictures } from "./keep";

const addressIn = (node: Node): string | null => webAddress(String(node.attrs.src ?? ""));

class WebPictureCard implements NodeView {
  readonly dom: HTMLElement;
  address: string;
  private readonly name = el("span", "kasten-web-picture-name");
  private readonly site = el("span", "kasten-web-picture-site");
  private readonly keep = el("button", "kasten-web-picture-keep", { type: "button" });
  private readonly all = el("button", "kasten-web-picture-all", { type: "button" });
  private readonly open = el("button", "kasten-web-picture-open", { type: "button", textContent: "Open" });
  private readonly pictures: WebPictures;

  constructor(
    private node: Node,
    private readonly view: EditorView,
    private readonly ctx: Ctx,
  ) {
    const inline = node.isInline;
    this.address = addressIn(node) ?? "";
    this.pictures = webPicturesOf(view);
    this.dom = el(inline ? "span" : "div", `kasten-web-picture${inline ? " is-inline" : ""}`, { contentEditable: "false" });
    this.dom.setAttribute("role", "group");
    const words = el("span", "kasten-web-picture-words");
    words.append(this.name, this.site);
    const actions = el("span", "kasten-web-picture-actions");
    actions.append(this.all, this.keep, this.open);
    this.dom.append(withGlyph(el("span", "kasten-web-picture-icon"), "icon:image", inline ? 14 : 18), words, actions);
    this.keep.addEventListener("click", () => this.fetch([this.address]));
    this.all.addEventListener("click", () => this.fetch(this.pictures.addresses()));
    this.open.addEventListener("click", (event) => openWeb(this.address, event.shiftKey));
    actions.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      view.focus();
    });
    this.draw();
    this.pictures.add(this);
  }

  update(node: Node): boolean {
    const address = addressIn(node);
    if (node.type !== this.node.type || address === null) return false;
    this.node = node;
    this.address = address;
    this.draw();
    return true;
  }

  draw(): void {
    const { alt, caption, title } = this.node.attrs as { alt?: string; caption?: string; title?: string };
    const said = caption || title || "";
    const name = describe(alt ?? "", said);
    const site = siteOf(this.address);
    this.name.textContent = name;
    this.name.title = name;
    this.site.textContent = said && said !== name ? `${site} · ${said}` : site;
    this.dom.setAttribute("aria-label", `Picture from ${site}, not loaded: ${name}`);
    const busy = this.pictures.isBusy(this.address);
    const canKeep = this.view.editable && Boolean(filesOf(this.ctx)?.keepWeb);
    this.keep.hidden = !canKeep;
    this.keep.textContent = busy ? "Keeping…" : this.node.isInline ? "Keep" : "Keep this picture";
    this.keep.title = this.node.isInline ? "Keep this picture" : "";
    // Not `disabled`: that would drop the focus out of the card while it waits.
    this.keep.setAttribute("aria-disabled", String(busy));
    const count = this.pictures.addresses().length;
    this.all.hidden = !canKeep || busy || count < 2 || this.node.isInline;
    this.all.textContent = `Keep all ${count}`;
    this.open.title = this.address;
  }

  selectNode(): void {
    this.dom.classList.add("selected");
  }

  deselectNode(): void {
    this.dom.classList.remove("selected");
  }

  stopEvent(event: Event): boolean {
    return event.target instanceof Element && event.target.closest("button") !== null;
  }

  ignoreMutation(): boolean {
    return true;
  }

  destroy(): void {
    this.pictures.remove(this);
  }

  private fetch(addresses: string[]): void {
    const files = filesOf(this.ctx);
    if (files) void this.pictures.keep(addresses, files);
  }
}

/** An address given to an empty picture is a picture asked for: it is kept at once. Listened for here and not seen in the
 * document, as a page an agent wrote or an undo brings addresses too, and those wait for a press. */
function keepWhatIsGiven(dom: HTMLElement, view: EditorView, getPos: () => number | undefined, ctx: Ctx): void {
  const take = (event: Event, text: string): void => {
    const files = filesOf(ctx);
    const address = webAddress(text);
    const pos = getPos();
    if (!address || !files?.keepWeb || pos === undefined || !view.editable) return;
    event.preventDefault();
    event.stopPropagation();
    view.dispatch(view.state.tr.setNodeAttribute(pos, "src", address));
    void webPicturesOf(view).keep([address], files);
  };
  const field = (event: Event) => (event.target instanceof HTMLInputElement && event.target.classList.contains("link-input-area") ? event.target : null);
  dom.addEventListener(
    "keydown",
    (event) => {
      const input = field(event);
      if (input && event.key === "Enter" && !event.isComposing) take(event, input.value);
    },
    true,
  );
  dom.addEventListener(
    "paste",
    (event) => {
      if (field(event)?.value === "") take(event, event.clipboardData?.getData("text/plain").trim() ?? "");
    },
    true,
  );
  dom.addEventListener(
    "click",
    (event) => {
      if (event.target instanceof Element && event.target.closest(".confirm")) take(event, dom.querySelector<HTMLInputElement>(".link-input-area")?.value ?? "");
    },
    true,
  );
  // The field's own small preview could not load it, and would show a broken picture.
  dom.addEventListener("input", (event) => {
    const input = field(event);
    if (input) dom.classList.toggle("is-web-address", webAddress(input.value) !== null);
  });
}

function pictureView(ctx: Ctx): NodeViewConstructor {
  const own: NodeViewConstructor = (node, view, getPos, ...rest) => {
    if (addressIn(node) !== null) return new WebPictureCard(node, view, ctx);
    const crepes = ctx.get(nodeViewCtx).find(([id, made]) => id === node.type.name && made !== own)?.[1];
    if (!crepes) throw new Error(`No view for ${node.type.name}`);
    const base = crepes(node, view, getPos, ...rest);
    if (!node.attrs.src) keepWhatIsGiven(base.dom as HTMLElement, view, getPos, ctx);
    else if (!node.isInline) keepRoom(base.dom as HTMLElement, String(node.attrs.src), Number(node.attrs.ratio));
    const update = base.update?.bind(base);
    base.update = (next, ...more) => addressIn(next) === null && (update?.(next, ...more) ?? false);
    return base;
  };
  return own;
}

/** Enter on a picked card goes to its buttons; Escape there comes back to the text. */
const cardKeys = $prose(
  () =>
    new Plugin({
      key: new PluginKey("KASTEN_WEB_PICTURE_KEYS"),
      props: {
        handleDOMEvents: {
          keydown(view, event) {
            const { selection } = view.state;
            if (event.key !== "Enter" || event.ctrlKey || event.metaKey || event.isComposing) return false;
            if (!(selection instanceof NodeSelection) || !["image-block", "image"].includes(selection.node.type.name) || addressIn(selection.node) === null) return false;
            const card = view.nodeDOM(selection.from);
            const button = card instanceof HTMLElement ? card.querySelector<HTMLButtonElement>("button:not([hidden]):not(.kasten-web-picture-all)") : null;
            if (!button) return false;
            event.preventDefault();
            button.focus();
            return true;
          },
        },
      },
    }),
);

/** Use after Crepe's picture views and before the editor's keys. */
export const webPictures = [$view(imageBlock.node, pictureView), $view(imageSchema.node, pictureView), cardKeys];
