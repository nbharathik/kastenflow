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

/** A view's blocks, for a page that shows its rows in a way of its own as well (`smart.ts`). */
export const viewBlocks = (rows: DatabaseRows): Block[] => BLOCKS[rows.view.type](rows);

export async function stillOf(thing: Thing, ctx: StillContext): Promise<Still> {
  const tag = thing.target?.to === "tag" ? thing.target.tag : thing.label;
  const rows = await readRows(ctx, tag, thing.part);
  if (!rows) return missing("database", `#${tag}`);
  const name = `#${rows.tag}`;
  const count = rows.shown.length;
  const picture = rows.view.type === "chart" ? chartPicture(rows, chartData(rows), ctx.theme) : null;
  return {
    ...(picture ? { picture } : {}),
    title: rows.views > 1 ? `${name} › ${rows.view.name}` : name,
    description: count === 0 ? `A ${KINDS[rows.view.type]} of the notes tagged ${name}: there are none${rows.tagged.length > 0 ? " that pass its filters" : " yet"}.` : `A ${KINDS[rows.view.type]} of the ${counted(count, "note")} tagged ${name}${count < rows.tagged.length ? " that pass its filters" : ""}.`,
    blocks: viewBlocks(rows),
  };
}
