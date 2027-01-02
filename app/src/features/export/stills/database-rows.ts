// The rows a view of a tag database shows, worked out with the app's own rules (`tags/model.ts`), and what each cell says in words.

import type { Inline } from "@kastenflow/web-viewer/render";

import { dayOf, readableDate, stampDay } from "../../../lib/dates";
import type { NoteMeta, PropDef, TagSchema, TagView } from "../../../lib/vault/types";
import { relatedNote } from "../../panel/links/related";
import { schemaOf } from "../../panel/properties/schemas";
import { asList, asText, isChecked } from "../../panel/properties/values";
import { formulaDefs, formulaText, isFormula, NO_PROBLEMS, withFormulas, type CellProblems } from "../../tags/formula/rows";
import { applyView, notesWith, projectFolderOf, scoped, valueOf, viewsOf } from "../../tags/model";
import type { Column } from "../../tags/views/table/columns";
import { usePrefs } from "../../workspace/prefs";
import { joined, noteLink, quiet, words } from "./parts";
import type { StillContext } from "./registry";

export interface DatabaseRows {
  tag: string;
  schema: TagSchema | null;
  view: TagView;
  /** How many views the database has. */
  views: number;
  schemas: TagSchema[];
  /** The tag's notes with their calculated cells, and those of them the view shows, in its order. */
  tagged: NoteMeta[];
  shown: NoteMeta[];
  problems: CellProblems;
  notes: readonly NoteMeta[];
}

/** The rows of the view called `name` (else the first) of the tag, or of `own`, a view that is not saved; null when nothing has the tag. */
export async function readRows(ctx: StillContext, tag: string, name: string, own?: TagView): Promise<DatabaseRows | null> {
  const schemas = await ctx.client.tagSchemas();
  const schema = schemaOf(schemas, tag) ?? null;
  const called = schema?.name ?? tag;
  const views = viewsOf(schema);
  const view = own ?? views.find((v) => v.name.toLowerCase() === name.trim().toLowerCase()) ?? views[0]!;
  const all = notesWith(ctx.notes, called);
  if (!schema && all.length === 0) return null;
  return rowsAmong(ctx, scoped(all, view, projectFolderOf(ctx.from)), { tag: called, schema, view, views: views.length, schemas });
}

/** The rows a view shows of the notes it covers. */
export async function rowsAmong(ctx: StillContext, covered: NoteMeta[], about: Pick<DatabaseRows, "tag" | "schema" | "view" | "views" | "schemas">): Promise<DatabaseRows> {
  const { tag, schema, view } = about;
  // Without the core's answer the calculated cells stay empty; the rest of the table still says what it says.
  const fill = formulaDefs(schema).length > 0 ? await ctx.client.tagFormulas(tag, ctx.today).catch(() => null) : null;
  const tagged = withFormulas(covered, fill);
  const shown = applyView(tagged, view, schema, { today: ctx.today, weekStart: usePrefs.getState().weekStart });
  return { ...about, tagged, shown: withoutSubItems(shown, tagged, view), problems: fill?.problems ?? NO_PROBLEMS, notes: ctx.notes };
}

/** "Hide sub-items" of the views that are no table and no calendar. */
function withoutSubItems(shown: NoteMeta[], tagged: readonly NoteMeta[], view: TagView): NoteMeta[] {
  if (view.type === "table" || view.type === "calendar" || view.hide_sub_items !== true) return shown;
  const ids = new Set(tagged.map((n) => n.id).filter(Boolean));
  return shown.filter((n) => !(n.parent && n.parent !== n.id && ids.has(n.parent)));
}

/** `[[Trip plan|the plan]]` as it reads. */
const plain = (text: string): string => text.replace(/\[\[([^[\]]+)\]\]/g, (_, inner: string) => inner.split("|").at(-1)!.split("#")[0]!.replace(/^.*\//, ""));

const WEB = /^(?:https?:\/\/|mailto:)\S+$/i;

/** A relation's note by its title; an id that names none stays as it is. */
export function relationName(rows: Pick<DatabaseRows, "notes">, value: string): Inline[] {
  const note = relatedNote(rows.notes, value);
  return note ? [noteLink(note)] : words(plain(value));
}

/** What a property of a note says, for a person. */
export function valueWords(rows: DatabaseRows, note: NoteMeta, def: PropDef): Inline[] {
  const value = valueOf(note, def.key);
  if (isFormula(def)) return rows.problems[note.path]?.[def.key] ? [quiet("Cannot be calculated")] : words(formulaText(value));
  switch (def.type) {
    case "checkbox":
      return words(isChecked(value) ? "☑" : "☐");
    case "date":
      return words(readableDate(value));
    case "relation":
      return joined(
        asList(value).map((item) => relationName(rows, item)),
        ", ",
      );
    case "url": {
      const href = asText(value).trim();
      return WEB.test(href) ? [{ type: "link", target: { to: "web", href }, children: words(href.replace(/^(?:https?:\/\/(?:www\.)?|mailto:)/i, "").replace(/\/$/, "")) }] : words(href);
    }
    default:
      return words(plain(asText(value)).trim());
  }
}

/** What a table's cell says. The title is the note's own link. */
export function cellWords(rows: DatabaseRows, note: NoteMeta, column: Column): Inline[] {
  if (column.kind === "title") return [noteLink(note)];
  if (column.def) return valueWords(rows, note, column.def);
  const value = valueOf(note, column.key);
  switch (column.key) {
    case "modified":
      // "5 minutes ago" is not true on paper for long.
      return words(typeof value === "number" && value > 0 ? stampDay(value) : "");
    case "tags":
      return words(asList(value).map((t) => `#${t}`).join(" "));
    case "type":
      return words(asText(value).replace(/^./, (c) => c.toUpperCase()));
    case "project":
      return words(asText(value));
    default:
      return words(readableDate(value));
  }
}

/** A note's properties on one line, as a card shows them: a select's value alone, a tick with its name, others after theirs. */
export function factLine(rows: DatabaseRows, note: NoteMeta, defs: readonly PropDef[]): Inline[] {
  return joined(
    defs.map((def): Inline[] => {
      const said = valueWords(rows, note, def);
      if (said.length === 0) return [];
      if (def.type === "checkbox") return isChecked(valueOf(note, def.key)) ? words(`✓ ${def.key}`) : [];
      return def.type === "select" || def.type === "multi_select" ? said : [...words(`${def.key}: `), ...said];
    }),
    " · ",
  );
}

/** A result of a calculation, its day written as every other day is. */
export const calcWords = (text: string): string => text.replace(/\d{4}-\d{2}-\d{2}$/, (day) => (dayOf(day) ? readableDate(day) : day));
