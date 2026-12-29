// `@2027-01-01` in a page written elsewhere is drawn as a day, like a link to
// it, and stays the plain text it is: its words come back while the caret or a
// selection touches them. Typed here with a space after it, it becomes the link
// the `@` menu writes.

import { InputRule } from "@milkdown/kit/prose/inputrules";
import type { Node } from "@milkdown/kit/prose/model";
import { Plugin, PluginKey, type EditorState, type Transaction } from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet, type EditorView } from "@milkdown/kit/prose/view";
import { $inputRule, $prose } from "@milkdown/kit/utils";

import { AT_DAY, dayFrom, isDay } from "../../../../lib/dates";
import { onNewDay } from "../../../../lib/use-today";
import { changedBlocks, type Span } from "../changed-span";
import { wordsOf } from "../cite/doc-groups";
import { citationGroups } from "../cite/scan";
import { linkHowOf, linksOf, type LinkHow, type LinkProvider } from "../links";
import { el } from "../ui/dom";
import { closeCalendar, drawDay, goToDay, toggleCalendar } from "./date-mention";

/** An `@day` in document positions: `from` is the `@`. */
interface AtDate {
  from: number;
  to: number;
  day: string;
}

/** The `@day`s in the text blocks between `from` and `to`, outside code, links and citations. */
export function atDates(doc: Node, from = 0, to = doc.content.size): AtDate[] {
  const out: AtDate[] = [];
  doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isTextblock) return true;
    if (node.type.spec.code || !node.textContent.includes("@")) return false;
    const { text, at } = wordsOf(node, pos);
    const found = [...text.matchAll(AT_DAY)].filter((m) => isDay(m[1]!));
    const cited = found.length > 0 ? citationGroups(text) : [];
    for (const { index, 0: source, 1: day } of found) {
      if (cited.some((group) => index > group.from && index < group.to)) continue;
      out.push({ from: at[index]!, to: at[index + source.length - 1]! + 1, day: day! });
    }
    return false;
  });
  return out;
}

/** `old` after a change: those outside `span` moved along, those inside read again. */
function reread(old: readonly AtDate[], tr: Transaction, span: Span): AtDate[] {
  const kept = old.map((d) => ({ ...d, from: tr.mapping.map(d.from, 1), to: tr.mapping.map(d.to, 1) })).filter((d) => d.from < span.from || d.to > span.to);
  return kept.concat(atDates(tr.doc, span.from, span.to)).sort((a, b) => a.from - b.from);
}

interface AtDatesState {
  dates: AtDate[];
  /** The page has the keyboard: a day at the cursor of a page one only reads stays in words. */
  focused: boolean;
  /** Which of them the selection touches, so a move that changes none draws nothing. */
  editing: string;
  decorations: DecorationSet;
}

const key = new PluginKey<AtDatesState>("KASTEN_AT_DATES");

const touched = (date: AtDate, { selection }: Pick<EditorState, "selection">) => selection.from <= date.to && selection.to >= date.from;
const editingOf = (dates: readonly AtDate[], state: Pick<EditorState, "selection">, focused: boolean) => (focused ? dates.flatMap((d, i) => (touched(d, state) ? [i] : [])).join() : "");

function chip(view: EditorView, getPos: () => number | undefined, day: string, links: () => LinkProvider): HTMLElement {
  const dom = el("span", "", { contentEditable: "false" });
  drawDay(dom, day);
  const pick = (next: string) => {
    const from = getPos();
    if (from === undefined || view.state.doc.textBetween(from, Math.min(from + 11, view.state.doc.content.size)) !== `@${day}`) return;
    view.dispatch(view.state.tr.insertText(next, from + 1, from + 11));
  };
  const open = (how: LinkHow) => goToDay(links(), day, how);
  dom.addEventListener("mousedown", (event) => {
    if (event.button !== 0 && event.button !== 1) return;
    event.preventDefault();
    const how = linkHowOf(event);
    if (how !== "here" || !view.editable) return open(how);
    toggleCalendar(dom, day, { pick, open, focus: () => view.focus() });
  });
  return dom;
}

function decorate(state: Pick<EditorState, "doc" | "selection">, dates: readonly AtDate[], focused: boolean, links: () => LinkProvider): DecorationSet {
  if (dates.length === 0) return DecorationSet.empty;
  const marks = dates
    .filter((date) => !focused || !touched(date, state))
    .flatMap(({ from, to, day }) => [
      Decoration.inline(from, to, { class: "kasten-day-src" }),
      // Today is part of the key: on another day every one is drawn again.
      Decoration.widget(from, (view, getPos) => chip(view, getPos, day, links), { side: -1, key: `at:${day}:${dayFrom(0)}`, stopEvent: () => true, ignoreSelection: true }),
    ]);
  return DecorationSet.create(state.doc, marks);
}

export const atDatesPlugin = $prose((ctx) => {
  const links = () => linksOf(ctx);
  const draw = (state: Pick<EditorState, "doc" | "selection">, dates: AtDate[], focused: boolean): AtDatesState => ({ dates, focused, editing: editingOf(dates, state, focused), decorations: decorate(state, dates, focused, links) });
  return new Plugin<AtDatesState>({
    key,
    state: {
      init: (_config, state) => draw(state, atDates(state.doc), false),
      apply: (tr, old, _before, state) => {
        const asked = tr.getMeta(key) as "day" | "focus" | "blur" | undefined;
        // What is typed is typed with the keyboard here, whether its coming was told or not.
        const focused = asked === "focus" ? true : asked === "blur" ? false : old.focused;
        if (!tr.docChanged && !tr.selectionSet && !asked) return old;
        const span = changedBlocks(tr);
        const dates = span ? reread(old.dates, tr, span) : old.dates;
        if (!span && asked !== "day" && editingOf(dates, state, focused) === old.editing) return focused === old.focused ? old : { ...old, focused };
        return draw(state, dates, focused);
      },
    },
    props: { decorations: (state) => key.getState(state)?.decorations },
    view: (view) => {
      const stop = onNewDay(() => {
        if (key.getState(view.state)?.dates.length) view.dispatch(view.state.tr.setMeta(key, "day"));
      });
      // Told a moment later: a press first puts the cursor where it goes.
      let soon = 0;
      const tell = () => {
        clearTimeout(soon);
        soon = window.setTimeout(() => {
          // An editor that is only kept ready stands in no window yet, so nobody is in it.
          const focused = view.dom.isConnected && view.hasFocus();
          if (!view.isDestroyed && key.getState(view.state)?.focused !== focused) view.dispatch(view.state.tr.setMeta(key, focused ? "focus" : "blur").setMeta("addToHistory", false));
        }, 30);
      };
      view.dom.addEventListener("focus", tell);
      view.dom.addEventListener("blur", tell);
      tell();
      return {
        destroy: () => {
          stop();
          clearTimeout(soon);
          view.dom.removeEventListener("focus", tell);
          view.dom.removeEventListener("blur", tell);
          closeCalendar(view.dom);
        },
      };
    },
  });
});

/** `@2027-01-01` and a space, typed: the link to that day. */
export const atDateInputRule = $inputRule(
  () =>
    new InputRule(/(?<![^\s(])@(\d{4}-\d{2}-\d{2})\s$/, (state, match, start, end) => {
      const type = state.schema.nodes.wiki_link;
      if (!type || !isDay(match[1]!) || state.doc.resolve(start).marks().some((m) => m.type.name === "inlineCode")) return null;
      return state.tr.replaceWith(start, end, [type.create({ value: match[1]!, embed: false }), state.schema.text(" ")]);
    }),
);
