// The window's title names what the focused pane shows, as "Trip plan ·
// Kasten", so the taskbar, window switchers and screen readers tell
// windows and pages apart.

import { useEffect, useMemo } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";

import { useBoards } from "../features/boards/store";
import { useWebTitles, webTitle } from "../features/browser/titles";
import { useDiagrams } from "../features/diagrams/store";
import { reviewName } from "../features/review-screens/place";
import { useDecks } from "../features/slides/store";
import { isDraft } from "../features/workspace/drafts";
import { titleOf } from "../features/workspace/names";
import { projectOfView } from "../features/workspace/project-place";
import { useWorkspace, type Place } from "../features/workspace/store";
import { noteAt } from "../features/workspace/tree";
import { inWindow } from "../lib/api";
import type { BoardInfo, NoteMeta } from "../lib/vault/types";
import { findNav } from "./nav";
import { tabFace } from "./tab-face";

const APP = "KastenFlow";

/** What the title says for `place`. `files` are the other files that open on their own (slide decks and diagrams), by path. */
export function titleFor(place: Place, notes: readonly NoteMeta[], boards: readonly BoardInfo[], files: readonly { path: string; title: string }[] = []): string {
  let what: string;
  const project = projectOfView(place, notes);
  if (project) {
    what = titleOf(project);
  } else if (place.view === "page" && place.path) {
    const note = noteAt(notes, place.path);
    what = note ? titleOf(note) : isDraft(place.path) ? "New page" : "";
  } else if (place.view === "boards" && place.path) {
    what = boards.find((b) => b.path === place.path)?.title ?? "";
  } else if (place.path && files.some((f) => f.path === place.path)) {
    // An open deck or diagram is named by its own title, not by the list it came from.
    what = files.find((f) => f.path === place.path)?.title ?? "";
  } else if (place.view === "home") {
    what = "Home";
  } else if (place.view === "web") {
    what = webTitle(place.url);
  } else if (place.view === "overview") {
    what = "Project overview";
  } else if (place.view === "reviews" && place.path) {
    what = reviewName(place.path, notes);
  } else if (place.view.startsWith("plugin:")) {
    what = tabFace(place, []).title;
  } else {
    what = findNav(place.view as never)?.label ?? "";
  }
  return what ? `${what} · ${APP}` : APP;
}

/** Keeps the window's title on the focused pane's page or view. */
export function useWindowTitle(): void {
  const place = useWorkspace((s) => s.place);
  const notes = useWorkspace((s) => s.notes);
  const boards = useBoards((s) => s.list);
  const decks = useDecks((s) => s.list);
  const diagrams = useDiagrams((s) => s.list);
  // A browser tab is named by its page, which arrives as the page loads.
  useWebTitles((s) => s.titles);
  const files = useMemo(() => [...decks, ...diagrams], [decks, diagrams]);
  const title = titleFor(place, notes, boards, files);
  useEffect(() => {
    document.title = title;
    // The title bar only; the page itself shows the same name.
    if (inWindow()) void getCurrentWindow().setTitle(title).catch(() => {});
  }, [title]);
}
