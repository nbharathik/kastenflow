// Whether a project's home is folded, remembered in this window by project.
// Folded, its toggle stands in the line of the page's properties, so the top
// of the page is one line and not two.

import { create } from "zustand";

import type { NoteMeta } from "../../lib/vault/types";
import { projectHome } from "./home";

const FOLD_KEY = "kasten.project-home.folded";

function saved(): readonly string[] {
  try {
    const list = JSON.parse(localStorage.getItem(FOLD_KEY) ?? "[]") as unknown;
    return Array.isArray(list) ? list.map(String) : [];
  } catch {
    return [];
  }
}

const useFolds = create<{ folded: readonly string[] | null }>()(() => ({ folded: null }));

/** Folds or unfolds the home of the project in `folder`. */
export function foldHome(folder: string, folded: boolean): void {
  const rest = saved().filter((name) => name !== folder);
  const next = folded ? [...rest, folder] : rest;
  useFolds.setState({ folded: next });
  try {
    localStorage.setItem(FOLD_KEY, JSON.stringify(next));
  } catch {
    // Unfolded next time.
  }
}

export const useHomeFolded = (folder: string): boolean => useFolds((s) => (s.folded ?? saved()).includes(folder));

/** The project whose home is folded away on this page, or null: it has none, hides it, or shows it. */
export function useFoldedHome(note: NoteMeta): string | null {
  const folder = note.kind === "project" ? (note.project ?? "") : "";
  const folded = useHomeFolded(folder);
  return folder && folded && projectHome(note.props).shown ? folder : null;
}
