// Pictures on the web in a page: a box in the place of each (box.ts), the way
// to it by keyboard, and one line after a paste that offers to keep those it
// brought. Every other picture is drawn as before.

import { nodeViewCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import { imageBlockSchema } from "@milkdown/kit/component/image-block";
import { imageSchema } from "@milkdown/kit/preset/commonmark";
import type { Node } from "@milkdown/kit/prose/model";
import { NodeSelection, Plugin, PluginKey } from "@milkdown/kit/prose/state";
import type { EditorView, NodeView, NodeViewConstructor } from "@milkdown/kit/prose/view";
import { $prose, $view } from "@milkdown/kit/utils";

import { keepRoom } from "../blocks/image-room";
import { filesOf } from "../files";
import { bigPasteBusy, onBigPaste } from "../paste-big";
import { LOAD_META } from "../sections/key";
import { webAddress, webPicturesIn } from "./address";
import { WebPictureBox, type Picture } from "./box";
import { keepWhatIsGiven } from "./given";
import { forgetWebPictures, keepPictures } from "./state";

const words = (value: unknown) => (typeof value === "string" ? value : "");

function pictureOf(node: Node): Picture | null {
  const address = webAddress(node.attrs.src);
  return address === null ? null : { address, alt: words(node.attrs.alt), caption: words(node.attrs.caption ?? node.attrs.title) };
}

/** The boxes by their place in the page, for the keyboard. */
const boxes = new WeakMap<globalThis.Node, WebPictureBox>();

function boxView(node: Node, picture: Picture, view: EditorView, ctx: Ctx): NodeView {
  const box = new WebPictureBox(picture, { view, web: () => filesOf(ctx)?.web, inline: node.isInline, embedded: false });
  boxes.set(box.dom, box);
  return {
    dom: box.dom,
    update(next) {
      const now = next.type === node.type ? pictureOf(next) : null;
      // It has a file by now, or is another kind of thing: that is drawn anew.
      if (!now) return false;
      box.show(now);
      return true;
    },
    ignoreMutation: () => true,
    destroy: () => box.destroy(),
  };
}

/** The box of a web picture in a page shown inside this one; null for any other picture. */
export function embeddedBox(ctx: Ctx, view: EditorView, node: Node): HTMLElement | null {
  const picture = pictureOf(node);
  return picture && new WebPictureBox(picture, { view, web: () => filesOf(ctx)?.web, inline: node.isInline, embedded: true }).dom;
}

/** Draws a web picture as a box, and leaves the others to the view there was before. */
function around(ctx: Ctx, id: string): NodeViewConstructor {
  const own: NodeViewConstructor = (node, view, getPos, decorations, inner) => {
    const picture = pictureOf(node);
    if (picture) return boxView(node, picture, view, ctx);
    const before = ctx.get(nodeViewCtx).find(([name, made]) => name === id && made !== own)?.[1];
    if (!before) throw new Error(`Nothing draws ${id}`);
    const drawn = before(node, view, getPos, decorations, inner);
    if (!node.attrs.src) keepWhatIsGiven(drawn.dom as HTMLElement, view, getPos, () => filesOf(ctx)?.web);
    else if (!node.isInline) keepRoom(drawn.dom as HTMLElement, String(node.attrs.src), Number(node.attrs.ratio));
    const update = drawn.update?.bind(drawn);
    // A link typed into an empty picture may be one on the web.
    if (update) drawn.update = (next, ...rest) => !webAddress(next.attrs.src) && update(next, ...rest);
    return drawn;
  };
  return own;
}

const blockView = $view(imageBlockSchema.node, (ctx) => around(ctx, imageBlockSchema.node.id));
const inlineView = $view(imageSchema.node, (ctx) => around(ctx, imageSchema.node.id));

/** How often a page was loaded into the editor, something was pasted, and the person wrote on. */
interface Counts {
  loads: number;
  pastes: number;
  edits: number;
}
const key = new PluginKey<Counts>("KASTEN_WEB_PICTURES");

/** Offers to keep the web pictures that came with a paste; `close` takes the offer away. */
function offerFor(ctx: Ctx, view: EditorView) {
  let had: ReadonlySet<string> | null = null;
  let close: (() => void) | null = null;
  const offer = () => {
    const web = filesOf(ctx)?.web;
    if (!had || !web || view.isDestroyed || bigPasteBusy(view)) return;
    const before = had;
    had = null;
    const came = [...webPicturesIn(view.state.doc)].filter((address) => !before.has(address));
    if (came.length === 0) return;
    const [text, label] = came.length === 1 ? ["This has a picture from the web", "Keep it"] : [`This has ${came.length} pictures from the web`, "Keep them"];
    close = web.offer(text, label, () => {
      if (view.isDestroyed) return;
      // Those deleted since are not asked for.
      const still = webPicturesIn(view.state.doc);
      void keepPictures(view, web, came.filter((address) => still.has(address)));
    });
  };
  const stop = onBigPaste(view, { settled: offer });
  return {
    pasted(before: Node) {
      close?.();
      close = null;
      had ??= webPicturesIn(before);
      offer();
    },
    close() {
      close?.();
      close = null;
      if (!bigPasteBusy(view)) had = null;
    },
    stop,
  };
}

const plugin = $prose(
  (ctx) =>
    new Plugin<Counts>({
      key,
      state: {
        init: () => ({ loads: 0, pastes: 0, edits: 0 }),
        apply: (tr, now) => {
          if (tr.getMeta(LOAD_META)) return { ...now, loads: now.loads + 1 };
          // What follows from a paste (its other parts, its files) is not the person's.
          if (!tr.docChanged || tr.getMeta("addToHistory") === false || tr.getMeta("appendedTransaction")) return now;
          return tr.getMeta("uiEvent") === "paste" ? { ...now, pastes: now.pastes + 1 } : { ...now, edits: now.edits + 1 };
        },
      },
      view: (view) => {
        const offer = offerFor(ctx, view);
        return {
          update(_view, was) {
            const [now, before] = [key.getState(view.state)!, key.getState(was)!];
            if (now.loads !== before.loads) {
              offer.close();
              forgetWebPictures(view);
            } else if (now.pastes !== before.pastes) offer.pasted(was.doc);
            // Going on with the page is an answer too.
            else if (now.edits !== before.edits) offer.close();
          },
          destroy() {
            offer.close();
            offer.stop();
            forgetWebPictures(view);
          },
        };
      },
      props: {
        // Heard before the keys of the other plugins: those take Enter on any picked block.
        handleDOMEvents: {
          keydown(view, event) {
            const { selection } = view.state;
            if ((event.key !== "Enter" && event.key !== "Tab") || event.isComposing || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey || !(selection instanceof NodeSelection)) return false;
            const dom = view.nodeDOM(selection.from);
            if (!dom || !boxes.get(dom)?.enter()) return false;
            event.preventDefault();
            return true;
          },
        },
      },
    }),
);

/** Use after Crepe's own pictures, and before the keys of the text. */
export const webPictures = [blockView, inlineView, plugin].flat();
