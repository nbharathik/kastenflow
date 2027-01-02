// A live view in a page. One of a project (`![[Trip#view:Board]]`) comes out with the rows it shows now, as a view of a database does. A
// part of Home (`![[#view:Today]]`) tells of the moment one looks at it, which a file cannot: it is named.

import type { Block, Inline } from "@kastenflow/web-viewer/render";

import { readableDate } from "../../../lib/dates";
import type { NoteMeta, TagSchema, TaskRow } from "../../../lib/vault/types";
import { byUrgency } from "../../dashboard/task-rows";
import { schemaOf } from "../../panel/properties/schemas";
import { projectPageOf } from "../../projects/overview/open";
import { ofView, readOverview, viewNamed } from "../../projects/overview/overview";
import { isTaskList, partMeant } from "../../projects/overview/view-meant";
import { inFolder } from "../../projects/project-data";
import { groupItems, lineItems, noteItem, taskKeys, type TaskItem } from "../../projects/tasks/model";
import { coveredBy, lineColumns, pagesSchema, TASK_TAG, withDates } from "../../projects/views/shows";
import { notesWith } from "../../tags/model";
import { titleOf } from "../../workspace/names";
import { noteAt } from "../../workspace/tree";
import type { Still } from "../types";
import { viewStill } from "./database";
import { rowsAmong } from "./database-rows";
import { MOST_ROWS } from "./database-table";
import { bold, counted, joined, line, missing, noteLink, quiet, said, words } from "./parts";
import type { StillContext, Thing } from "./registry";

/** Said where a part of Home stands, so that nobody looks for more behind its name. */
const LIVE = "A part of Home: it is live, and is seen in the app.";

const over = (item: TaskItem) => item.status === "done" || item.status === "dropped";

/** One to-do: its words, its day, and the page it stands on. */
function taskLine(item: TaskItem, notes: readonly NoteMeta[]): Inline[] {
  const on = item.line ? noteAt(notes, item.path) : undefined;
  const day = item.due ? `${readableDate(item.due)}${item.at ? ` ${item.at}` : ""}` : "";
  return joined([item.note ? [noteLink(item.note)] : words(item.title), words(day), on ? [noteLink(on)] : []], " · ");
}

/** To-dos under a name, each with its tick. */
function taskList(name: string, items: readonly TaskItem[], notes: readonly NoteMeta[]): Block[] {
  const list: Block = { type: "list", ordered: false, start: 1, loose: false, items: items.slice(0, MOST_ROWS).map((item) => ({ checked: over(item), children: [line(taskLine(item, notes))] })) };
  const more = items.length - MOST_ROWS;
  return [line([bold(name), ...words(` (${items.length.toLocaleString()})`)]), list, ...(more > 0 ? [said(`And ${counted(more, "more to-do")}.`)] : [])];
}

/** The list of a project's tasks: its task pages and the to-dos in its pages, by status. */
function tasksStill(project: NoteMeta, title: string, schema: TagSchema | null, lines: readonly TaskRow[], ctx: StillContext): Still {
  const keys = taskKeys(schema);
  const pages = notesWith(ctx.notes, TASK_TAG).filter((n) => n.project === project.project);
  const items = [...pages.map((note) => noteItem(note, keys)), ...lineItems(lines)];
  const groups = groupItems(items, "status", ctx.today, { path: project.path, title: titleOf(project) }).filter((group) => group.items.length > 0);
  return {
    title,
    description: items.length === 0 ? `The tasks of ${titleOf(project)}: there are none yet.` : `${counted(items.length, "task")} of ${titleOf(project)}.`,
    blocks: groups.length > 0 ? groups.flatMap((group) => taskList(group.name, group.items, ctx.notes)) : [said("No tasks here yet.")],
  };
}

export async function stillOf(thing: Thing, ctx: StillContext): Promise<Still> {
  const target = thing.target?.to === "view" ? thing.target : null;
  const name = target?.view ?? thing.part;
  const on = noteAt(ctx.notes, target?.page?.path ?? ctx.from);
  const part = partMeant(ctx.notes, on, target?.page !== undefined, name);
  if (part) return { title: part.label, description: LIVE, blocks: [line([quiet(LIVE)])] };

  const project = projectPageOf(ctx.notes, on);
  const folder = project?.project;
  const overview = readOverview(project?.props);
  const saved = viewNamed(overview, name);
  if (!project || !folder || (!saved && !isTaskList(name))) return missing("view", thing.label || name);

  // On the project's own pages its views go by their names alone.
  const called = (view: string) => (target?.page ? `${titleOf(project)} › ${view}` : view);
  const [schemas, lines] = await Promise.all([ctx.client.tagSchemas(), ctx.client.tasks().then((all) => all.filter(inFolder(folder)).sort(byUrgency))]);
  const task = schemaOf(schemas, TASK_TAG) ?? null;
  if (!saved) return tasksStill(project, called("Tasks"), task, lines, ctx);

  const tasks = ofView(saved) === "tasks";
  // A table of pages has the columns every page has, as in the app.
  const schema = tasks ? task : saved.type === "table" ? null : pagesSchema(folder, overview.properties);
  const view = withDates(saved, schema?.properties ?? []);
  const rows = await rowsAmong(ctx, coveredBy(ctx.notes, view, folder), { tag: tasks ? (task?.name ?? TASK_TAG) : folder, schema, view, views: overview.tables.length, schemas });
  const of = `${tasks ? "task" : "page"}`;
  const still = viewStill(rows, called(view.name), [`${of} of ${titleOf(project)}`, `${of}s of ${titleOf(project)}`], ctx.theme);
  // A board of tasks has the to-dos in the project's pages at the foot of its columns; on paper they follow it.
  if (lines.length === 0 || !lineColumns(view, schema)) return still;
  return { ...still, blocks: [...(still.blocks ?? []), ...taskList("To-dos in pages", lineItems(lines), ctx.notes)] };
}
