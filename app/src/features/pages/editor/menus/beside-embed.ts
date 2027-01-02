// An embed on a line of its own is a block: nothing is written in its line.
// What is typed, pasted or begun with Enter beside it goes on a line above or
// below it, and Backspace and Delete at its edge pick it first. So it never
// turns back into a link in a text, and one key never takes it away.

import type { Node, ResolvedPos } from "@milkdown/kit/prose/model";
import { NodeSelection, Plugin, PluginKey, Selection, TextSelection, type Command, type EditorState, type Transaction } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

import { isBlankLine } from "../talk/model";
import { isLoneLink } from "./block-walk";
import { HOLDERS } from "./units";

const isLoneEmbed = (node: Node | null | undefined): boolean => node != null && isLoneLink(node) && node.firstChild!.attrs.embed === true;

/** The embed's line, and whether the caret is before the embed in it. */
interface Beside {
  from: number;
  to: number;
  before: boolean;
}

/** The embed on a line of its own that the caret is beside, or that is picked in that line. */
function besideEmbed({ selection }: EditorState): Beside | null {
  const caret = selection instanceof TextSelection && selection.empty;
  if (!caret && !(selection instanceof NodeSelection && selection.node.isInline)) return null;
  const { $from } = selection;
  // In a list or a quote it is a link in a text, and the line can be written in.
  if (!isLoneEmbed($from.parent) || !HOLDERS.has($from.node(-1).type.name)) return null;
  return { from: $from.before(), to: $from.after(), before: caret && $from.parentOffset === 0 };
}

/** Whether the caret is on the line of an embed, where nothing can be written: Tab goes on into the embed from there. */
export const isBesideEmbed = (state: EditorState): boolean => besideEmbed(state) !== null;

const caretAt = (tr: Transaction, pos: number) => tr.setSelection(TextSelection.create(tr.doc, pos)).scrollIntoView();

/** The caret on a new line beside the embed. */
function newLine({ tr, schema }: EditorState, { from, to, before }: Beside): Transaction {
  const at = before ? from : to;
  return caretAt(tr.insert(at, schema.nodes.paragraph!.create()), at + 1);
}

/** The caret on a line to write in beside the embed: the empty one that is there, else a new one. */
function toLine(view: EditorView): boolean {
  const { state } = view;
  const beside = besideEmbed(state);
  if (!beside) return false;
  const { from, to, before } = beside;
  const next = before ? state.doc.resolve(from).nodeBefore : state.doc.resolve(to).nodeAfter;
  if (next && isBlankLine(next)) view.dispatch(caretAt(state.tr, before ? from - 1 : to + 1));
  // An empty line is not written to the file, so it is no step to take back.
  else view.dispatch(newLine(state, beside).setMeta("addToHistory", false));
  return true;
}

/** Whether the caret is at the start of a line that holds no text, only links, formulas or pictures: the browser has no caret there, and drops what is typed. */
function hasNoCaret({ selection }: EditorState): boolean {
  if (!(selection instanceof TextSelection) || !selection.empty) return false;
  const { parent, parentOffset } = selection.$from;
  if (parentOffset > 0 || parent.childCount === 0) return false;
  let text = false;
  parent.forEach((child) => void (text ||= child.isText));
  return !text;
}

/** Types `text` where it belongs. False when the browser can do that. */
function write(view: EditorView, text: string): boolean {
  if (!view.editable || (!toLine(view) && !hasNoCaret(view.state))) return false;
  const { from, to } = view.state.selection;
  const typed = () => view.state.tr.insertText(text, from, to).scrollIntoView();
  // The menus and the typing rules first, as with any letter.
  if (!view.someProp("handleTextInput", (f) => f(view, from, to, text, typed))) view.dispatch(typed());
  return true;
}

/** Enter beside an embed: a new line above or below it. */
export const enterBesideEmbed: Command = (state, dispatch) => {
  const beside = besideEmbed(state);
  // A picked embed is no place in the text.
  if (!beside || !(state.selection instanceof TextSelection)) return false;
  dispatch?.(newLine(state, beside));
  return true;
};

/** Blocks whose first or last line is beside what comes before or after them. */
const LETS_OUT = new Set(["list_item", "bullet_list", "ordered_list", "blockquote"]);

/** The block before (-1) or after (1) the text at `$at`, when nothing else is between them. */
function neighbour($at: ResolvedPos, dir: -1 | 1): { pos: number; node: Node } | null {
  for (let depth = $at.depth; depth > 0; depth--) {
    const $edge = $at.doc.resolve(dir < 0 ? $at.before(depth) : $at.after(depth));
    const node = dir < 0 ? $edge.nodeBefore : $edge.nodeAfter;
    if (node) return { pos: dir < 0 ? $edge.pos - node.nodeSize : $edge.pos, node };
    if (!LETS_OUT.has($at.node(depth - 1).type.name)) return null;
  }
  return null;
}

/** Backspace (-1) or Delete (1) at the edge of an embed on a line of its own picks it; the next press takes it out. */
export const pickEmbed =
  (dir: -1 | 1): Command =>
  (state, dispatch) => {
    const { selection } = state;
    if (!(selection instanceof TextSelection) || !selection.empty) return false;
    const { $from } = selection;
    const beside = besideEmbed(state);
    if (beside && beside.before === dir > 0) {
      dispatch?.(state.tr.setSelection(NodeSelection.create(state.doc, beside.from)).scrollIntoView());
      return true;
    }
    if (!beside && (!$from.parent.isTextblock || $from.parentOffset !== (dir < 0 ? 0 : $from.parent.content.size))) return false;
    const next = neighbour($from, dir);
    const tr = state.tr;
    if (beside) {
      // Away from the embed there is nothing of its line to take: an empty line there goes, else the caret goes on into the text.
      if (next && isBlankLine(next.node)) tr.delete(next.pos, next.pos + next.node.nodeSize);
      else {
        const text = Selection.findFrom(state.doc.resolve(dir < 0 ? beside.from : beside.to), dir, true);
        if (text) tr.setSelection(text);
      }
      dispatch?.(tr.scrollIntoView());
      return true;
    }
    if (!next || !isLoneEmbed(next.node)) return false;
    // An empty line beside it goes with the same press.
    const line = $from.before();
    const empty = isBlankLine($from.parent) && HOLDERS.has($from.node(-1).type.name);
    if (empty) tr.delete(line, $from.after());
    dispatch?.(tr.setSelection(NodeSelection.create(tr.doc, tr.mapping.map(next.pos))).scrollIntoView());
    return true;
  };

export const besideEmbeds = $prose(
  () =>
    new Plugin({
      key: new PluginKey("KASTEN_BESIDE_EMBEDS"),
      props: {
        handleKeyPress: (view, event) => write(view, String.fromCharCode(event.charCode)),
        // A picked embed: the key never reaches the browser.
        handleTextInput: (view, _from, _to, text) => view.state.selection instanceof NodeSelection && write(view, text),
        handleDOMEvents: {
          // What comes without a key, such as from the system's list of emoji.
          beforeinput(view, event) {
            if (event.inputType !== "insertText" || !event.data || view.composing || !write(view, event.data)) return false;
            event.preventDefault();
            return true;
          },
          compositionstart: (view) => void toLine(view),
          paste: (view) => void (view.editable && toLine(view)),
        },
      },
    }),
);
