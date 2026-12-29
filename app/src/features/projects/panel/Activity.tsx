// The Activity section: what changed in the project since its last review,
// and whether you or an agent changed it. A row opens the thing; its button
// opens the page's history, where the change itself is.

import { useMemo } from "react";

import { relativeTime, shortDay } from "../../../lib/dates";
import { useToday } from "../../../lib/use-today";
import type { NoteMeta } from "../../../lib/vault/types";
import { IconButton } from "../../../ui/Button";
import { DashCard, DashEmpty } from "../../dashboard/DashCard";
import { openHistory } from "../../panel/panel-store";
import { useWorkspace } from "../../workspace/store";
import type { ProjectParts } from "../project-data";
import { LinkList, type Link } from "./LinkList";
import { changedIn, since, useWho } from "./use-activity";

type Row = Link & { page: boolean };

/** The page with its history beside it. */
function seeChange(path: string): void {
  useWorkspace.getState().openPath(path);
  openHistory();
}

const seeButton = (item: Row) => (item.page ? <IconButton icon="history" size="sm" label={`See what changed in ${item.title}`} title="See what changed" onClick={() => seeChange(item.path)} /> : undefined);

export function Activity({ project, parts }: { project: NoteMeta; parts: ProjectParts }) {
  const client = useWorkspace((s) => s.client);
  const today = useToday();
  const { day, reviewed } = since(project.props, today);
  const changed = useMemo(() => changedIn(parts, day), [parts, day]);
  const whoOf = useWho(client, changed, day);
  const items: Row[] = changed.map((c) => {
    const who = whoOf(c.path);
    return { id: c.path, path: c.path, title: c.title, icon: c.icon, page: c.page, facts: who ? [who, relativeTime(c.modified)] : relativeTime(c.modified) };
  });
  return (
    <DashCard title={reviewed ? "Since your last review" : "Changed in the last 7 days"} icon="history">
      {reviewed && <p className="kasten-projpanel-since">Reviewed {shortDay(day)}</p>}
      {items.length === 0 ? <DashEmpty>Nothing changed.</DashEmpty> : <LinkList label="What changed" items={items} actions={seeButton} />}
    </DashCard>
  );
}
