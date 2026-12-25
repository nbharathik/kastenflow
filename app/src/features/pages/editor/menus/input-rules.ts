// Runs the typing rules (`- ` makes a list, `**x**` makes bold). Two things
// differ from ProseMirror's own: the typed characters go in first and the rule
// is a change of its own after them, so one Ctrl+Z gives back exactly what was
// typed; and the Enter or space people type out of habit after `---` is taken
// as part of it.

import { closeHistory, undo } from "@milkdown/kit/prose/history";
import type { InputRule } from "@milkdown/kit/prose/inputrules";
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

import { inList, joinListAround } from "./join-lists";

/** What a rule keeps to itself in ProseMirror's types. */
interface RuleParts {
  match: RegExp;
  handler(state: EditorState, match: RegExpMatchArray, start: number, end: number): Transaction | null;
}

/** Set by the rule for `---`: the space or Enter typed next belongs to it. */
export const DIVIDER_META = "kasten-divider-typed";

/** What the last change was, until the next: a divider typed, or characters of a line replaced. */
type Last = "divider" | "inline" | null;

const key = new PluginKey<Last>("KASTEN_INPUT_RULES");

/** How much of the line before the caret a rule may look at. */
const REACH = 500;

/** An opening back tick with its closing one still to come: a pair of them is code already. */
const OPEN_CODE = /(?:^|[\s([{"'*_~=])`(?![`\s])[^`]*$/;

/** Whether the words at the end of `before` are code being typed, in which `[[x]]`, `__x__` and `->` stay as they are. */
export const inOpenCode = (before: string): boolean => OPEN_CODE.test(before.replace(/`[^`]+`/g, "x"));

function run(view: EditorView, from: number, to: number, text: string, rules: readonly RuleParts[]): boolean {
  if (view.composing) return false;
  const { state } = view;
  const $from = state.doc.resolve(from);
  if ($from.parent.type.spec.code) return false;
  const line = $from.parent.textBetween(Math.max(0, $from.parentOffset - REACH), $from.parentOffset, undefined, "\ufffc");
  if (text !== "`" && inOpenCode(line)) return false;
  const before = line + text;
  for (const rule of rules) {
    const match = rule.match.exec(before);
    if (!match?.[0]) continue;
    const start = from - (match[0].length - text.length);
    if (!rule.handler(state, match, start, to)) continue;
    if (text !== "" && text !== "\n") view.dispatch(state.tr.insertText(text, from, to));
    const typed = text === "\n" ? 0 : text.length;
    const tr = rule.handler(view.state, match, start, from + typed + (typed === 0 ? to - from : 0));
    // The rule passed with the text about to be typed; should it not with the text there, that text simply stays.
    if (!tr) return true;
    // A line that became an item goes on with the lists beside it.
    if (inList(tr.selection.$from) && !inList($from)) joinListAround(tr);
    const $now = tr.selection.$from;
    const inline = $now.depth === $from.depth && $now.parent.hasMarkup($from.parent.type, $from.parent.attrs, $from.parent.marks);
    view.dispatch(closeHistory(tr).setMeta(key, tr.getMeta(DIVIDER_META) ? "divider" : inline ? "inline" : null));
    return true;
  }
  return false;
}

/** The space or Enter after a divider made by typing `---`, which is already done. */
const isSpareKey = (view: EditorView, typed: string): boolean => (typed === " " || typed === "\n") && key.getState(view.state) === "divider";

export function inputRules(rules: readonly InputRule[]): Plugin {
  const parts = rules as unknown as readonly RuleParts[];
  return new Plugin<Last>({
    key,
    state: {
      init: () => null,
      apply(tr, last) {
        const made = tr.getMeta(key) as Last | undefined;
        if (made !== undefined) return made;
        return last && (tr.docChanged || tr.selectionSet) ? null : last;
      },
    },
    props: {
      handleTextInput: (view, from, to, text) => {
        if (from === to && isSpareKey(view, text)) {
          view.dispatch(view.state.tr.setSelection(view.state.selection));
          return true;
        }
        return run(view, from, to, text, parts);
      },
      handleDOMEvents: {
        // Words from an input method go in without the rules seeing them; they look once it is done.
        compositionend: (view) => {
          setTimeout(() => {
            if (view.isDestroyed || !(view.state.selection instanceof TextSelection)) return;
            const { $cursor } = view.state.selection;
            if ($cursor) run(view, $cursor.pos, $cursor.pos, "", parts);
          });
          return false;
        },
      },
      handleKeyDown(view, event) {
        // Backspace right after `->` became an arrow gives the characters back.
        if (event.key === "Backspace" && key.getState(view.state) === "inline") return undo(view.state, view.dispatch);
        if (event.key !== "Enter" || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey || !(view.state.selection instanceof TextSelection)) return false;
        const { $cursor } = view.state.selection;
        if (!$cursor) return false;
        if (isSpareKey(view, "\n")) {
          view.dispatch(view.state.tr.setSelection(view.state.selection));
          return true;
        }
        return run(view, $cursor.pos, $cursor.pos, "\n", parts);
      },
    },
  });
}
