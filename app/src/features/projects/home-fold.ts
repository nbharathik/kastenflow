// Whether a project's home is folded, remembered in this window by project.
// The home of a project with nothing in it yet is folded from the start: its
// empty sections would only ask for more.

import { create } from "zustand";

import type { NoteMeta } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";
import { noteAt } from "../workspace/tree";

const FOLD_KEY = "kasten.project-home.folded";

function saved(): readonly string[] {
  try {
    const list = JSON.parse(localStorage.getItem(FOLD_KEY) ?? "[]") as unknown;
    return Array.isArray(list) ? list.map(String) : [];
  } catch {
    return [];
  }
}

const useFolds = create<{ folded: readonly string[] | null; asked: readonly string[] }>()(() => ({ folded: null, asked: [] }));

/** Whether the project of this page has nothing in it: no word on its page, and no other page. */
export function useBareProject(project: NoteMeta): boolean {
  return useWorkspace((s) => {
    const page = noteAt(s.notes, project.path);
    return Boolean(project.project) && page !== undefined && page.words === 0 && !page.locked && !s.notes.some((n) => n.project === project.project && n.path !== project.path);
  });
}

/** Whether the person unfolded this home in this window, which keeps an empty project's open. */
export const useHomeAsked = (folder: string): boolean => useFolds((s) => s.asked.includes(folder));

/** Folds or unfolds the home of the project in `folder`. */
export function foldHome(folder: string, folded: boolean): void {
  const rest = saved().filter((name) => name !== folder);
  const next = folded ? [...rest, folder] : rest;
  useFolds.setState((s) => ({ folded: next, asked: folded ? s.asked.filter((name) => name !== folder) : [...s.asked, folder] }));
  try {
    localStorage.setItem(FOLD_KEY, JSON.stringify(next));
  } catch {
    // Unfolded next time.
  }
}

export const useHomeFolded = (folder: string): boolean => useFolds((s) => (s.folded ?? saved()).includes(folder));
