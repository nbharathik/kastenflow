// Whether a project's home is folded, remembered in this window by project.
// Folded, its toggle stands in the line of the page's properties, so the top
// of the page is one line and not two. The home of a project with nothing in it
// yet is folded from the start: its empty sections would only ask for more.

import { flushSync } from "react-dom";
import { create } from "zustand";

import { glideFold } from "../../lib/fold-glide";
import type { NoteMeta } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";
import { noteAt } from "../workspace/tree";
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

/** The same from the button that does it: the button goes to another line, so the page's title is what stays, and all under it slides. */
export function pressFoldHome(folder: string, folded: boolean, button: HTMLElement): void {
  const page = button.closest(".kasten-page-main");
  const title = page?.querySelector<HTMLElement>(".kasten-page-heading");
  const change = () => flushSync(() => foldHome(folder, folded));
  if (title) glideFold(title, !folded, change, { head: title, body: () => page!.querySelectorAll(".kasten-project-home") });
  else change();
}

export const useHomeFolded = (folder: string): boolean => useFolds((s) => (s.folded ?? saved()).includes(folder));

/** The project whose home is folded away on this page, or null: it has none, hides it, or shows it. */
export function useFoldedHome(note: NoteMeta): string | null {
  const folder = note.kind === "project" ? (note.project ?? "") : "";
  const folded = useHomeFolded(folder);
  // On an empty project's page it is one of the things to start from (hub/NewProjectStart.tsx).
  const bare = useBareProject(note);
  return folder && folded && !bare && projectHome(note.props).shown ? folder : null;
}
