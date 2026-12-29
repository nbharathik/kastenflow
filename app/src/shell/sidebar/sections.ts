// The sidebar's sections: which there are, in which order they stand and
// which are shown, as the person arranged them. A section is kept by its
// title, the name under which the folded ones have always been kept.

import { moved } from "../../features/workspace/project-order";
import type { IconName } from "../../ui/icons";

export type SectionId = "Favourites" | "Recent" | "Projects" | "Studios" | "Pages" | "Folders";

export interface SectionInfo {
  id: SectionId;
  icon: IconName;
  /** What it lists, for Settings, where they are arranged. */
  hint: string;
}

/** Every section, in the usual order. */
export const SECTIONS: readonly SectionInfo[] = [
  { id: "Favourites", icon: "star", hint: "What you starred" },
  { id: "Recent", icon: "clock", hint: "The last five pages" },
  { id: "Projects", icon: "folder", hint: "Your projects" },
  { id: "Studios", icon: "sparkle", hint: "Projects an agent writes" },
  { id: "Pages", icon: "page", hint: "Pages in no project" },
  { id: "Folders", icon: "folder-open", hint: "Your own folders" },
];

/** The sections with a page of their own, which their name opens: its view. The name of the others folds them. */
export const SECTION_VIEW: Partial<Record<SectionId, string>> = { Projects: "projects", Pages: "library" };

/** What the "+" of a section makes; the others have none. */
export const MAKES: Partial<Record<SectionId, { label: string; command?: string }>> = {
  Projects: { label: "New project", command: "new-project" },
  Pages: { label: "New page", command: "new-page" },
  Studios: { label: "New Studio" },
};

/** Not shown until asked for. */
export const USUALLY_OFF: readonly SectionId[] = ["Recent"];

export interface Arranged {
  /** The saved order; null for the usual. */
  sidebarSections: readonly string[] | null;
  /** The sections turned off; null for the usual. */
  sidebarOff: readonly string[] | null;
}

/** All the sections in the person's order. One the saved order does not name yet stands after the one it usually follows. */
export function arrangedSections(saved: readonly string[] | null): SectionInfo[] {
  const byId = new Map(SECTIONS.map((s) => [s.id as string, s]));
  const out = [...new Set(saved ?? [])].map((id) => byId.get(id)).filter((s): s is SectionInfo => s !== undefined);
  SECTIONS.forEach((section, i) => {
    if (out.includes(section)) return;
    const before = SECTIONS.slice(0, i).findLast((s) => out.includes(s));
    out.splice(before ? out.indexOf(before) + 1 : 0, 0, section);
  });
  return out;
}

export const isOff = (off: readonly string[] | null, id: SectionId): boolean => (off ?? USUALLY_OFF).includes(id);

/** The sections to show, in order. */
export const shownSections = ({ sidebarSections, sidebarOff }: Arranged): SectionId[] => arrangedSections(sidebarSections).filter((s) => !isOff(sidebarOff, s.id)).map((s) => s.id);

/** The order with the section at `from` moved to `to`. */
export const moveSection = (saved: readonly string[] | null, from: number, to: number): SectionId[] => moved(arrangedSections(saved).map((s) => s.id), from, to);

/** The sections turned off, with `id` turned on or off. */
export function switchSection(off: readonly string[] | null, id: SectionId, on: boolean): string[] {
  const now = (off ?? USUALLY_OFF).filter((o) => o !== id);
  return on ? now : [...now, id];
}
