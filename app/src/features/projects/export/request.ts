// Asking for the export window: from a page's menu, a project's card or row,
// the palette and Settings. The window (`features/export/window/`) loads when a
// request is made.

import { create } from "zustand";

import type { PageFormat } from "../../export/types";
import { openNote } from "../../workspace/overlays/needs";
import { useWorkspace } from "../../workspace/store";
import { currentProject } from "../overview/open";

export interface ExportRequest {
  /** The folder under `projects/` to start on, when a project is exported; null to choose one, or with a page. */
  project: string | null;
  /** The page to export, by its path. */
  page?: string;
  /** Starts on this instead of what was chosen last; `bundle` is a folder to bring into another vault. */
  as?: PageFormat | "bundle";
}

interface ExportRequestState {
  request: ExportRequest | null;
  ask(project?: string | null): void;
  close(): void;
}

export const useExportRequest = create<ExportRequestState>()((set) => ({
  request: null,
  ask: (project = null) => set({ request: { project } }),
  close: () => set({ request: null }),
}));

/** Asks for the export window, on this project when it is given. */
export const askToExport = (project?: string | null): void => useExportRequest.getState().ask(project);

/** Asks for the export window on the page at `page`. */
export const askToExportPage = (page: string, as?: PageFormat): void => useExportRequest.setState({ request: { project: null, page, ...(as ? { as } : {}) } });

/** The palette's "Export a project…": the project of where the person is, else the window asks which. */
export function exportCurrentProject(): void {
  const { place, notes } = useWorkspace.getState();
  askToExport(currentProject(place, notes)?.project ?? null);
}

/** Exports the page in front; one of a menu or the palette. */
export function exportOpenPage(): void {
  const note = openNote();
  if (note) askToExportPage(note.path);
}

/** "Print or save as PDF": the page in front in the export window. Anything else in front is printed as the window shows it. */
export function printOpenPage(): void {
  const note = openNote();
  if (note) askToExportPage(note.path, "pdf");
  else window.print();
}
