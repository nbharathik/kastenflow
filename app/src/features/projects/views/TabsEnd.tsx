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
import { asProject } from "../../workspace/as-project";
import { titleOf } from "../../workspace/names";
import { ResumeWorkspace } from "../../workspace/ResumeWorkspace";
import { useWorkspace } from "../../workspace/store";

export function TabsEnd({ project }: { project: NoteMeta }) {
  const folder = project.project;
  const smartOn = useSmartAvailable(folder);
  const items = useCallback((): MenuEntry[] => {
    const inFolder = (make: (folder: string) => void) => () => asProject(project, (at) => make(at.project!));
    return [
      // A page that is no project yet becomes one with the first word of the new page.
      { label: "New page", icon: <Icon name="compose" className="size-4" />, onSelect: () => useWorkspace.getState().newPage(folder ? { project: folder } : { parent: project.path }, "tab") },
      { label: "New card", icon: <Icon name="card" className="size-4" />, onSelect: inFolder((at) => useWorkspace.getState().newPage({ kind: "card", project: at }, "tab")) },
      { label: "New whiteboard", icon: <Icon name="board" className="size-4" />, onSelect: inFolder((at) => startNewBoard(at, "tab")) },
      { label: "New deck", icon: <Icon name="present" className="size-4" />, onSelect: inFolder((at) => startNewDeck(at, "tab")) },
      { label: "New diagram", icon: <Icon name="diagram" className="size-4" />, onSelect: inFolder((at) => void newDiagram({ project: at, how: "tab" })) },
      // Only where smart pages are on: this project's own choice, else the vault's plugin.
      ...(smartOn
        ? [
            {
              label: "New smart page",
              icon: <Icon name="code" className="size-4" />,
              onSelect: inFolder((at) => void import("../../smart/author/starter-picker").then((m) => m.chooseStarter({ project: at }))),
            },
          ]
        : []),
    ];
  }, [folder, project, smartOn]);
  return (
    <>
      {folder && <ResumeWorkspace folder={folder} />}
      <Menu label={folder ? "New in this project" : "New in this page"} items={items()} buttonClass="ui-btn is-primary">
        <Icon name="plus" className="size-3.5" />
        New
        <span className="sr-only"> in {titleOf(project)}</span>
      </Menu>
    </>
  );
}
