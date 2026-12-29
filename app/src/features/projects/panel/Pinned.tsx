// The Pinned pages section: the few pages the person picks, in their order.
// And the Diagrams section, a list of the same kind.

import { useMemo, useState } from "react";

import { relativeTime } from "../../../lib/dates";
import type { NoteMeta } from "../../../lib/vault/types";
import { IconButton } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { lineIcon } from "../../../ui/glyph";
import { DashCard, DashEmpty, MoreToggle } from "../../dashboard/DashCard";
import { said } from "../../../lib/said";
import { iconOf, titleOf } from "../../workspace/names";
import { useWorkspace } from "../../workspace/store";
import { noteAt } from "../../workspace/tree";
import type { ProjectParts } from "../project-data";
import { isPinned, movePin, togglePin } from "./actions";
import { pinnedNotes } from "./choice";
import { LinkList, type Link } from "./LinkList";
import { useOpenPage } from "./open-page";

type Pin = Link & { note: NoteMeta };

export function Pinned({ project }: { project: NoteMeta }) {
  const notes = useWorkspace((s) => s.notes);
  const path = useOpenPage();
  const items = useMemo<Pin[]>(() => pinnedNotes(notes, project).map((note) => ({ id: note.path, path: note.path, title: titleOf(note), icon: iconOf(note), note })), [notes, project]);
  const actions = useMemo(() => (item: Pin) => <IconButton icon="pin-off" size="sm" label={`Unpin ${item.title}`} title="Unpin" onClick={() => void togglePin(project, item.note)} />, [project]);
  const open = path === null ? undefined : noteAt(notes, path);
  const offered = open && open.project === project.project && open.kind !== "project" && !isPinned(project, open) ? open : null;
  return (
    <DashCard title="Pinned pages" icon="pin" actions={offered && <IconButton icon="pin" size="sm" label={`Pin ${titleOf(offered)}`} title="Pin the open page" onClick={() => void togglePin(project, offered)} />}>
      {items.length === 0 ? (
        <DashEmpty>None yet. Open a page of the project and press the pin here, or use its pin in the page tree.</DashEmpty>
      ) : (
        <LinkList
          label="Pinned pages"
          items={items}
          actions={actions}
          onStep={(item, step) => void movePin(project, item.note, step)}
          menu={(item) => [
            { label: "Unpin", icon: <Icon name="pin-off" className="size-4" />, onSelect: () => void togglePin(project, item.note) },
            { label: "Move up", icon: <Icon name="chevron-up" className="size-4" />, onSelect: () => void movePin(project, item.note, -1) },
            { label: "Move down", icon: <Icon name="chevron-down" className="size-4" />, onSelect: () => void movePin(project, item.note, 1) },
          ]}
        />
      )}
    </DashCard>
  );
}

/** The diagrams listed before "Show all". */
const SHOWN = 6;

export function Diagrams({ parts, folder }: { parts: ProjectParts; folder: string }) {
  const [all, setAll] = useState(false);
  const items = useMemo<Link[]>(() => (all ? parts.diagrams : parts.diagrams.slice(0, SHOWN)).map((d) => ({ id: d.path, path: d.path, title: d.title, icon: lineIcon("diagram"), facts: relativeTime(d.modified) })), [parts.diagrams, all]);
  const add = () => void import("../../diagrams/actions").then((m) => m.newDiagram({ project: folder })).catch(said("Could not make a diagram"));
  return (
    <DashCard title="Diagrams" icon="diagram" count={parts.diagrams.length} actions={<IconButton icon="plus" label="New diagram in this project" size="sm" onClick={add} />}>
      {items.length === 0 ? <DashEmpty>No diagrams yet. The + makes one for this project.</DashEmpty> : <LinkList label="Diagrams" items={items} />}
      <MoreToggle total={parts.diagrams.length} shown={SHOWN} open={all} onToggle={() => setAll((a) => !a)} />
    </DashCard>
  );
}
