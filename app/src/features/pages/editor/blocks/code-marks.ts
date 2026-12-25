// What the find bar looks for, marked in a block of code too: its text is the
// code editor's own, so the page's marks do not reach it by themselves.

import type { Extension } from "@codemirror/state";
import { Decoration, EditorView } from "@codemirror/view";

import type { CodeMatch } from "../find/find";

const other = Decoration.mark({ class: "kasten-find-match" });
const current = Decoration.mark({ class: "kasten-find-match is-current" });

export interface CodeMarks {
  extension: Extension;
  /** Marks these places in `code`, the block's editor while it has one, and no others. A new editor starts with them. */
  show(matches: readonly CodeMatch[], code: EditorView | undefined): void;
}

export function codeMarks(): CodeMarks {
  let shown: readonly CodeMatch[] = [];
  return {
    extension: EditorView.decorations.of((view) => {
      const { length } = view.state.doc;
      return Decoration.set(shown.filter((m) => m.from < m.to && m.to <= length).map((m) => (m.current ? current : other).range(m.from, m.to)));
    }),
    show(matches, code) {
      if (matches.length === 0 && shown.length === 0) return;
      shown = matches;
      // Nothing changes in the code: it is only drawn again.
      code?.dispatch({});
    },
  };
}
