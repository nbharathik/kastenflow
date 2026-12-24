// What the sidebar's tree shows now, gathered from the vault, the person's
// arrangement and what is typed in the filter. Worked out again only when one
// of them changes, and rows that stay the same keep their objects (rows.ts).

import { useEffect, useMemo, useRef } from "react";

import { useStudios } from "../../features/studio/studios";
import { usePrefs } from "../../features/workspace/prefs";
import { projectKey } from "../../features/workspace/project-order";
import { useProjectLists } from "../../features/workspace/project-actions";
import { matchTree } from "../../features/workspace/sidebar-rows";
import { useWorkspace } from "../../features/workspace/store";
import { noteAt } from "../../features/workspace/tree";
import { inTauri } from "../../lib/api";
import { useShell } from "../../lib/store";
import type { NoteMeta } from "../../lib/vault/types";
import { useDrawnNotes } from "../drawn-notes";
import { sideSections, type SideSection } from "./rows";
import { shownSections, type SectionId } from "./sections";
import { useTreeFiles } from "./tree-files";
import { isOpen, limitOf, setArchivedOpen, useTreeState } from "./tree-state";

/** Going to an archived project (from search, say) unfolds its group, so the sidebar shows where it is. Archiving the one on screen leaves it folded: that puts a project out of the way. */
function useArchivedOnShow(section: SectionId, archived: readonly NoteMeta[], notes: readonly NoteMeta[], current: string | undefined): void {
  const shown = useRef(current);
  useEffect(() => {
    if (shown.current === current) return;
    shown.current = current;
    const note = current ? noteAt(notes, current) : undefined;
    if (note && archived.some((n) => projectKey(n) === projectKey(note))) setArchivedOpen(section, true);
  }, [section, archived, notes, current]);
}

export function useSideRows(): readonly SideSection[] {
  const notes = useDrawnNotes();
  const current = useWorkspace((s) => s.place.path);
  const overview = useWorkspace((s) => s.place.view === "overview");
  const recent = useWorkspace((s) => s.recent);
  const favourites = usePrefs((s) => s.favourites);
  const pinnedPages = usePrefs((s) => s.pinnedPages);
  const pinnedProjects = usePrefs((s) => s.pinnedProjects);
  const showCards = usePrefs((s) => s.sidebarShowCards);
  const folded = usePrefs((s) => s.foldedSections);
  const sidebarSections = usePrefs((s) => s.sidebarSections);
  const sidebarOff = usePrefs((s) => s.sidebarOff);
  const naming = useShell((s) => s.namingProject);
  const ordinary = useProjectLists("ordinary");
  const studios = useProjectLists("studio");
  const files = useTreeFiles();
  const { expanded, closed, limits, archived, filter } = useTreeState();
  // A project's overview is a view of its own, not the project's page.
  const place = overview ? undefined : current;

  useArchivedOnShow("Projects", ordinary.archived, notes, place);
  useArchivedOnShow("Studios", studios.archived, notes, place);
  // Studios are a kind of project the core knows by its header; asked again when the projects change.
  const client = useWorkspace((s) => s.client);
  const load = useStudios((s) => s.load);
  const paths = useMemo(() => notes.filter((n) => n.kind === "project").map((n) => n.path).join("|"), [notes]);
  useEffect(() => void load(), [load, paths, client]);

  const sections = useMemo(() => {
    const shown = shownSections({ sidebarSections, sidebarOff });
    // The name of a new project is typed where the project will stand.
    return naming && !shown.includes("Projects") ? [...shown, "Projects" as const] : shown;
  }, [sidebarSections, sidebarOff, naming]);
  const named = useMemo(() => files.flatMap((of) => of.files.map(({ path, title, project }) => ({ path, title, project: project ?? null }))), [files]);
  const match = useMemo(() => (filter ? matchTree(notes, filter, named) : null), [notes, filter, named]);
  const last = useRef<readonly SideSection[]>([]);
  return useMemo(() => {
    last.current = sideSections(
      {
        sections,
        folded: naming ? folded.filter((id) => id !== "Projects") : folded,
        notes,
        current: place,
        favourites,
        pinnedPages,
        pinnedProjects,
        recent,
        showCards,
        projects: ordinary,
        studios: inTauri() ? studios : null,
        files,
        match,
        isOpen: (key, auto) => isOpen({ expanded, closed }, key, auto),
        limit: (key) => limitOf(limits, key),
        archivedOpen: archived,
        naming,
      },
      last.current,
    );
    return last.current;
  }, [sections, folded, notes, place, favourites, pinnedPages, pinnedProjects, recent, showCards, ordinary, studios, files, match, expanded, closed, limits, archived, naming]);
}
