// A tag database in a page: the view the page shows, with the rows it has now, as a table or lists that say the same; a
// chart is drawn too.

import type { Block } from "@kastenflow/web-viewer/render";

import type { TagViewKind } from "../../../lib/vault/types";
import type { Still } from "../types";
import { chartBlocks, chartData, chartPicture } from "./chart";
import { calendarBlocks, galleryBlocks, kanbanBlocks, listBlocks, timelineBlocks } from "./database-lists";
import { readRows, type DatabaseRows } from "./database-rows";
import { tableBlocks } from "./database-table";
import { counted, missing } from "./parts";
import type { StillContext, Thing } from "./registry";

const BLOCKS: Record<TagViewKind, (rows: DatabaseRows) => Block[]> = {
  table: tableBlocks,
  kanban: kanbanBlocks,
  list: listBlocks,
  gallery: galleryBlocks,
  calendar: calendarBlocks,
  timeline: timelineBlocks,
  chart: chartBlocks,
};

const KINDS: Record<TagViewKind, string> = { table: "table", kanban: "board", list: "list", gallery: "gallery", calendar: "calendar", timeline: "timeline", chart: "chart" };

/** What stands for a view: its rows, and for a chart its picture too. `of` says whose they are, one and several: "note tagged #task". */
export function viewStill(rows: DatabaseRows, title: string, [one, many]: readonly [one: string, many: string], theme: StillContext["theme"]): Still {
  const { view, shown, tagged } = rows;
  const picture = view.type === "chart" ? chartPicture(rows, chartData(rows), theme) : null;
  const kind = KINDS[view.type];
  return {
    ...(picture ? { picture } : {}),
    title,
    description: shown.length === 0 ? `A ${kind} of the ${many}: there are none${tagged.length > 0 ? " that pass its filters" : " yet"}.` : `A ${kind} of the ${counted(shown.length, one, many)}${shown.length < tagged.length ? " that pass its filters" : ""}.`,
    blocks: BLOCKS[view.type](rows),
  };
}

export async function stillOf(thing: Thing, ctx: StillContext): Promise<Still> {
  const tag = thing.target?.to === "tag" ? thing.target.tag : thing.label;
  const rows = await readRows(ctx, tag, thing.part);
  if (!rows) return missing("database", `#${tag}`);
  const name = `#${rows.tag}`;
  return viewStill(rows, rows.views > 1 ? `${name} › ${rows.view.name}` : name, [`note tagged ${name}`, `notes tagged ${name}`], ctx.theme);
}
