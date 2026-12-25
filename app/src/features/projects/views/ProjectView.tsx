// One view of a project (a board, a timeline, a table and so on) over its
// tasks or its pages, wherever it stands: a tab of the project's page, or a
// block inside a page. It is drawn by the tag databases' own views. A view
// that needs a property the project does not have yet offers to add it, with
// one button. A board of tasks has the to-do lines of the project's pages too,
// at the foot of the columns they belong to.

import "../../dashboard/dashboard.css";
import "../../tags/tags.css";
import "./views.css";

import { useEffect, useMemo, useState, type ReactNode } from "react";

import { isDoneIn } from "../../../lib/done";
import { useToday } from "../../../lib/use-today";
import type { NoteMeta, TagSchema, TagView } from "../../../lib/vault/types";
import { Button } from "../../../ui/Button";
import { Segmented } from "../../../ui/Segmented";
import { FormulaProblems, useFormulaRows } from "../../tags/formula/use-formula-rows";
import { addNote } from "../../tags/actions";
import { NoteHomeContext } from "../../tags/home";
import { applyView, findInView, groupDef } from "../../tags/model";
import { ViewBody } from "../../tags/TagDatabase";
import { useTags } from "../../tags/store";
import { ViewBar } from "../../tags/ViewBar";
import type { ColumnFoot } from "../../tags/views/types";
import { schemaOf } from "../../panel/properties/schemas";
import { titleOf } from "../../workspace/names";
import { usePlaceState } from "../../workspace/place-state";
import { useWorkspace } from "../../workspace/store";
import { ofView, readOverview } from "../overview/overview";
import { openProjectTab } from "../overview/open";
import { makeProjectPage } from "../overview/overview-actions";
import { BoardLines, useProjectLines } from "../tasks/lines";
import { addMissing } from "./add-property";
import { coveredBy, missingFor, pagesSchema, showing, START, TASK_TAG, withDates } from "./shows";

export interface ProjectViewProps {
  /** The project's page. */
  project: NoteMeta;
  view: TagView;
  /** Saves a change to the view. */
  onChange(next: TagView): void;
  /** It stands inside a page: no room of its own, and it may be narrow. */
  inPage?: boolean;
  /** Before and after the view's filters: its name while it is changed, its menu. */
  before?: ReactNode;
  after?: ReactNode;
}

const NO_NOTES: NoteMeta[] = [];
/** Finished to-do lines under a board's last column. */
const DONE_SHOWN = 20;

export function ProjectView({ project, view: saved, onChange, inPage = false, before, after }: ProjectViewProps) {
  const folder = project.project ?? "";
  const of = ofView(saved);
  const notes = useWorkspace((s) => s.notes);
  const schemas = useTags((s) => s.schemas);
  useEffect(() => {
    if (useTags.getState().schemas === null) void useTags.getState().load();
  }, []);
  const overview = project.props.overview;
  const pages = useMemo(() => pagesSchema(folder, readOverview({ overview }).properties), [folder, overview]);
  const task = schemaOf(schemas, TASK_TAG) ?? null;
  const schema: TagSchema | null = of === "tasks" ? task : pages;
  const properties = schema?.properties ?? [];
  const view = useMemo(() => withDates(saved, schema?.properties ?? []), [saved, schema]);
  const [query, setQuery] = usePlaceState(`query ${of} ${view.name}`, "");
  const covered = useMemo(() => coveredBy(notes, view, folder), [notes, view, folder]);
  const rows = useFormulaRows(TASK_TAG, of === "tasks" ? task : null, of === "tasks" ? covered : NO_NOTES);
  const all = of === "tasks" ? rows.notes : covered;
  const shown = useMemo(() => findInView(applyView(all, view, schema), query), [all, view, schema, query]);
  const home = useMemo(() => ({ project: folder, parent: null }), [folder]);
  const add = useMemo(
    () => (of === "tasks" ? (title: string, props?: Record<string, unknown>) => addNote(TASK_TAG, title, props, { project: folder }).then((note) => note?.meta ?? null) : (title: string, props?: Record<string, unknown>) => makeProjectPage(folder, title, props)),
    [of, folder],
  );
  const foot = useColumnFoot(view, schema, of === "tasks" ? folder : null);

  const missing = missingFor(view, properties);
  const loading = of === "tasks" && schemas === null;
  // A table reads the project's own columns (type, tags, times), and what its pages have besides.
  const tag = of === "tasks" ? (task?.name ?? TASK_TAG) : folder;
  const table = view.type === "table";

  return (
    <NoteHomeContext.Provider value={home}>
      <div className={`kasten-tagdb kasten-project-view${inPage ? " is-in-page" : ""}`} data-view={view.type}>
        {!inPage && (
          <div className="kasten-project-view-bar">
            {before}
            {view.scope === "vault" ? (
              <span className="text-12 text-muted">Every page in the vault</span>
            ) : (
              view.type !== "calendar" && (
                <Segmented
                  label="Show"
                  value={of}
                  choices={[
                    { value: "tasks", label: "Tasks" },
                    { value: "pages", label: "Pages" },
                  ]}
                  onChange={(next) => onChange(showing(saved, next))}
                />
              )
            )}
            {missing.length === 0 && <ViewBar view={view} schema={table && of === "pages" ? null : schema} shown={shown.length} total={all.length} onChange={onChange} find={{ query, onQuery: setQuery }} />}
            {after}
          </div>
        )}
        {loading ? null : missing.length > 0 ? (
          <Missing project={project} view={saved} of={of} schema={schema} />
        ) : (
          <div className="kasten-tagdb-body">
            <FormulaProblems value={rows.problems}>
              <ViewBody
                key={`${of} ${view.name}`}
                tag={table ? `${folder}/${view.name}` : tag}
                schema={table && of === "pages" ? null : schema}
                view={view}
                notes={shown}
                onChange={onChange}
                project={folder}
                bare
                add={add}
                foot={foot}
                label={`${view.name} in ${titleOf(project)}`}
              />
            </FormulaProblems>
            {view.type === "timeline" && of === "tasks" && <TimelineFoot project={project} view={view} schema={schema} />}
          </div>
        )}
      </div>
    </NoteHomeContext.Provider>
  );
}

/** What a view lacks, and the one button that adds it. */
function Missing({ project, view, of, schema }: { project: NoteMeta; view: TagView; of: "tasks" | "pages"; schema: TagSchema | null }) {
  const [busy, setBusy] = useState(false);
  const missing = missingFor(view, schema?.properties ?? []);
  const names = missing.map((p) => p.key[0]!.toUpperCase() + p.key.slice(1)).join(" and ");
  const words = view.type === "kanban" ? "A board has a column for each status." : view.type === "timeline" ? "A timeline runs from a start to a due day." : "A calendar places things by their day.";
  return (
    <div className="kasten-project-view-missing" role="note">
      <p>{words}</p>
      <Button
        tone="primary"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void addMissing(project, of, missing).finally(() => setBusy(false));
        }}
      >
        Add {names}
      </Button>
    </div>
  );
}

/** What a timeline of tasks does not draw, in one quiet line: to-do lines with a day, and how long a task takes when it only has the day it is due. */
function TimelineFoot({ project, view, schema }: { project: NoteMeta; view: TagView; schema: TagSchema | null }) {
  const lines = useProjectLines(project.project ?? "");
  const dated = lines.open.filter((l) => l.due !== null).length;
  const oneDay = view.end === undefined && !schema?.properties.some((p) => p.key.toLowerCase() === START.key);
  if (dated === 0 && !oneDay) return null;
  return (
    <p className="kasten-project-view-foot">
      {dated > 0 && (
        <button type="button" className="kasten-dash-more" onClick={() => openProjectTab(project, "tasks")}>
          {dated === 1 ? "1 to-do with a day is in Tasks" : `${dated} to-dos with a day are in Tasks`}
        </button>
      )}
      {oneDay && (
        <button type="button" className="kasten-dash-more" onClick={() => void addMissing(project, "tasks", [START])}>
          Add Start to show how long a task takes
        </button>
      )}
    </p>
  );
}

/** The project's to-do lines by the column they belong to: the open ones in the first that is not finished, the ticked in the finished one. */
function useColumnFoot(view: TagView, schema: TagSchema | null, folder: string | null): ReadonlyMap<string, ColumnFoot> | undefined {
  const { open, done } = useProjectLines(folder ?? "");
  const today = useToday();
  const board = folder !== null && view.type === "kanban";
  return useMemo(() => {
    const def = board ? groupDef(view, schema) : null;
    if (!def || (open.length === 0 && done.length === 0)) return undefined;
    // Only a status says what is finished: a board by priority has no place for a to-do line.
    const last = def.options.find((o) => isDoneIn({ status: o }));
    const first = def.options.find((o) => /^(to ?do|open|next|backlog)$/i.test(o.trim())) ?? def.options.find((o) => o !== last);
    if (last === undefined || first === undefined) return undefined;
    const foot = new Map<string, ColumnFoot>();
    if (open.length > 0) foot.set(first, { count: open.length, node: <BoardLines lines={open} today={today} /> });
    if (done.length > 0) foot.set(last, { count: done.length, node: <BoardLines lines={done.slice(0, DONE_SHOWN)} today={today} /> });
    return foot;
  }, [board, view, schema, open, done, today]);
}
