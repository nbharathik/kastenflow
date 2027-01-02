// Mod+F and Mod+Alt+F on a page. Apart from the find bar (FindBar.tsx), whose
// code loads when it is first opened.

import type { Crepe } from "@milkdown/crepe";
import { editorViewCtx } from "@milkdown/kit/core";
import { useEffect, type RefObject } from "react";

import { firstVisible } from "../../../../shell/visible-dom";
import { openedAt } from "./find";

export interface FindOpen {
  replace: boolean;
  /** The selected text, or the words the page was opened at, to look for at once. */
  seed: string;
  /** Counts each Mod+F, so a second one takes focus back to the bar. */
  opened: number;
  /** Whether `seed` is being typed right now, so that the next letter goes after it. */
  typed?: boolean;
  /** Whether the person went elsewhere before the bar was here: it then leaves the focus where it is. */
  left?: boolean;
}

/** Opens the find bar on Mod+F when the keys are meant for this page: focus
 * is in it, or nowhere and this is the focused pane's first page. */
export function useFindKeys(root: RefObject<HTMLElement | null>, crepe: RefObject<Crepe | null>, open: (update: (was: FindOpen | null) => FindOpen) => void): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.code !== "KeyF" || event.defaultPrevented) return;
      const el = root.current;
      const editor = crepe.current;
      if (!el || !editor) return;
      const active = document.activeElement;
      const first = firstVisible(".kasten-pane.is-focused .kasten-page-editor") ?? firstVisible(".kasten-page-editor");
      const here = active && active !== document.body ? (el.closest(".kasten-page") ?? el).contains(active) : first === el;
      if (!here) return;
      event.preventDefault();
      const view = editor.editor.ctx.get(editorViewCtx);
      const { state } = view;
      const picked = state.doc.textBetween(state.selection.from, state.selection.to, "\n");
      open((was) => ({
        replace: event.altKey || (was?.replace ?? false),
        seed: picked && !picked.includes("\n") ? picked : (was?.seed ?? openedAt(view) ?? ""),
        opened: (was?.opened ?? 0) + 1,
      }));
    };
    // The editor of a code block would open a search of its own, for that block alone: the page's comes first.
    const inCode = (event: KeyboardEvent) => {
      if (event.target instanceof Element && event.target.closest(".cm-editor")) onKey(event);
    };
    document.addEventListener("keydown", inCode, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", inCode, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [root, crepe, open]);
}
