// One task in the list: its status, its words, where it lives and its day.

import { memo } from "react";

import { isDay, shortDay, soonDay } from "../../lib/dates";
import { lineIcon } from "../../ui/glyph";
import { IconOrEmoji } from "../../ui/IconOrEmoji";
import { Row } from "../../ui/Row";
import { RowMore } from "../../ui/RowMore";
import { StatusButton } from "../../ui/StatusMark";
import { isOver, type TaskEntry } from "./entries";
import type { Grouping } from "./filters";

interface Props {
  entry: TaskEntry;
  by: Grouping;
  today: string;
  /** The name of the project it is in, if any. */
  project: string | null;
  /** The same function on every draw. */
  onTick(ids: string[]): void;
}

export const TaskLine = memo(function TaskLine({ entry, by, today, project, onTick }: Props) {
  const over = isOver(entry.status);
  const { due, at } = entry;
  const journal = isDay(entry.page);
  // What the group says already is left out.
  const page = entry.row && by !== "page" && !entry.path.endsWith("/_project.md");
  const inProject = project && by !== "project" && !(by === "page" && entry.row);
  const late = due !== null && due < today && !over;
  const when = !due ? null : by === "day" && !late ? at : `${late ? "Late · " : ""}${soonDay(due, today)}${at ? ` ${at}` : ""}`;
  const facts = [
    inProject && (
      <span key="project" className="kasten-tasks-fact">
        <span className="kasten-tasks-dot" aria-hidden="true" />
        {project}
      </span>
    ),
    page && (
      <span key="page" className="kasten-tasks-fact">
        <IconOrEmoji icon={journal ? lineIcon("journal") : entry.icon || lineIcon("page")} />
        {journal ? shortDay(entry.page) : entry.page}
      </span>
    ),
    // With nothing to say it takes no room, so every row ends at the same place.
    when && (
      <span key="due" className={`kasten-tasks-due${late ? " is-late" : ""}`}>
        {when}
      </span>
    ),
  ].filter(Boolean);
  return <Row id={entry.id} title={entry.name} done={over} mark={<StatusButton status={entry.status} does={over ? "Open it again" : "Tick it"} onPress={() => onTick([entry.id])} />} facts={facts} actions={<RowMore id={entry.id} title={entry.name} />} />;
});
