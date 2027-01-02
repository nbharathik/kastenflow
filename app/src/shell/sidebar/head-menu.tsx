// What the ••• and the right-click of a section's header offer: what can be
// made in it, the filter, and its place in the sidebar, as a view's menu has it.

import { editorKeys } from "../../features/shortcuts/editor-keys";
import { usePrefs } from "../../features/workspace/prefs";
import { openSettingsAt } from "../../features/workspace/views/settings/jump";
import { Icon, type IconName } from "../../ui/Icon";
import type { MenuEntry } from "../menu-types";
import { openView } from "../NavRow";
import { arrangedSections, MAKES, moveSection, switchSection, type SectionId } from "./sections";
import { showPart } from "./show-part";

const icon = (name: IconName) => <Icon name={name} className="size-4" />;

interface Around {
  /** Those with something in them, as they stand in the sidebar now. */
  drawn: readonly SectionId[];
  makes(): void;
  filter(): void;
}

/** Moves a section over the one above it (-1) or under the one below (1), of those that are drawn. */
export function stepSection(id: SectionId, drawn: readonly SectionId[], step: -1 | 1): void {
  const to = drawn[drawn.indexOf(id) + step];
  if (!to) return;
  const { sidebarSections, set } = usePrefs.getState();
  const ids = arrangedSections(sidebarSections).map((s) => s.id);
  set({ sidebarSections: moveSection(sidebarSections, ids.indexOf(id), ids.indexOf(to)) });
  showPart(id);
}

export function headMenu(id: SectionId, { drawn, makes, filter }: Around): MenuEntry[] {
  const { sidebarOff, set } = usePrefs.getState();
  const made = MAKES[id];
  const at = drawn.indexOf(id);
  return [
    ...(made ? [{ label: made.label, icon: icon("plus"), command: made.command, onSelect: makes }] : []),
    { label: "Filter pages", icon: icon("filter"), hint: "/", onSelect: filter },
    // Its name leads to all notes.
    ...(id === "Pages" ? [{ label: "All projects", icon: icon("project"), onSelect: () => openView("projects") }] : []),
    "divider",
    ...(at > 0 ? [{ label: "Move up", icon: icon("chevron-up"), hint: editorKeys("Alt+↑"), onSelect: () => stepSection(id, drawn, -1) }] : []),
    ...(at >= 0 && at < drawn.length - 1 ? [{ label: "Move down", icon: icon("chevron-down"), hint: editorKeys("Alt+↓"), onSelect: () => stepSection(id, drawn, 1) }] : []),
    { label: "Hide this section", icon: icon("eye-off"), onSelect: () => set({ sidebarOff: switchSection(sidebarOff, id, false) }) },
    { label: "Arrange the sidebar…", icon: icon("sliders"), onSelect: () => openSettingsAt("sidebar.views") },
  ];
}
