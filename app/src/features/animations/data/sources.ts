// Where the numbers of an animation can come from: a table in a page, the rows of a tag, a CSV file or a picture in assets/. What is read
// from a page or a tag goes into the animation's own file as CSV and nowhere else: none of it is handed to a model here.

import type { AnimationInput, InputSource } from "@kasten-slides/animation/file";

import { isoDay } from "../../../lib/dates";
import type { NoteMeta, TagSchema, VaultClient } from "../../../lib/vault/types";
import { relatedNote } from "../../panel/links/related";
import { schemaOf } from "../../panel/properties/schemas";
import { asList, asText, isChecked } from "../../panel/properties/values";
import { formulaDefs, withFormulas } from "../../tags/formula/rows";
import { applyView, notesWith, type TagInfo, valueOf, vaultTags } from "../../tags/model";
import { type Column, tableColumns } from "../../tags/views/table/columns";
import { titleOf } from "../../workspace/names";
import { flushPath } from "../../workspace/page/open-page";
import { columnNames, type Csv, csvOf, readCsv } from "./csv";
import { type PageTable, tablesIn } from "./page-tables";

/** The vault calls that read pages and tags. */
export type SourceReader = Pick<VaultClient, "list" | "read" | "tagSchemas" | "tagFormulas">;

type TableSource = Extract<InputSource, { kind: "table" }>;

/** Where an input's value was read, when it says so in a way this version understands. */
export function sourceOf(input: AnimationInput): InputSource | null {
  // As the file has it: another program may have written anything.
  const from = input.from as unknown as Record<string, unknown> | null | undefined;
  if (input.kind !== "table" || input.value === undefined || typeof from !== "object" || from === null) return null;
  if (from.kind === "tag" && typeof from.tag === "string" && from.tag.trim()) return input.from!;
  return from.kind === "table" && typeof from.page === "string" && Number.isInteger(from.index) && (from.index as number) >= 0 ? input.from! : null;
}

/** The page a source names: by its id, which stays when it is renamed or moved, or by its path. */
export const pageOf = (notes: readonly NoteMeta[], page: string): NoteMeta | undefined => notes.find((n) => n.id === page) ?? notes.find((n) => n.path === page);

/** The source a table of `page` is from now on read again at. */
export const tableSource = (page: Pick<NoteMeta, "id" | "path">, { index, heading }: PageTable): TableSource => ({ kind: "table", page: page.id ?? page.path, index, ...(heading !== undefined && { heading }) });

/** The tables of a page, with what was typed in it a moment ago. */
export async function pageTables(client: Pick<VaultClient, "read">, path: string): Promise<PageTable[]> {
  // Words that cannot be saved now stay in the page, which says so itself; the table is read as the file has it.
  await flushPath(path).catch(() => {});
  return tablesIn((await client.read(path)).text);
}

export const tableCsv = (table: Pick<PageTable, "header" | "rows">): Csv => csvOf(table.header, table.rows);

const headerOf = (value: string) => JSON.stringify(readCsv(value)[0] ?? []);

/**
 * The table a source means among those the page has now. Tables come and go above it, so its place alone is not enough: it is looked for
 * under its heading, or by its columns where that heading is gone, and of several the one with the same columns nearest to its old place
 * is taken. Null when none is like it: another table's numbers are worse than old ones.
 */
export function findTable(tables: readonly PageTable[], source: TableSource, value: string): PageTable | null {
  const wanted = headerOf(value);
  const alike = (list: readonly PageTable[]) => list.filter((table) => JSON.stringify(columnNames(table.header)) === wanted);
  const nearest = (list: readonly PageTable[]) => [...list].sort((a, b) => Math.abs(a.index - source.index) - Math.abs(b.index - source.index))[0] ?? null;
  // Without a heading there is only its place to go by, so columns that are the same count for more.
  if (source.heading === undefined) return nearest(alike(tables)) ?? tables.find((table) => table.index === source.index) ?? null;
  const under = tables.filter((table) => table.heading === source.heading);
  return nearest(alike(under)) ?? nearest(under) ?? nearest(alike(tables));
}

/** Every column of a tag's rows: the title, then its properties; those the rows carry where the tag has no description. */
function columnsFor(schema: TagSchema | null, rows: readonly NoteMeta[]): Column[] {
  const everything = { name: "All", type: "table" } as const;
  if (schema) return tableColumns(everything, schema);
  const keys = [...new Set(rows.flatMap((note) => Object.keys(note.props)))].filter((key) => key !== "title");
  return [...tableColumns(everything, null), ...keys.map((key): Column => ({ key, label: key, kind: "prop", type: "text", def: null }))];
}

/** A cell as the tag's table shows it, but for numbers and days, which stay as a program can count with them. */
function cellText(note: NoteMeta, { key, kind, type }: Column, notes: readonly NoteMeta[]): string {
  if (kind === "title") return titleOf(note);
  const value = valueOf(note, key);
  if (type === "checkbox") return isChecked(value) ? "Yes" : "No";
  if (type === "relation") return asList(value).map((item) => { const other = relatedNote(notes, item); return other ? titleOf(other) : item; }).join(", ");
  if (typeof value === "boolean") return value ? "Yes" : "No";
  // The parts a sum in floating point leaves behind are no part of the number.
  if (typeof value === "number") return Number.isFinite(value) ? String(Number(value.toPrecision(12))) : "";
  return asText(value);
}

/** The rows of a tag as CSV, by title; null when no page has the tag and nothing describes it. */
export async function tagCsv(client: SourceReader, tag: string, known?: readonly NoteMeta[]): Promise<Csv | null> {
  const [notes, schemas] = await Promise.all([known ?? client.list(), client.tagSchemas()]);
  const schema = schemaOf(schemas, tag) ?? null;
  const name = schema?.name ?? tag;
  const carrying = notesWith(notes, name);
  if (!schema && carrying.length === 0) return null;
  const filled = carrying.length > 0 && formulaDefs(schema).length > 0 ? withFormulas(carrying, await client.tagFormulas(name, isoDay(new Date()))) : carrying;
  const rows = applyView(filled, { name: "All", type: "table" }, schema);
  const columns = columnsFor(schema, rows);
  return csvOf(columns.map((column) => column.label), rows.map((note) => columns.map((column) => cellText(note, column, notes))));
}

/** What a source holds now, with where it stands now; null when it is gone. A vault that cannot be read rejects: that is not the same. */
export async function readSource(client: SourceReader, source: InputSource, value: string, notes: readonly NoteMeta[]): Promise<(Csv & { from: InputSource }) | null> {
  if (source.kind === "tag") {
    const csv = await tagCsv(client, source.tag, notes);
    return csv && { ...csv, from: source };
  }
  const page = pageOf(notes, source.page);
  const table = page && findTable(await pageTables(client, page.path), source, value);
  if (!page || !table) return null;
  const { heading: _, ...rest } = source;
  // Keys of the source this version does not know stay.
  return { ...tableCsv(table), from: { ...rest, ...tableSource(page, table) } };
}

/** The tags that have rows, most used first. */
export async function tagsWithRows(client: Pick<VaultClient, "tagSchemas">, notes: readonly NoteMeta[]): Promise<TagInfo[]> {
  const used = notes.filter((note) => note.kind !== "template").flatMap((note) => note.tags.map((tag) => ({ tag, count: 1 })));
  return vaultTags(used, await client.tagSchemas()).filter((info) => info.count > 0);
}
