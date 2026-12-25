// A picture's block by keyboard. An empty one takes what is pasted while it is
// picked, and Enter chooses a file; the caption is reached from the block menu,
// and what was typed into it is in the page before the page is left.

import type { Ctx } from "@milkdown/kit/ctx";
import type { Node } from "@milkdown/kit/prose/model";
import { NodeSelection, Plugin, PluginKey, Selection, TextSelection } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

import { isImageFile } from "../../../../lib/vault/assets";
import { filesOf } from "../files";
import { insertFiles } from "../paste-files";
import { composing } from "../ui/ime";
import { webAddress } from "../web-picture/address";
import { webPicturesOf } from "../web-picture/keep";

const PICTURE_FILE = /^[^\s<>"]+\.(?:png|jpe?g|gif|webp|svg|avif)$/i;

const isPicture = (node: Node | null | undefined): node is Node => node?.type.name === "image-block";

/** Where the empty picture is that is picked; null when none is. */
function emptyPicked(view: EditorView): number | null {
  const { selection } = view.state;
  return selection instanceof NodeSelection && isPicture(selection.node) && !selection.node.attrs.src ? selection.from : null;
}

/** Fills the picked empty picture with what is pasted; false when it is neither a picture nor the address of one. */
function fill(view: EditorView, ctx: Ctx, pos: number, data: DataTransfer | null): boolean {
  const provider = filesOf(ctx);
  const pictures = Array.from(data?.files ?? []).filter(isImageFile);
  const { state } = view;
  if (provider && pictures.length > 0) {
    // An empty line takes its place: pictures go in above it, and writing goes on there.
    const tr = state.tr.replaceWith(pos, pos + 1, state.schema.nodes.paragraph!.create());
    view.dispatch(tr.setSelection(TextSelection.create(tr.doc, pos + 1)));
    void insertFiles(view, provider, pictures, pos + 1);
    return true;
  }
  const text = data?.getData("text/plain").trim() ?? "";
  const address = webAddress(text);
  if (!address && !PICTURE_FILE.test(text)) return false;
  view.dispatch(state.tr.setNodeAttribute(pos, "src", address ?? text));
  // Given by hand, so it is a picture asked for: kept at once, as from the block's own field.
  if (address && provider?.keepWeb) void webPicturesOf(view).keep([address], provider);
  return true;
}

const blockOf = (view: EditorView, pos: number): HTMLElement | null => {
  const dom = view.nodeDOM(pos);
  return dom instanceof HTMLElement ? dom : null;
};

/** Whether the picture at `pos` can have a caption written: one in the vault, as the page shows it. */
export function hasCaption(node: Node): boolean {
  return isPicture(node) && Boolean(node.attrs.src) && webAddress(String(node.attrs.src)) === null;
}

/** Shows the caption's field of the picture at `pos` and goes to it. */
export function writeCaption(view: EditorView, pos: number): void {
  const block = blockOf(view, pos);
  if (!block?.querySelector(".caption-input")) block?.querySelector(".operation-item")?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true }));
  requestAnimationFrame(() => block?.querySelector<HTMLInputElement>(".caption-input")?.focus());
}

/** Puts captions still being typed into the page. Their field waits a second by itself, in which the page could be left. */
export function settleCaptions(view: EditorView): void {
  if (view.isDestroyed || !view.editable) return;
  for (const field of view.dom.querySelectorAll<HTMLInputElement>(".caption-input")) {
    const node = view.state.doc.nodeAt(view.posAtDOM(field.closest(".milkdown-image-block") ?? field, 0));
    // The field's own way of handing over: it also forgets the wait.
    if (isPicture(node) && node.attrs.caption !== field.value) field.dispatchEvent(new FocusEvent("blur"));
  }
}

const captionField = (event: Event) => (event.target instanceof HTMLInputElement && event.target.classList.contains("caption-input") ? event.target : null);

export const pictureFields = $prose(
  (ctx) =>
    new Plugin({
      key: new PluginKey("KASTEN_PICTURE_FIELDS"),
      props: {
        handleDOMEvents: {
          paste(view, event) {
            const pos = view.editable && event.target instanceof Element && !event.target.closest("input") ? emptyPicked(view) : null;
            if (pos === null || !fill(view, ctx, pos, event.clipboardData)) return false;
            event.preventDefault();
            return true;
          },
          keydown(view, event) {
            if (event.key !== "Enter" || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || composing(event) || !view.editable) return false;
            const pos = emptyPicked(view);
            const chooser = pos === null ? null : blockOf(view, pos)?.querySelector<HTMLInputElement>('input[type="file"]');
            if (!chooser) return false;
            event.preventDefault();
            chooser.click();
            return true;
          },
        },
      },
      view(view) {
        // The block keeps the events of its fields from the editor, so these are heard on their way down.
        const keys = (event: KeyboardEvent) => {
          const field = captionField(event);
          if (!field || composing(event) || (event.key !== "Enter" && event.key !== "Escape")) return;
          event.preventDefault();
          event.stopPropagation();
          field.blur();
          const block = field.closest(".milkdown-image-block");
          const pos = block ? view.posAtDOM(block, 0) : -1;
          if (!isPicture(view.state.doc.nodeAt(pos))) return view.focus();
          const { doc, tr } = view.state;
          view.dispatch(tr.setSelection((event.key === "Enter" && Selection.findFrom(doc.resolve(pos + 1), 1)) || NodeSelection.create(doc, pos)).scrollIntoView());
          view.focus();
        };
        // The button that shows the caption's field goes to it too.
        const pressed = (event: PointerEvent) => {
          const block = event.isTrusted && event.target instanceof Element && event.target.closest(".operation-item") ? event.target.closest(".milkdown-image-block") : null;
          if (block) requestAnimationFrame(() => block.querySelector<HTMLInputElement>(".caption-input")?.focus());
        };
        view.dom.addEventListener("keydown", keys, true);
        view.dom.addEventListener("pointerdown", pressed, true);
        return {
          destroy() {
            view.dom.removeEventListener("keydown", keys, true);
            view.dom.removeEventListener("pointerdown", pressed, true);
          },
        };
      },
    }),
);
