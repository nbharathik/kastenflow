// What the sidebar's tree shows now, gathered from the vault, the person's
// arrangement and what is typed in the filter. Worked out again only when one
// of them changes, and rows that stay the same keep their objects (rows.ts).

import { useEffect, useMemo, useRef } from "react";

import { useStudios } from "../../features/studio/studios";
import { usePrefs } from "../../features/workspace/prefs";
import { pinnedKeys, pinnedPaths } from "../../features/workspace/project-order";
import { projectOfView } from "../../features/workspace/project-place";
import { matchTree, pagesAtTop, studiosAtTop } from "../../features/workspace/sidebar-rows";
import { useWorkspace } from "../../features/workspace/store";
import { inTauri } from "../../lib/api";
import { useDrawnNotes } from "../drawn-notes";
import { sideSections, type SideSection } from "./rows";
import { shownSections } from "./sections";
import { useTreeFiles } from "./tree-files";
import { limitOf, useTreeState } from "./tree-state";

export function useSideRows(): readonly SideSection[] {
  const notes = useDrawnNotes();
  // In any view of a project the project's row is the one that is open.
  const current = useWorkspace((s) => projectOfView(s.place, s.notes)?.path ?? s.place.path);
  const recent = useWorkspace((s) => s.recent);
  const favourites = usePrefs((s) => s.favourites);
  const pinnedPages = usePrefs((s) => s.pinnedPages);
  const pinnedProjects = usePrefs((s) => s.pinnedProjects);
  const showCards = usePrefs((s) => s.sidebarShowCards);
  const folded = usePrefs((s) => s.foldedSections);
  const sidebarSections = usePrefs((s) => s.sidebarSections);
  const sidebarOff = usePrefs((s) => s.sidebarOff);
  const projectOrder = usePrefs((s) => s.projectOrder);
  const folders = useStudios((s) => s.folders);
  const files = useTreeFiles();
  const { expanded, limits, archived, stays, filter } = useTreeState();

  // Studios are a kind of project the core knows by its header; asked again when the projects change.
  const client = useWorkspace((s) => s.client);
  const load = useStudios((s) => s.load);
  const paths = useMemo(() => notes.filter((n) => n.kind === "project").map((n) => n.path).join("|"), [notes]);
  useEffect(() => void load(), [load, paths, client]);

  const sections = useMemo(() => shownSections({ sidebarSections, sidebarOff }), [sidebarSections, sidebarOff]);
  const pinned = useMemo(() => pinnedPaths({ pinnedPages, pinnedProjects }), [pinnedPages, pinnedProjects]);
  const top = useMemo(() => {
    const placed = { projectOrder, pinnedProjects: pinnedKeys({ pinnedPages, pinnedProjects }), stays };
    // Studios are a kind of project of their own, listed apart from the ordinary ones.
    return { pages: pagesAtTop(notes, folders, placed), studios: inTauri() ? studiosAtTop(notes, folders, placed) : null };
  }, [notes, folders, projectOrder, pinnedPages, pinnedProjects, stays]);
  const named = useMemo(() => files.flatMap((of) => of.files.map(({ path, title, project }) => ({ path, title, project: project ?? null }))), [files]);
  const match = useMemo(() => (filter ? matchTree(notes, filter, named) : null), [notes, filter, named]);
  const last = useRef<readonly SideSection[]>([]);
  return useMemo(() => {
    last.current = sideSections(
      {
        sections,
        folded,
        notes,
        current,
        favourites,
        pinned,
        recent,
        showCards,
        ...top,
        files,
        match,
        isOpen: (key) => expanded.has(key),
        limit: (key) => limitOf(limits, key),
        archivedOpen: archived,
      },
      last.current,
    );
    return last.current;
  }, [sections, folded, notes, current, favourites, pinned, recent, showCards, top, files, match, expanded, limits, archived]);
}
