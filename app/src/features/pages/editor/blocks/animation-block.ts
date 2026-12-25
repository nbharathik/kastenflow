// An animation on a line of its own, `![Title](assets/x.animation.svg "caption")`: the picture block, drawn alive. It is picked,
// dragged, put into columns, given a width and a caption as a picture is, and its Markdown is a picture's (image-block.ts). What is
// pressed inside the living part belongs to it; the block is picked by its handle, its edge or its caption, Enter goes into it and
// Escape comes back. Any other picture is drawn by Crepe as before.

import { nodeViewCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import type { Node as DocNode } from "@milkdown/kit/prose/model";
import { NodeSelection, Plugin, PluginKey, type EditorState } from "@milkdown/kit/prose/state";
import type { EditorView, NodeView, NodeViewConstructor } from "@milkdown/kit/prose/view";
import { $prose, $view } from "@milkdown/kit/utils";

import { filesOf, type FileProvider } from "../files";
import { linksOf } from "../links";
import { deleteBlock } from "../menus/block-ops";
import { markSpot, takeSpot } from "../menus/embed-spot";
import { pictureSpot } from "../paste-files";
import { el } from "../ui/dom";
import { composing } from "../ui/ime";
import { isAnimationLink, LivingPicture } from "./animation-live";
import { imageBlock } from "./image-block";

const BLOCK = "image-block";
/** The narrowest it is drawn, in pixels, and how much the menu's Smaller and Larger change. */
const LEAST = 120;
const STEP = 0.25;
/** A caption is written into the page after this pause, as a picture's is. */
const CAPTION_MS = 1000;

const round = (ratio: number) => Number(ratio.toFixed(2));

/** The vault path of the animation `node` shows; null for any other picture, and where the window cannot show one alive. */
function animationOf(ctx: Ctx, node: DocNode): string | null {
  const src = String(node.attrs.src ?? "");
  if (node.type.name !== BLOCK || !isAnimationLink(src) || !linksOf(ctx).mountAnimation) return null;
  return filesOf(ctx)?.path?.(src) ?? null;
}

class AnimationBlock implements NodeView {
  readonly dom: HTMLElement;
  private readonly picture: LivingPicture;
  private readonly caption: HTMLInputElement;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private node: DocNode,
    private readonly ctx: Ctx,
    private readonly view: EditorView,
    private readonly getPos: () => number | undefined,
  ) {
    this.dom = el("div", "kasten-animation-block");
    this.picture = new LivingPicture(ctx, {
      ...(view.editable
        ? {
            actions: [
              { label: "Caption", onSelect: () => this.writeCaption() },
              { label: "Smaller", onSelect: () => this.resizeBy(-STEP) },
              { label: "Larger", onSelect: () => this.resizeBy(STEP) },
            ],
            onRemove: () => this.remove(),
          }
        : {}),
      onLeave: () => this.pick(),
    });
    const handle = el("div", "kasten-animation-resize");
    handle.addEventListener("pointerdown", (event) => this.resize(event, handle));
    this.picture.dom.append(handle);
    this.caption = el("input", "kasten-animation-caption", { type: "text", placeholder: "Write a caption" });
    this.caption.setAttribute("aria-label", "Caption");
    this.caption.addEventListener("input", () => {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.keepCaption(), CAPTION_MS);
    });
    this.caption.addEventListener("blur", () => {
      this.keepCaption();
      this.caption.hidden = this.caption.value === "";
    });
    this.dom.append(this.picture.dom, this.caption);
    this.dom.addEventListener("keydown", (event) => this.keys(event));
    // A slider or something in the picture is dragged by itself; the block is dragged by the rest of it.
    this.dom.addEventListener("pointerdown", (event) => (this.dom.draggable = !this.takes(event.target)), true);
    // Inside the frame the page hears no moves of the pointer: it is told of the way in, so the block's handle comes.
    this.dom.addEventListener("mouseenter", ({ clientX, clientY }) => this.dom.dispatchEvent(new MouseEvent("mousemove", { clientX, clientY, bubbles: true })));
    this.render();
  }

  update(node: DocNode): boolean {
    if (node.type !== this.node.type || !animationOf(this.ctx, node)) return false;
    this.node = node;
    this.render();
    return true;
  }

  selectNode(): void {
    this.dom.classList.add("selected");
  }

  deselectNode(): void {
    this.dom.classList.remove("selected");
  }

  stopEvent(event: Event): boolean {
    return this.takes(event.target);
  }

  ignoreMutation(): boolean {
    return true;
  }

  destroy(): void {
    clearTimeout(this.timer);
    this.picture.unmount();
  }

  /** Enter on the picked block: into the picture. */
  enter(): void {
    this.picture.focus();
  }

  private takes(target: EventTarget | null): boolean {
    return target === this.caption || this.picture.owns(target) || (target instanceof Element && target.classList.contains("kasten-animation-resize"));
  }

  private render(): void {
    const { src, caption, ratio, alt } = this.node.attrs as { src: string; caption: string; ratio: number; alt: string };
    const path = animationOf(this.ctx, this.node);
    if (path) this.picture.show(path, filesOf(this.ctx)?.url(src) ?? src, alt || caption, ratio > 0 ? ratio : 1);
    this.caption.readOnly = !this.view.editable;
    if (document.activeElement === this.caption) return;
    this.caption.value = caption;
    this.caption.hidden = !caption;
  }

  private set(name: "caption" | "ratio", value: unknown): void {
    const pos = this.getPos();
    if (pos === undefined || this.view.isDestroyed || !this.view.editable || this.node.attrs[name] === value) return;
    this.view.dispatch(this.view.state.tr.setNodeAttribute(pos, name, value));
  }

  private keepCaption(): void {
    clearTimeout(this.timer);
    this.set("caption", this.caption.value);
  }

  private writeCaption(): void {
    this.caption.hidden = false;
    // The menu gives the focus back to its button as it closes: the caption takes it after that.
    setTimeout(() => this.caption.focus());
  }

  /** Picks the block, and the page has the keys again. */
  private pick(): void {
    const pos = this.getPos();
    if (pos === undefined || this.view.isDestroyed) return;
    this.view.dispatch(this.view.state.tr.setSelection(NodeSelection.create(this.view.state.doc, pos)));
    this.view.focus();
  }

  private remove(): void {
    const pos = this.getPos();
    if (pos === undefined || !this.view.editable) return;
    deleteBlock(pos)(this.view.state, this.view.dispatch);
    this.view.focus();
  }

  private keys(event: KeyboardEvent): void {
    if (composing(event) || event.defaultPrevented) return;
    const inCaption = event.target === this.caption;
    if (event.key !== "Escape" && !(inCaption && event.key === "Enter")) return;
    if (!inCaption && !this.picture.owns(event.target)) return;
    // Escape closes the open menu of the bar, or leaves full screen, first.
    if (document.fullscreenElement || this.dom.querySelector('[aria-expanded="true"]')) return;
    event.preventDefault();
    event.stopPropagation();
    this.pick();
  }

  private resizeBy(step: number): void {
    const room = this.dom.getBoundingClientRect().width;
    // Wider than the page is not drawn, so it is not written either.
    const most = room > 0 ? Math.max(1, room / this.picture.fullWidth) : 1;
    this.set("ratio", round(Math.min(most, Math.max(STEP, Number(this.node.attrs.ratio) + step))));
  }

  /** The edge at the right is dragged: the picture stands in the middle, so it grows by twice the way. */
  private resize(event: PointerEvent, handle: HTMLElement): void {
    if (!this.view.editable || event.button !== 0) return;
    event.preventDefault();
    const { dom, fullWidth } = this.picture;
    const from = event.clientX;
    const width = dom.getBoundingClientRect().width;
    const room = this.dom.getBoundingClientRect().width;
    let ratio = Number(this.node.attrs.ratio);
    // The picture holds the pointer, or its frame would take the moves.
    handle.setPointerCapture(event.pointerId);
    const move = (to: PointerEvent) => {
      const wide = Math.min(room, Math.max(LEAST, width + 2 * (to.clientX - from)));
      ratio = round(wide / fullWidth);
      dom.style.setProperty("--animation-ratio", String(ratio));
    };
    const stop = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("lostpointercapture", stop);
      this.set("ratio", ratio);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("lostpointercapture", stop);
  }
}

const views = new WeakMap<Element, AnimationBlock>();

const animationView = $view(imageBlock.node, (ctx) => {
  const draw: NodeViewConstructor = (node, view, getPos, decorations, inner) => {
    if (animationOf(ctx, node)) {
      const block = new AnimationBlock(node, ctx, view, getPos);
      views.set(block.dom, block);
      return block;
    }
    // Any other picture is Crepe's: its view stands before this one in the list.
    const crepe = ctx.get(nodeViewCtx).findLast(([name, make]) => name === BLOCK && make !== draw)![1];
    const picture = crepe(node, view, getPos, decorations, inner);
    const update = picture.update?.bind(picture);
    picture.update = (next, ...rest) => animationOf(ctx, next) === null && (update?.(next, ...rest) ?? false);
    return picture;
  };
  return draw;
});

/** Where an editor's files are, for what puts an animation into it from outside. */
const pages = new WeakMap<EditorView, FileProvider>();

/** Whether the page of `view` can take animations. */
export const takesAnimations = (view: EditorView): boolean => pages.has(view);

/** The animation that is picked, if it is one. */
function pickedAnimation(view: EditorView): AnimationBlock | undefined {
  const { selection } = view.state;
  const dom = selection instanceof NodeSelection ? view.nodeDOM(selection.from) : null;
  return dom instanceof Element ? views.get(dom) : undefined;
}

const animationKeys = $prose(
  (ctx) =>
    new Plugin({
      key: new PluginKey("KASTEN_ANIMATION"),
      view(view) {
        const files = filesOf(ctx);
        if (files?.link && linksOf(ctx).mountAnimation) pages.set(view, files);
        return { destroy: () => void pages.delete(view) };
      },
      props: {
        handleDOMEvents: {
          keydown(view, event) {
            if (event.key !== "Enter" || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || composing(event)) return false;
            const picked = pickedAnimation(view);
            if (!picked) return false;
            event.preventDefault();
            picked.enter();
            return true;
          },
        },
      },
    }),
);

/** The picture block drawn alive for an animation. Use after `imageBlock`. */
export const animationBlock = [animationView, animationKeys].flat();

/** Where the block goes for `pos`: where a picture would, or under what holds the text where none can stand (a table). */
function blockSpot(state: EditorState, pos: number): number {
  const type = state.schema.nodes[BLOCK]!;
  const fits = (at: number) => {
    const $at = state.doc.resolve(at);
    return $at.parent.canReplaceWith($at.index(), $at.index(), type);
  };
  const at = pictureSpot(state, pos);
  if (fits(at)) return at;
  const $pos = state.doc.resolve(pos);
  for (let depth = $pos.depth; depth > 0; depth--) if (fits($pos.after(depth))) return $pos.after(depth);
  return state.doc.content.size;
}

/** Puts the animation at `path` into the page at `pos` (else at the caret) as a block of its own: one step to undo. */
export function insertAnimation(view: EditorView, path: string, title: string, pos: number = view.state.selection.to): void {
  const { state } = view;
  const src = pages.get(view)?.link?.(path) ?? path;
  const block = state.schema.nodes[BLOCK]!.create({ src, alt: title.replace(/\s+/g, " ").trim() });
  view.dispatch(state.tr.insert(blockSpot(state, Math.min(pos, state.doc.content.size)), block));
}

/** Holds the place at `pos` while an animation is picked or made, and puts it there: the place moves with what is written around it
 * meanwhile. Where the text around it is gone it goes to the caret; where the page is closed, to the page's end. */
export function animationPlace(view: EditorView, pos: number): (path: string, title: string) => void {
  const files = pages.get(view);
  const spot = markSpot(view, pos, "");
  return (path, title) => {
    if (view.isDestroyed) return files?.late?.([`![${title.replace(/[[\]\\]/g, "\\$&")}](<${files.link?.(path) ?? path}>)`]);
    const at = takeSpot(view, spot);
    insertAnimation(view, path, title, at < 0 ? undefined : at);
  };
}
