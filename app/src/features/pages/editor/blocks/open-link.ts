// Alt+Enter opens the link the cursor is at, a page link and a web link
// alike, on the same path as a click on it; with Shift it opens to the right.
// Enter alone opens a page link the arrows have picked.

import type { Node } from "@milkdown/kit/prose/model";
import { NodeSelection, Plugin, PluginKey, type Command, type EditorState } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

import { composing } from "../ui/ime";
import { cursorGone, cursorIn, OPEN_LINK, type ClickKeys, type LinkPlace } from "./link-here";

const isPageLink = (node: Node | null | undefined): boolean => node?.type.name === "wiki_link";
const isWebLink = (node: Node | null | undefined): boolean => node?.marks.some((mark) => mark.type.name === "link") === true;
const isLink = (node: Node | null | undefined): boolean => isPageLink(node) || isWebLink(node);

/** Where the link starts that is picked, or that the cursor is in or beside (the one after it first). */
export function linkAt(state: EditorState): { pos: number; page: boolean } | null {
  const { selection } = state;
  if (selection instanceof NodeSelection) {
    const { node, from } = selection;
    if (isLink(node)) return { pos: from, page: isPageLink(node) };
    // A picked line that is a link and nothing else: a page's row, a bookmark.
    const only = node.isTextblock && node.childCount === 1 ? node.firstChild : null;
    return isLink(only) ? { pos: from + 1, page: isPageLink(only) } : null;
  }
  const { $from } = selection;
  if (!$from.parent.isTextblock) return null;
  const { nodeAfter, nodeBefore } = $from;
  if (isLink(nodeAfter)) return { pos: $from.pos, page: isPageLink(nodeAfter) };
  return isLink(nodeBefore) ? { pos: $from.pos - nodeBefore!.nodeSize, page: isPageLink(nodeBefore) } : null;
}

/** The drawn `<a>` around the text at `pos`. */
function anchorAt(view: EditorView, pos: number): Element | null {
  // The end of its first letter, seen from the left: its start may be drawn as the end of the words before, and its end as the start of the ones after.
  const { node } = view.domAtPos(pos + 1, -1);
  return (node instanceof Element ? node : node.parentElement)?.closest("a[href]") ?? null;
}

/** Follows the link at the cursor. */
export const openLink =
  (beside = false): Command =>
  (state, dispatch, view) => {
    const link = linkAt(state);
    if (!link) return false;
    if (!dispatch || !view) return true;
    if (link.page) {
      const keys: ClickKeys = { ctrlKey: beside, metaKey: false, shiftKey: false, altKey: beside };
      view.nodeDOM(link.pos)?.dispatchEvent(new CustomEvent<ClickKeys>(OPEN_LINK, { detail: keys }));
    } else {
      // In a text a web link is followed by a click with Ctrl (shell/web-links.ts, file-links.ts).
      anchorAt(view, link.pos)?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true, shiftKey: beside }));
    }
    return true;
  };

/** Enter on a picked page link opens it. */
export const openPickedLink: Command = (state, dispatch, view) => {
  const { selection } = state;
  if (!(selection instanceof NodeSelection) || !isPageLink(selection.node) || selection.node.attrs.embed) return false;
  return openLink()(state, dispatch, view);
};

export const openLinkKeys = $prose(
  () =>
    new Plugin({
      key: new PluginKey("KASTEN_OPEN_LINK"),
      props: {
        handleKeyDown(view, event) {
          if (event.key !== "Enter" || !event.altKey || event.ctrlKey || event.metaKey || composing(event)) return false;
          return openLink(event.shiftKey)(view.state, view.dispatch, view);
        },
      },
      view(view) {
        const place: LinkPlace = {
          dom: view.dom,
          at: () => linkAt(view.state) !== null,
          open: (beside) => openLink(beside)(view.state, view.dispatch, view),
        };
        const focused = () => cursorIn(place);
        view.dom.addEventListener("focus", focused);
        return {
          destroy() {
            view.dom.removeEventListener("focus", focused);
            cursorGone(place);
          },
        };
      },
    }),
);
