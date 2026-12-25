// Marks the sentence being read in the page: a decoration, so the document,
// its file and its undo never know. The places of all the sentences follow
// what is typed while they are read.

import { Plugin, PluginKey } from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet, type EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

import { registerReadable } from "./registry";
import "./aloud-mark.css";

/** Where a sentence stands; `block` when it is a whole block. */
export interface Place {
  from: number;
  to: number;
  block?: true;
}

interface MarkState {
  places: readonly Place[];
  at: number;
  drawn: DecorationSet;
}

type Meta = { places: readonly Place[] } | { at: number };

const key = new PluginKey<MarkState>("kasten-aloud");
const NOTHING: MarkState = { places: [], at: -1, drawn: DecorationSet.empty };
const SPEAKING = { class: "kasten-aloud-now" };

export const aloudPlugin = $prose(
  () =>
    new Plugin<MarkState>({
      key,
      state: {
        init: () => NOTHING,
        apply(tr, old) {
          const meta = tr.getMeta(key) as Meta | undefined;
          if (meta && "places" in meta) return { ...NOTHING, places: meta.places };
          if (!meta && (!tr.docChanged || old.places.length === 0)) return old;
          const places = tr.docChanged ? old.places.map((p) => ({ ...p, from: tr.mapping.map(p.from, 1), to: tr.mapping.map(p.to, -1) })) : old.places;
          const at = meta ? meta.at : old.at;
          const now = places[at];
          const drawn = now && now.from < now.to ? DecorationSet.create(tr.doc, [now.block ? Decoration.node(now.from, now.to, SPEAKING) : Decoration.inline(now.from, now.to, SPEAKING)]) : DecorationSet.empty;
          return { places, at, drawn };
        },
      },
      props: { decorations: (state) => key.getState(state)?.drawn },
      view: (view) => {
        let put = false;
        const focused = () => {
          put = true;
        };
        view.dom.addEventListener("focus", focused);
        const forget = registerReadable({ view, caretPut: () => put });
        return {
          destroy: () => {
            view.dom.removeEventListener("focus", focused);
            forget();
          },
        };
      },
    }),
);

const send = (view: EditorView, meta: Meta) => view.dispatch(view.state.tr.setMeta(key, meta).setMeta("addToHistory", false));

/** Takes the places of the sentences to be read; none ends the reading. */
export const setPlaces = (view: EditorView, places: readonly Place[]): void => send(view, { places });

/** Marks sentence `at`. Not while a word is being composed there: drawing would break it off. */
export function markSentence(view: EditorView, at: number): void {
  if (!view.composing) send(view, { at });
}

/** Where sentence `at` stands now; null when its words were taken out. */
export function placeNow(view: EditorView, at: number): Place | null {
  const place = key.getState(view.state)?.places[at];
  return place && place.from < place.to ? place : null;
}
