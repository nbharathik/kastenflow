// Pages dragged from the sidebar, the Library or a list into a page: each
// becomes a link to it where it is let go. Without this the browser would
// write their files' paths into the text.

import type { Ctx } from "@milkdown/kit/ctx";
import type { Node, ResolvedPos, Schema } from "@milkdown/kit/prose/model";
import { Plugin } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

import { NOTE_DRAG } from "../../workspace/drag";
import { linksOf, type LinkProvider } from "./links";

/** The links' texts for the pages at these paths, in order; what is no page a link can go to is left out. */
export function linkTexts(links: LinkProvider, paths: readonly string[]): string[] {
  const pages = new Map(links.pages().map((page) => [page.path, page]));
  return paths.flatMap((path) => {
    const page = pages.get(path);
    return page ? [links.linkText?.(page) ?? page.title] : [];
  });
}

/** What goes in at `$pos`: a line for each between blocks, and in a line of text one after the other. Null where no link can stand (code). */
function nodesFor(schema: Schema, $pos: ResolvedPos, texts: readonly string[]): Node[] | null {
  const { wiki_link: link, paragraph } = schema.nodes;
  if (!link || !paragraph) return null;
  const made = texts.map((value) => link.create({ value }));
  const at = $pos.index();
  if ($pos.parent.isTextblock) return $pos.parent.canReplaceWith(at, at, link) ? made.flatMap((node, i) => (i ? [schema.text(", "), node] : [node])) : null;
  return $pos.parent.canReplaceWith(at, at, paragraph) ? made.map((node) => paragraph.create(null, node)) : null;
}

/** Links these pages at `pos`, as one step to undo. False when nothing could go there. */
export function linkPagesAt(view: EditorView, links: LinkProvider, paths: readonly string[], pos: number): boolean {
  const { state } = view;
  const texts = linkTexts(links, paths);
  const nodes = texts.length > 0 ? nodesFor(state.schema, state.doc.resolve(pos), texts) : null;
  if (!nodes) return false;
  view.dispatch(state.tr.insert(pos, nodes).scrollIntoView());
  return true;
}

export const dropPages = $prose(
  (ctx: Ctx) =>
    new Plugin({
      props: {
        handleDOMEvents: {
          drop(view, event) {
            const paths = (event.dataTransfer?.getData(NOTE_DRAG) ?? "").split("\n").filter(Boolean);
            // A block dragged within the page carries no pages.
            if (view.dragging || paths.length === 0 || !view.editable) return false;
            const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? view.state.selection.from;
            if (!linkPagesAt(view, linksOf(ctx), paths, pos)) return false;
            event.preventDefault();
            return true;
          },
        },
      },
    }),
);
