// Placeholders: the empty block with the caret says what it is ("Heading 1",
// "To-do", ...) or how to add to it, and a page with nothing in it says one
// quiet line, also before it is clicked.

import { Plugin, PluginKey, type EditorState } from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

const LINE = "Press / for blocks";
const PAGE = "Write, or press / for blocks";

/** Whether the page is one empty line. */
const isEmptyPage = ({ doc }: EditorState): boolean => doc.childCount === 1 && doc.firstChild!.type.name === "paragraph" && doc.firstChild!.content.size === 0;

export function placeholderText(state: EditorState): string | null {
  if (isEmptyPage(state)) return PAGE;
  const { selection } = state;
  if (!selection.empty) return null;
  const { $from } = selection;
  const block = $from.parent;
  if (!block.isTextblock || block.content.size > 0 || block.type.spec.code) return null;
  if (block.type.name === "heading") return `Heading ${String(block.attrs.level)}`;
  const parent = $from.depth > 1 ? $from.node(-1) : null;
  switch (parent?.type.name) {
    case "list_item":
      return typeof parent.attrs.checked === "boolean" ? "To-do" : "List";
    case "blockquote":
      return "Empty quote";
    case "callout":
      return "Type something…";
    case "toggle":
      return parent.childCount === 2 ? "Empty toggle. Type or drop blocks inside." : LINE;
    case "table_cell":
    case "table_header":
      return null;
    default:
      return LINE;
  }
}

export const placeholder = $prose(
  () =>
    new Plugin({
      key: new PluginKey("KASTEN_PLACEHOLDER"),
      props: {
        decorations(state) {
          const text = placeholderText(state);
          if (text === null) return null;
          if (isEmptyPage(state)) return DecorationSet.create(state.doc, [Decoration.node(0, state.doc.content.size, { class: "kasten-placeholder is-page", "data-placeholder": text })]);
          const { $from } = state.selection;
          const start = $from.before();
          const attrs = { class: "kasten-placeholder", "data-placeholder": text };
          return DecorationSet.create(state.doc, [Decoration.node(start, start + $from.parent.nodeSize, attrs)]);
        },
      },
    }),
);
