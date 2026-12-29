// A chart of a tag as it is saved, worked out from the vault as it is now:
// what a slide takes its numbers from, and what a published page shows.

import { isoDay } from "../../../../lib/dates";
import type { NoteMeta, TagSchema, TagView, VaultClient } from "../../../../lib/vault/types";
import { relatedNote } from "../../../panel/links/related";
import { titleOf } from "../../../workspace/names";
import { usePrefs } from "../../../workspace/prefs";
import { useWorkspace } from "../../../workspace/store";
import { withFormulas } from "../../formula/rows";
import { applyView, notesWith, scoped, viewsOf } from "../../model";
import { chartOf, type ChartData } from "./data";

export interface SavedChart {
  tag: string;
  view: TagView;
  data: ChartData;
}

/** What a relation's id is called in a chart. */
export const titlesFrom = (notes: readonly NoteMeta[]) => (id: string): string => {
  const found = relatedNote(notes as NoteMeta[], id);
  return found ? titleOf(found) : id;
};

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The chart called `name` of the tag, or its first view when no name is given and that is a chart; null when it has none. */
export async function savedChart(client: VaultClient, tag: string, name: string): Promise<SavedChart | null> {
  const schema: TagSchema | null = (await client.tagSchemas()).find((s) => same(s.name, tag)) ?? null;
  const views = viewsOf(schema);
  const view = name ? views.find((v) => same(v.name, name)) : views[0];
  if (!schema || view?.type !== "chart") return null;
  const all = useWorkspace.getState().notes;
  const pages = notesWith(all, schema.name);
  const counted = schema.properties.some((p) => p.type === "formula") ? withFormulas(pages, await client.tagFormulas(schema.name, isoDay(new Date()))) : pages;
  const data = chartOf(applyView(scoped(counted, view, null), view, schema), view, schema, { weekStart: usePrefs.getState().weekStart, titleOf: titlesFrom(all) });
  return { tag: schema.name, view, data };
}
