// Highlights painted over a captured page's words. The editor is given the
// highlights (their words and what stands around them) and finds each one in
// its text, again once the typing pauses, by the same exact rules that place them
// everywhere else (anchor.ts); one that is not found is simply not painted,
// and the page's own text is never touched.

import "./paint.css";

import type { Node } from "@milkdown/kit/prose/model";
import { Plugin, PluginKey, type Transaction } from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet, type EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

import { whenIdle } from "../../lib/idle";
import type { TextAnchor } from "../../lib/vault/annotation-types";
import { placeHighlight } from "./anchor";
import { editorText, positionsOf } from "./doc-text";
import { markEvents } from "./mark-events";

/** A highlight to paint. */
export interface Painted {
  id: string;
  color: string;
  anchor: TextAnchor;
  /** The one being looked at: drawn stronger. */
  current?: boolean;
}

interface PaintState {
  list: readonly Painted[];
  decorations: DecorationSet;
}

type Change = { list: readonly Painted[] } | { placed: DecorationSet };

const key = new PluginKey<PaintState>("KASTEN_TEXT_HIGHLIGHTS");

const COLORS = ["yellow", "green", "blue", "pink", "purple"];

function decorate(doc: Node, list: readonly Painted[]): DecorationSet {
  if (list.length === 0) return DecorationSet.empty;
  const text = editorText(doc);
  const decorations: Decoration[] = [];
  for (const h of list) {
    const range = placeHighlight(h.anchor, text);
    const at = range && positionsOf(text, range);
    if (!at) continue;
    const color = COLORS.includes(h.color) ? h.color : "yellow";
    decorations.push(Decoration.inline(at.from, at.to, { class: `kasten-text-hl is-${color}${h.current ? " is-current" : ""}`, "data-highlight": h.id }, { inclusiveStart: false, inclusiveEnd: false, id: h.id }));
  }
  return DecorationSet.create(doc, decorations);
}

/** The highlight the caret is in or at the end of; of several, the one made last. */
export function markAt(view: EditorView): string | null {
  const { head } = view.state.selection;
  const found = key.getState(view.state)?.decorations.find(head, head).at(-1);
  return (found?.spec as { id?: string } | undefined)?.id ?? null;
}

/** `set` moved along with `tr`. One whose words were changed is taken off at once: it is not over what it was made for. */
function moved(set: DecorationSet, tr: Transaction): DecorationSet {
  const words = (doc: Node, from: number, to: number) => (from < to ? doc.textBetween(from, to, "\n", "\ufffc") : "");
  const next = set.map(tr.mapping, tr.doc);
  const back = tr.mapping.invert();
  return next.remove(next.find().filter((d) => words(tr.doc, d.from, d.to) !== words(tr.before, back.map(d.from, 1), back.map(d.to, -1))));
}

const places = (set: DecorationSet) =>
  set
    .find()
    .map((d) => `${d.from}-${d.to}`)
    .join();

/** How long the page stands still before its highlights are looked for again. */
const SETTLE_MS = 300;

export const annotationPaint = $prose(
  () =>
    new Plugin<PaintState>({
      key,
      state: {
        init: () => ({ list: [], decorations: DecorationSet.empty }),
        apply(tr, value, _old, state) {
          const change = tr.getMeta(key) as Change | undefined;
          if (change && "placed" in change) return { ...value, decorations: change.placed };
          if (change) return change.list.length === 0 && value.list.length === 0 ? value : { list: change.list, decorations: decorate(state.doc, change.list) };
          // Nothing to paint costs nothing, however the page is typed in.
          if (!tr.docChanged || value.list.length === 0) return value;
          return { ...value, decorations: moved(value.decorations, tr) };
        },
      },
      props: {
        decorations: (state) => key.getState(state)?.decorations,
        // The colour keys, a click on a highlight, Alt+Enter in one, and Ctrl+Z after one.
        handleDOMEvents: markEvents(markAt),
      },
      // Finding them reads the whole page, so it waits for a pause in the typing.
      view: (view) => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        let drop = () => {};
        const cancel = () => {
          clearTimeout(timer);
          drop();
        };
        const place = () => {
          const held = key.getState(view.state);
          if (!held || view.isDestroyed) return;
          const placed = decorate(view.state.doc, held.list);
          if (places(placed) !== places(held.decorations)) view.dispatch(view.state.tr.setMeta(key, { placed } satisfies Change).setMeta("addToHistory", false));
        };
        return {
          update(_view, before) {
            if (before.doc === view.state.doc || !key.getState(view.state)?.list.length) return;
            cancel();
            timer = setTimeout(() => {
              drop = whenIdle(place, 1000);
            }, SETTLE_MS);
          },
          destroy: cancel,
        };
      },
    }),
);

/** Gives the editor the highlights to paint (all of them, or none). */
export function setPainted(view: EditorView, list: readonly Painted[]): void {
  view.dispatch(view.state.tr.setMeta(key, { list } satisfies Change).setMeta("addToHistory", false));
}
