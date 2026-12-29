// The page editors that are open, by the page they show, for what stands
// beside them (the chat). It names no editor code, so that asking whether a
// page is there costs nothing.

import type { Node } from "@milkdown/kit/prose/model";
import type { EditorView } from "@milkdown/kit/prose/view";

export interface LiveEditor {
  view: EditorView;
  /** The note's id, or its path while it has none. */
  page(): string | null;
  /** Whether the page's words are in it yet. */
  loaded(): boolean;
  /** Whether the person has been in the text, so that its cursor means a place. */
  visited(): boolean;
  parse(markdown: string): Node | null;
  serialize(doc: Node): string;
}

const live = new Set<LiveEditor>();
const listeners = new Set<() => void>();
let version = 0;

/** Says that an editor came, went, was filled, or was locked or unlocked. */
export function liveChanged(): void {
  version++;
  for (const listener of listeners) listener();
}

/** Lists an editor; returns how to take it off. */
export function listEditor(editor: LiveEditor): () => void {
  live.add(editor);
  liveChanged();
  return () => {
    live.delete(editor);
    liveChanged();
  };
}

export function onLiveEditors(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
export const liveVersion = (): number => version;

/** The open editors that show the page (its id or its path), the latest opened first. */
export const editorsOf = (page: string): LiveEditor[] => [...live].filter((one) => one.page() === page).reverse();
export const editorOfView = (view: EditorView): LiveEditor | undefined => [...live].find((one) => one.view === view);
