// One view of a project (a board, a timeline, a table and so on) over its
// tasks or its pages, wherever it stands: a tab of the project's page, or a
// block inside a page. It is drawn by the tag databases' own views. A view
// that needs a property the project does not have yet offers to add it, with
// one button. A board of tasks has the to-do lines of the project's pages too,
// at the foot of the columns they belong to.

import "../../dashboard/dashboard.css";
import "../../tags/tags.css";
import "./views.css";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import { isDoneIn } from "../../../lib/done";
import { useToday } from "../../../lib/use-today";
import type { NoteMeta, TagSchema, TagView } from "../../../lib/vault/types";
import { Menu, type MenuEntry } from "../../../shell/Menu";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { Segmented } from "../../../ui/Segmented";
import { FormulaProblems, useFormulaRows } from "../../tags/formula/use-formula-rows";
import { CalendarView } from "../../calendar/CalendarView";
import { addNote } from "../../tags/actions";
import { NoteHomeContext } from "../../tags/home";
import { applyView, findInView, groupDef } from "../../tags/model";
import { ViewBody } from "../../tags/TagDatabase";
import { useTags } from "../../tags/store";
import { MadeContext, RevealedLine, withRevealed } from "../../tags/use-membership";
import { ViewBar } from "../../tags/ViewBar";
import { KeptContext, useKept } from "../../tags/views/entries";
import { fillOf } from "../../tags/views/table/prefill";
import type { ColumnFoot } from "../../tags/views/types";
import { schemaOf } from "../../panel/properties/schemas";
import { titleOf } from "../../workspace/names";
import { usePlaceState } from "../../workspace/place-state";
import { useWorkspace } from "../../workspace/store";
import { ofView, readOverview } from "../overview/overview";
import { openProjectTab } from "../overview/open";
import { makeProjectPage, propsFor } from "../overview/overview-actions";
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
  /** Before the view's filters: its name while it is changed. */
  before?: ReactNode;
  /** What can be done with the view as a whole, in the bar's "More". */
  own?: MenuEntry[];
}

const NO_NOTES: NoteMeta[] = [];
/** Finished to-do lines under a board's last column. */
const DONE_SHOWN = 20;
/** The most pages a project's view keeps an order by hand for: its page holds their ids. */
const ORDERED = 1000;

export function ProjectView({ project, view: saved, onChange, inPage = false, before, own }: ProjectViewProps) {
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
  // A note made here that the filters would hide stays in sight until the view is left.
  const [revealed, reveal] = useState<readonly string[]>([]);
  const listed = useMemo(() => withRevealed(shown, all, revealed), [shown, all, revealed]);
  const made = useCallback(
    (path: string) => {
      const now = applyView(coveredBy(useWorkspace.getState().notes, view, folder), view, schema);
      if (!now.some((n) => n.path === path)) reveal((was) => [...was, path]);
    },
    [view, folder, schema],
  );
  const kept = useKept(`${of} ${view.name}`, view, inPage);
  const home = useMemo(() => ({ project: folder, parent: null }), [folder]);
  const add = useMemo(
    () => (of === "tasks" ? (title: string, props?: Record<string, unknown>) => addNote(TASK_TAG, title, propsFor(view, props ?? fillOf(view, task)), { project: folder }).then((note) => note?.meta ?? null) : (title: string, props?: Record<string, unknown>) => makeProjectPage(folder, title, view, props)),
    [of, folder, view, task],
  );
  const foot = useColumnFoot(view, schema, of === "tasks" ? folder : null);

  const missing = missingFor(view, properties);
  const loading = of === "tasks" && schemas === null;
  // A table reads the project's own columns (type, tags, times), and what its pages have besides.
  const tag = of === "tasks" ? (task?.name ?? TASK_TAG) : folder;
  const table = view.type === "table";
  // "Clear" says what it did, with an Undo.
  const change = (next: TagView, notice?: string) => {
    onChange(next);
    if (notice) useWorkspace.getState().toast(notice, { label: "Undo", run: () => (onChange(saved), true) });
  };
  // An order by hand is kept with the view, in the project's page.
  const orderable = !view.sort?.length && all.length <= ORDERED && all.every((n) => n.id);
  const pool = useMemo(() => (orderable ? applyView(all, { ...view, filter: [] }, schema) : undefined), [orderable, all, view, schema]);
  const reorder = pool && ((paths: readonly string[]) => {
    const ids = new Map(pool.map((n) => [n.path, n.id!]));
    change({ ...saved, order: paths.flatMap((path) => ids.get(path) ?? []) }, `Changed the order of ${view.name}`);
  });
  const lead = (
    <>
      {before}
      {view.scope === "vault" ? (
        <span className="text-12 text-muted">Every page in the vault</span>
      ) : (
        <Segmented
          label="Show"
          value={of}
          choices={[
            { value: "tasks", label: "Tasks" },
            { value: "pages", label: "Pages" },
          ]}
          onChange={(next) => onChange(showing(saved, next))}
        />
      )}
    </>
  );

  return (
    <NoteHomeContext.Provider value={home}>
      <div className={`kasten-tagdb kasten-project-view${inPage ? " is-in-page" : ""}`} data-view={view.type}>
        {!inPage && (
          <div className="kasten-project-view-bar">
            {missing.length > 0 ? (
              <>
                {lead}
                {own && (
                  <Menu label="More" items={own} buttonClass="ui-icon-btn is-sm">
                    <Icon name="more" className="size-4" />
                  </Menu>
                )}
              </>
            ) : (
              <ViewBar view={view} schema={table && of === "pages" ? null : schema} shown={shown.length} total={all.length} rows={all} onChange={change} find={{ query, onQuery: setQuery }} tabs={lead} own={own} />
            )}
          </div>
        )}
        {/* The list of pages has no tab of its own to be sorted and filtered in, so it brings its bar along. */}
        {inPage && saved.tab === "pages" && (
          <div className="kasten-project-view-bar">
            <ViewBar view={view} schema={table ? null : schema} shown={shown.length} total={all.length} rows={all} onChange={change} inPage />
          </div>
        )}
        {loading ? null : missing.length > 0 ? (
          <Missing project={project} view={saved} of={of} schema={schema} />
        ) : (
          <div className="kasten-tagdb-body">
            <RevealedLine notes={listed.slice(shown.length)} view={view} schema={schema} onHide={() => reveal([])} />
            <FormulaProblems value={rows.problems}>
              <MadeContext.Provider value={made}>
              <KeptContext.Provider value={kept}>
              {view.type === "calendar" && of === "pages" ? (
                <PagesCalendar key={view.name} folder={folder} view={view} schema={pages} notes={listed} add={add} />
              ) : (
              <ViewBody
                key={`${of} ${view.name}`}
                tag={table ? `${folder}/${view.name}` : tag}
                schema={table && of === "pages" ? null : schema}
                view={view}
                notes={listed}
                onChange={onChange}
                project={folder}
                bare={inPage}
                inPage={inPage}
                add={add}
                reorder={reorder}
                pool={pool}
                foot={foot}
                label={`${view.name} in ${titleOf(project)}`}
              />
              )}
              </KeptContext.Provider>
              </MadeContext.Provider>
            </FormulaProblems>
            {view.type === "timeline" && of === "tasks" && <TimelineFoot project={project} view={view} schema={schema} />}
          </div>
        )}
      </div>
    </NoteHomeContext.Provider>
  );
}

/** The project's pages by their days: those a property of the project's pages holds, and the usual ones (due, date, start and end). */
function PagesCalendar({ folder, view, schema, notes, add }: { folder: string; view: TagView; schema: TagSchema; notes: readonly NoteMeta[]; add(title: string, props?: Record<string, unknown>): Promise<NoteMeta | null> }) {
  const dates = useMemo(() => schema.properties.filter((p) => p.type === "date").map((p) => p.key), [schema]);
  return <CalendarView scope={{ tag: folder, date: view.date, dates, notes, fill: fillOf(view, schema), add }} />;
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
