// At the end of a project's row of tabs: a new thing in the project, and the
// tabs that were saved for it.

import { useCallback } from "react";

import type { NoteMeta } from "../../../lib/vault/types";
import { Menu, type MenuEntry } from "../../../shell/Menu";
import { Icon } from "../../../ui/Icon";
import { startNewBoard } from "../../boards/store";
import { newDiagram } from "../../diagrams/actions";
import { startNewDeck } from "../../slides/store";
import { useSmartAvailable } from "../../smart/availability";
import { titleOf } from "../../workspace/names";
import { ResumeWorkspace } from "../../workspace/ResumeWorkspace";
import { useWorkspace } from "../../workspace/store";

export function TabsEnd({ project }: { project: NoteMeta }) {
  const folder = project.project!;
  const smartOn = useSmartAvailable(folder);
  const items = useCallback(
    (): MenuEntry[] => [
      { label: "New page", icon: <Icon name="compose" className="size-4" />, onSelect: () => useWorkspace.getState().newPage({ project: folder }, "tab") },
      { label: "New card", icon: <Icon name="card" className="size-4" />, onSelect: () => useWorkspace.getState().newPage({ kind: "card", project: folder }, "tab") },
      { label: "New whiteboard", icon: <Icon name="board" className="size-4" />, onSelect: () => startNewBoard(folder, "tab") },
      { label: "New deck", icon: <Icon name="present" className="size-4" />, onSelect: () => startNewDeck(folder, "tab") },
      { label: "New diagram", icon: <Icon name="diagram" className="size-4" />, onSelect: () => void newDiagram({ project: folder, how: "tab" }) },
      // Only where smart pages are on: this project's own choice, else the vault's plugin.
      ...(smartOn
        ? [
            {
              label: "New smart page",
              icon: <Icon name="code" className="size-4" />,
              onSelect: () => void import("../../smart/author/starter-picker").then((m) => m.chooseStarter({ project: folder })),
            },
          ]
        : []),
    ],
    [folder, smartOn],
  );
  return (
    <>
      <ResumeWorkspace folder={folder} size="sm" />
      <Menu label="New in this project" items={items()} buttonClass="ui-btn is-sm">
        <Icon name="plus" className="size-3.5" />
        New
        <span className="sr-only"> in {titleOf(project)}</span>
      </Menu>
    </>
  );
}
