// Home's Projects: up to five, a row each. The next step stands under the name
// and is ticked here; a press on the row opens the project.

import { useMemo } from "react";

import { Tick } from "../../ui/Tick";
import { useCalmOrder } from "../../lib/calm-order";
import { useKeptList } from "../../lib/kept-list";
import { useToday } from "../../lib/use-today";
import { openMenuHandlers } from "../../shell/open-menu";
import { IconOrEmoji } from "../../ui/IconOrEmoji";
import { useSummaries } from "../projects/hub/use-summaries";
import { tick } from "../tasks/act";
import { entriesOf } from "../tasks/entries";
import { usePrefs } from "../workspace/prefs";
import { howFrom, useWorkspace } from "../workspace/store";
import { noteAt } from "../workspace/tree";
import { projectLines, readLine, type ProjectLine } from "./projects-model";
import { Section, SectionAction, SectionFailed } from "./Section";

const idOf = (line: ProjectLine) => line.path;
const KEPT = { name: "home-projects", idOf, read: readLine };

/** Ticks the next step; it is a task page, changed as the Tasks view changes it. */
function finish(path: string): void {
  const note = noteAt(useWorkspace.getState().notes, path);
  const entry = note && entriesOf([], [note])[0];
  if (entry) void tick([entry]);
}

export function ProjectRows() {
  const vault = useWorkspace((s) => s.client?.label ?? null);
  const notes = useWorkspace((s) => s.notes);
  const pinned = usePrefs((s) => s.pinnedProjects);
  const { list, now, error, reload } = useSummaries();
  const today = useToday();
  const live = useMemo(() => list && projectLines(list, pinned, (path) => noteAt(notes, path)?.props, today, now), [list, pinned, notes, today, now]);
  const kept = useKeptList(live, { ...KEPT, vault });
  const { rows, section } = useCalmOrder(kept.items, idOf);
  if (rows.length === 0 && !error) return null;
  return (
    <Section name="Projects" section={section} action={<SectionAction onClick={(event) => useWorkspace.getState().go({ view: "projects" }, howFrom(event))}>All projects</SectionAction>}>
      {error && <SectionFailed what="The projects could not be read." onRetry={reload} />}
      <ul className="kasten-part-rows">
        {rows.map((line) => (
          <li key={line.path} data-rove-row="" className="kasten-part-project">
            <button type="button" data-rove="" className="kasten-part-row" onClick={(event) => useWorkspace.getState().openPath(line.path, howFrom(event))} {...openMenuHandlers(line.path)}>
              <IconOrEmoji icon={line.icon} />
              <span className="kasten-part-row-text">{line.title}</span>
              {line.total > 0 && (
                <span className="kasten-part-row-fact">
                  {line.done} of {line.total}
                </span>
              )}
              {line.when && <span className={`kasten-part-row-fact${line.late ? " is-late" : ""}`}>{line.when}</span>}
            </button>
            {line.next && (
              <span className="kasten-part-next">
                <Tick checked={false} aria-label={`Done: ${line.next.title}`} onChange={() => finish(line.next!.path)} />
                <button type="button" onClick={(event) => useWorkspace.getState().openPath(line.next!.path, howFrom(event))} {...openMenuHandlers(line.next.path)}>
                  {line.next.title}
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}
