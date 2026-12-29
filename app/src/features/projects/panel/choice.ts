// What a project's overview shows beside a page: its own choice of the same
// sections the project's page has. It is the `panel_sections` property of the
// project page, beside `home`, so it goes with the vault and each project has
// its own; absent for the usual ones. And the pages pinned in it, the
// `pinned_pages` property: note ids, in the order the person gave them.

import type { NoteMeta } from "../../../lib/vault/types";
import { chosen, sameList } from "../../dashboard/sections";
import { treeOf } from "../../workspace/tree";
import { PROJECT_SECTIONS, type ProjectSection } from "../home";

/** Where the project stands first, then the ways into it. */
export const PANEL_DEFAULT: readonly ProjectSection[] = ["status", "progress", "pinned", "tree", "add"];

export const PANEL_KEY = "panel_sections";
export const PINNED_KEY = "pinned_pages";

export const panelSections = (props: Record<string, unknown>): ProjectSection[] => chosen(props[PANEL_KEY], PROJECT_SECTIONS, PANEL_DEFAULT);

/** The property for these sections: null (removed) for the usual ones. */
export const panelProp = (sections: readonly ProjectSection[]): unknown => (sameList(sections, PANEL_DEFAULT) ? null : [...sections]);

/** What a pin keeps of a page: its id, which moves with it, or its path until it has one. */
export const pinOf = (note: Pick<NoteMeta, "id" | "path">): string => note.id ?? note.path;

/** The pins as saved, each once. */
export function pinsOf(props: Record<string, unknown>): string[] {
  const value = props[PINNED_KEY];
  return Array.isArray(value) ? [...new Set(value.filter((v): v is string => typeof v === "string" && v !== ""))] : [];
}

/** The pinned pages that are there now; the pin of a page in the trash waits for it. */
export function pinnedNotes(notes: readonly NoteMeta[], project: Pick<NoteMeta, "props">): NoteMeta[] {
  const { byId, byPath } = treeOf(notes);
  return pinsOf(project.props).flatMap((pin) => byId.get(pin) ?? byPath.get(pin) ?? []);
}
