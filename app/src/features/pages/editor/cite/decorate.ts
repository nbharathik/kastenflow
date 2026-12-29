// Citation chips, drawn by the editor and never written to the page. A
// citation stays plain text in the document (`[@key]`, `[see @a; @b, p. 4]`),
// so the Markdown opens and saves byte for byte; the editor hides its words
// and shows a chip in their place ("Vaswani et al., 2017"), with a card on
// hover. The words come back, to be edited, while the caret or a selection
// touches the citation. A key the bibliography lacks is drawn as the key, in a
// warning colour. No node, mark or schema is added.

import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet, type EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

import { shortAuthors, shorten, workOf } from "../../../references/labels";
import { openReference } from "../../../references/requests";
import { el } from "../ui/dom";
import { bookReady, ensureBook, lookup, onBook } from "./book";
import { cardOwner, hideCard, scheduleCard, scheduleHide } from "./card";
import { changedBlocks, remarked, type Span } from "../changed-span";
import { groupAt, rescanGroups, scanDoc, type DocGroup } from "./doc-groups";
import { groupLabel } from "./label";
import { registerCiter } from "./registry";
import { startCitePick } from "./cite-pick";

import "./cite.css";

interface CiteState {
  groups: DocGroup[];
  /** Which groups the selection touches (their words show), so a move that changes none draws nothing. */
  editing: string;
  decorations: DecorationSet;
}

/** Whether the selection is in or beside a group: its words show then. */
const isEdited = (g: DocGroup, selection: EditorState["selection"]) => selection.from <= g.to && selection.to >= g.from;

function editingOf(groups: readonly DocGroup[], selection: EditorState["selection"]): string {
  let out = "";
  groups.forEach((g, i) => {
    if (isEdited(g, selection)) out += `${i},`;
  });
  return out;
}

const key = new PluginKey<CiteState>("KASTEN_CITE");

/** Who and when a key's work is, for a chip. */
function nameOf(citeKey: string): { who: string; year: string } | null {
  const found = lookup(citeKey);
  if (!found) return null;
  const work = workOf(found.entry);
  return { who: shortAuthors(work) || shorten(work.title, 40) || citeKey, year: work.year };
}

/** Where `pos` is on screen; the editor's corner when there is no layout (tests) or the position is stale. */
function anchorAt(view: EditorView, pos: number) {
  try {
    return view.coordsAtPos(pos);
  } catch {
    return view.dom.getBoundingClientRect();
  }
}

/** The chip for a group: its label, and its listeners. */
function chip(view: EditorView, getPos: () => number | undefined, group: DocGroup, label: string, missing: boolean): HTMLElement {
  const keys = group.items.map((i) => i.key);
  const span = el("span", `kasten-cite${missing ? " is-missing" : ""}`, { textContent: label });
  span.contentEditable = "false";
  span.dataset.citeKeys = keys.join(" ");
  span.setAttribute("role", "img");
  span.setAttribute("aria-label", `Citation: ${label}`);
  span.addEventListener("mouseenter", () => scheduleCard(span, () => span.getBoundingClientRect(), keys));
  span.addEventListener("mouseleave", () => scheduleHide());
  span.addEventListener("mousedown", (event) => {
    event.preventDefault();
    hideCard();
    // Ctrl or Cmd with a click follows the citation, as it does a link.
    if (event.ctrlKey || event.metaKey) {
      openReference(keys[0]!);
      return;
    }
    // A plain click opens the citation's words for editing, with the caret at their end.
    const pos = getPos();
    if (pos === undefined) return;
    const at = Math.min(pos + (group.to - group.from) - 1, view.state.doc.content.size);
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, at)));
    view.focus();
  });
  return span;
}

/** What is drawn for `groups`: a chip each, or the words of one that is edited. */
function marksOf(groups: readonly DocGroup[], selection: EditorState["selection"]): Decoration[] {
  const marks: Decoration[] = [];
  for (const group of groups) {
    // The words are shown while the caret or a selection is in or beside the citation.
    if (isEdited(group, selection)) {
      marks.push(Decoration.inline(group.from, group.to, { class: "kasten-cite-src is-editing" }));
      continue;
    }
    const names = group.items.map((i) => nameOf(i.key));
    const missing = names.some((n) => n === null);
    const label = groupLabel(
      group.source,
      group.items.map((i) => ({ key: i.key, at: i.at - group.from, keyTo: i.to - group.from, suppress: i.suppress })),
      nameOf,
    );
    marks.push(Decoration.inline(group.from, group.to, { class: "kasten-cite-src" }));
    marks.push(
      Decoration.widget(group.from, (view, getPos) => chip(view, getPos, group, label, missing && bookReady()), {
        side: -1,
        key: `cite:${missing && bookReady()}:${label}`,
        stopEvent: () => true,
        ignoreSelection: true,
      }),
    );
  }
  return marks;
}

function decorate({ doc, selection }: Pick<EditorState, "doc" | "selection">, groups: readonly DocGroup[]): DecorationSet {
  return groups.length === 0 ? DecorationSet.empty : DecorationSet.create(doc, marksOf(groups, selection));
}

/** `old` after `tr`: what was drawn moves along, and only the groups in the changed blocks, and those the selection came to
 * or left, are drawn again. */
function redrawn(old: CiteState, groups: readonly DocGroup[], tr: Transaction, span: Span | null, before: EditorState, state: EditorState): DecorationSet {
  const { selection } = state;
  const wereOpen = new Set(old.groups.filter((g) => isEdited(g, before.selection)).map((g) => tr.mapping.map(g.from, 1)));
  const inSpan = (g: DocGroup) => span !== null && g.from >= span.from && g.to <= span.to;
  const again = groups.filter((g) => inSpan(g) || wereOpen.has(g.from) !== isEdited(g, selection));
  return remarked(old.decorations.map(tr.mapping, tr.doc), tr.doc, span ? [span, ...again] : again, marksOf(again, selection));
}

export const citeState = (state: EditorState): CiteState | undefined => key.getState(state);

/** Draws the citations of the page as chips; adds the citation menu to the palette's reach. */
export const citePlugin = $prose(
  () =>
    new Plugin<CiteState>({
      key,
      state: {
        init: (_config, state) => {
          const groups = scanDoc(state.doc);
          return { groups, editing: editingOf(groups, state.selection), decorations: decorate(state, groups) };
        },
        apply: (tr, old, before, state) => {
          const asked = tr.getMeta(key) !== undefined;
          if (!tr.docChanged && !tr.selectionSet && !asked) return old;
          // Only the blocks the change touched are read again; the other groups are moved along.
          const span = changedBlocks(tr);
          const groups = span ? rescanGroups(old.groups, tr, span) : old.groups;
          const editing = editingOf(groups, state.selection);
          // A caret that moves between words, outside every citation, draws nothing new.
          if (!span && !asked && editing === old.editing) return old;
          // What the bibliography says changed: every label may have.
          const decorations = asked ? decorate(state, groups) : redrawn(old, groups, tr, span, before, state);
          return { groups, editing, decorations };
        },
      },
      props: {
        decorations: (state) => key.getState(state)?.decorations,
        // Ctrl or Cmd with Enter, in a citation, opens the reference: the keyboard's way of following a chip.
        handleKeyDown(view, event) {
          if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return false;
          const { selection } = view.state;
          if (!selection.empty) return false;
          const group = groupAt(key.getState(view.state)?.groups ?? [], selection.from);
          if (!group) return false;
          const item = group.items.find((i) => selection.from >= i.at && selection.from <= i.to) ?? group.items[0];
          if (!item) return false;
          hideCard();
          openReference(item.key);
          return true;
        },
      },
      view: (view) => {
        // The card the caret asks for is this editor's own.
        const caret = {};
        let watching: DocGroup | undefined;
        const note = (before?: EditorState) => {
          const state = view.state;
          const groups = key.getState(state)?.groups ?? [];
          if (groups.length > 0) ensureBook();
          const { selection } = state;
          const inside = selection.empty ? groups.find((g) => selection.from > g.from && selection.from < g.to) : undefined;
          // Who types in the page is not reading a card, also when the pointer rests on its chip.
          if (before && before.doc !== state.doc && (cardOwner() === caret || view.hasFocus())) hideCard();
          if (inside) {
            watching = inside;
            scheduleCard(caret, () => anchorAt(view, inside.from), inside.items.map((i) => i.key), 700);
          } else if (watching) {
            watching = undefined;
            if (cardOwner() === caret) scheduleHide();
          }
        };
        const unwatch = onBook(() => view.dispatch(view.state.tr.setMeta(key, "book")));
        const forget = registerCiter({
          dom: view.dom,
          insert: () => {
            if (!view.editable) return false;
            startCitePick(view);
            return true;
          },
        });
        note();
        return {
          update: (_view, before) => note(before),
          destroy: () => {
            unwatch();
            forget();
            if (cardOwner() === caret) hideCard();
          },
        };
      },
    }),
);
