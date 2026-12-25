// "Turn into": changes the block at the selection into another kind, the way
// Notion does from the slash menu and the block menu. Each change is one
// transaction, so it undoes in one step.

import { lift, setBlockType, wrapIn } from "@milkdown/kit/prose/commands";
import { Fragment, type Node, type Schema } from "@milkdown/kit/prose/model";
import { liftListItem } from "@milkdown/kit/prose/schema-list";
import { EditorState, Selection, TextSelection, type Command, type Transaction } from "@milkdown/kit/prose/state";

import { isBlankBody, titleIn } from "../blocks/titles";
import type { BlockKind } from "./catalog";
import { joinListAround } from "./join-lists";
import { sourceText } from "./source-text";

/** Runs commands one after another into a single transaction; null if one fails. */
export function chain(state: EditorState, commands: Command[], tr: Transaction = state.tr): Transaction | null {
  for (const command of commands) {
    // A plugin-free state, so no plugin appends steps the transaction lacks.
    const current = EditorState.create({ schema: state.schema, doc: tr.doc, selection: tr.selection, storedMarks: tr.storedMarks });
    let result = null as Transaction | null;
    if (!command(current, (t) => (result = t))) return null;
    if (!result) continue;
    for (const step of result.steps) tr.step(step);
    if (result.selectionSet) tr.setSelection(Selection.fromJSON(tr.doc, result.selection.toJSON()));
    if (result.storedMarksSet) tr.setStoredMarks(result.storedMarks);
  }
  return tr;
}

/** Runs a command that may have nothing to do, such as setting a type the block already has. */
const optional =
  (command: Command): Command =>
  (state, dispatch) => {
    command(state, dispatch);
    return true;
  };

/** Moves the text block at the selection out of every list around it. */
const liftOutOfList: Command = (state, dispatch) => {
  const item = state.schema.nodes.list_item!;
  let tr = state.tr;
  for (let depth = 0; depth < 32; depth++) {
    const { $from } = tr.selection;
    if ($from.depth < 2 || $from.node(-1).type !== item) break;
    const next = chain(state, [liftListItem(item)], tr);
    if (!next) break;
    tr = next;
  }
  if (!tr.docChanged) return false;
  dispatch?.(tr);
  return true;
};

const setChecked =
  (checked: boolean): Command =>
  (state, dispatch) => {
    const { $from } = state.selection;
    const item = $from.node(-1);
    if (item.type !== state.schema.nodes.list_item) return false;
    dispatch?.(state.tr.setNodeMarkup($from.before(-1), undefined, { ...item.attrs, checked }));
    return true;
  };

/** Changes the list item at the selection in place: its list's type, or its checkbox. */
function retypeListItem(kind: "bullet" | "numbered" | "todo"): Command {
  return (state, dispatch) => {
    const nodes = state.schema.nodes;
    const { $from } = state.selection;
    const itemPos = $from.before(-1);
    const list = $from.node(-2);
    const listPos = $from.before(-2);
    const tr = state.tr;
    const ordered = kind === "numbered";
    const listType = ordered ? nodes.ordered_list! : nodes.bullet_list!;
    // Markdown lists hold one kind of marker, so the whole list changes.
    if (kind !== "todo" && list.type !== listType) {
      tr.setNodeMarkup(listPos, listType, ordered ? { order: 1, spread: list.attrs.spread } : { spread: list.attrs.spread });
      list.forEach((item, offset, index) => {
        const label = ordered ? `${index + 1}.` : "•";
        tr.setNodeMarkup(listPos + 1 + offset, undefined, { ...item.attrs, listType: ordered ? "ordered" : "bullet", label });
      });
    }
    const item = tr.doc.nodeAt(itemPos)!;
    const checked = kind === "todo" ? (typeof item.attrs.checked === "boolean" ? item.attrs.checked : false) : null;
    if (item.attrs.checked !== checked) tr.setNodeMarkup(itemPos, undefined, { ...item.attrs, checked });
    dispatch?.(tr);
    return true;
  };
}

/** Text as a title holds it: on one line. */
export function oneLine(schema: Schema, content: Fragment): Fragment {
  const kids: Node[] = [];
  content.forEach((node) => {
    if (node.type.name === "hardbreak") kids.push(schema.text(" ", node.marks));
    else kids.push(node.isText && node.text!.includes("\n") ? schema.text(node.text!.replace(/\n/g, " "), node.marks) : node);
  });
  return Fragment.fromArray(kids);
}

/** A toggle titled with `title`, holding `body` or an empty line. */
export function toggleOf(schema: Schema, title: Fragment, body: readonly Node[] = [], open = false): Node {
  const { toggle, toggle_title, paragraph } = schema.nodes;
  return toggle!.create({ open }, [toggle_title!.create(null, oneLine(schema, title)), ...(body.length > 0 ? body : [paragraph!.create()])]);
}

/** Replaces the text block with a toggle titled with its text, the caret where it was in it. The `under` blocks after it go inside. */
const replaceWithToggle = (under: number): Command => (state, dispatch) => {
  const { $from } = state.selection;
  const start = $from.before();
  const body = Array.from({ length: under }, (_, i) => $from.node(-1).child($from.index(-1) + 1 + i));
  const end = $from.after() + body.reduce((sum, node) => sum + node.nodeSize, 0);
  const tr = state.tr.replaceWith(start, end, toggleOf(state.schema, $from.parent.content, body, under > 0));
  tr.setSelection(TextSelection.create(tr.doc, start + 2 + $from.parentOffset));
  dispatch?.(tr);
  return true;
};

/** Turns the text block into code or a formula, its links and formatting written out as Markdown: these hold characters only. */
const toSource =
  (name: "code_block" | "math_block"): Command =>
  (state, dispatch) => {
    const { $from } = state.selection;
    const type = state.schema.nodes[name]!;
    if ($from.parent.type === type) return true;
    const text = sourceText($from.parent.content, name === "math_block");
    const tr = state.tr.replaceWith($from.before(), $from.after(), type.create(null, text ? state.schema.text(text) : null));
    dispatch?.(tr.setSelection(TextSelection.create(tr.doc, $from.before() + 1 + Math.min($from.parentOffset, text.length))));
    return true;
  };

/** A heading is one line: the breaks of a line becoming one turn into spaces. */
const breaksToSpaces: Command = (state, dispatch) => {
  const { $from } = state.selection;
  const tr = state.tr;
  $from.parent.forEach((node, offset) => {
    if (node.type.name === "hardbreak") tr.replaceWith($from.start() + offset, $from.start() + offset + 1, state.schema.text(" ", node.marks));
  });
  if (tr.docChanged) dispatch?.(tr);
  return true;
};

/** A line that became an item goes on with the lists beside it. */
const withListsBeside: Command = (state, dispatch) => {
  dispatch?.(joinListAround(state.tr));
  return true;
};

/** Code or a formula as text keeps its lines, each on a line of its own. */
const toText: Command = (state, dispatch) => {
  const { $from } = state.selection;
  const { paragraph } = state.schema.nodes;
  if (!$from.parent.type.spec.code || !$from.parent.textContent.includes("\n")) return optional(setBlockType(paragraph!))(state, dispatch);
  const tr = state.tr.replaceWith($from.before(), $from.after(), paragraph!.create(null, state.schema.text($from.parent.textContent)));
  dispatch?.(tr.setSelection(TextSelection.create(tr.doc, $from.pos)));
  return true;
};

/** What kind of block the text block at the selection belongs to, if it is one "Turn into" knows. */
export function blockKindAt(state: EditorState): BlockKind | null {
  const nodes = state.schema.nodes;
  const { $from } = state.selection;
  const block = $from.parent;
  if (!block.isTextblock || $from.depth < 1) return null;
  const parent = $from.node(-1);
  if (parent.type === nodes.list_item && $from.index(-1) === 0) {
    if (typeof parent.attrs.checked === "boolean") return "todo";
    return $from.node(-2).type === nodes.ordered_list ? "numbered" : "bullet";
  }
  if (parent.type === nodes.blockquote) return "quote";
  if (block.type === nodes.paragraph) return "text";
  if (block.type === nodes.code_block) return block.attrs.language === "LaTeX" ? null : "code";
  if (block.type === nodes.math_block) return "math";
  if (block.type === nodes.heading) {
    const level = Number(block.attrs.level);
    return level >= 1 && level <= 3 ? (`h${level}` as BlockKind) : null;
  }
  return null;
}

function commandsFor(state: EditorState, kind: BlockKind): Command[] | null {
  const nodes = state.schema.nodes;
  const { $from } = state.selection;
  if (!$from.parent.isTextblock || $from.depth < 1) return null;
  const parent = $from.node(-1);
  const inItem = parent.type === nodes.list_item && $from.index(-1) === 0;
  const inQuote = parent.type === nodes.blockquote;
  const isList = kind === "bullet" || kind === "numbered" || kind === "todo";
  if (isList && inItem) return [retypeListItem(kind)];
  if (kind === "quote" && inQuote) return [];

  const commands: Command[] = [];
  if (inItem) commands.push(liftOutOfList);
  else if (inQuote) commands.push(lift);
  switch (kind) {
    case "text":
      commands.push(toText);
      break;
    case "h1":
    case "h2":
    case "h3":
      commands.push(breaksToSpaces, optional(setBlockType(nodes.heading!, { level: Number(kind[1]) })));
      break;
    case "code":
      commands.push(toSource("code_block"));
      break;
    case "math":
      commands.push(toSource("math_block"));
      break;
    case "bullet":
      commands.push(toText, wrapIn(nodes.bullet_list!));
      break;
    case "numbered":
      commands.push(toText, wrapIn(nodes.ordered_list!));
      break;
    case "todo":
      commands.push(toText, wrapIn(nodes.bullet_list!), setChecked(false));
      break;
    case "quote":
      commands.push(toText, wrapIn(nodes.blockquote!));
      break;
    case "callout":
      commands.push(toText, wrapIn(nodes.callout!, { kind: "tip", fold: "" }));
      break;
    case "toggle":
      // What is under an item of the outermost list goes into the toggle with it.
      commands.push(replaceWithToggle(inItem && $from.depth >= 3 && $from.node(-3).type !== nodes.list_item ? parent.childCount - 1 : 0));
      break;
  }
  if (isList) commands.push(withListsBeside);
  return commands;
}

/** Turns the text block at the selection into `kind`. */
export function turnInto(kind: BlockKind): Command {
  return (state, dispatch) => {
    const commands = commandsFor(state, kind);
    const tr = commands && chain(state, commands);
    if (!tr) return false;
    dispatch?.(tr.scrollIntoView());
    return true;
  };
}

/** Replaces the callout, toggle or quote at `pos` with its body, keeping a
 * non-empty title as the first paragraph; the caret goes to the first block. */
export function unwrapContainer(pos: number): Command {
  return (state, dispatch) => {
    const node = state.doc.nodeAt(pos);
    if (!node || !["callout", "toggle", "blockquote"].includes(node.type.name)) return false;
    const blocks: Node[] = [];
    const title = titleIn(node);
    if (title && title.content.size > 0) blocks.push(state.schema.nodes.paragraph!.create(null, title.content));
    if (blocks.length === 0 || !isBlankBody(node)) node.forEach((child) => void (child !== title && blocks.push(child)));
    const tr = state.tr.replaceWith(pos, pos + node.nodeSize, blocks);
    tr.setSelection(Selection.near(tr.doc.resolve(pos + 1)));
    dispatch?.(tr);
    return true;
  };
}
