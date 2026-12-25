// A view in a page as the views of a database draw one: its pages, their
// properties, and what can be done with it. Every change of the view is a change
// of its text in the page, and is taken back with the page's own undo.

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";

import type { NoteMeta, PropDef, TagSchema, TagView } from "../../lib/vault/types";
import type { PagesViewApi } from "../pages/editor/links";
import { runAll, tellAll } from "../pick/run-all";
import { valuesFor, type DropSpot } from "../tags/drop-place";
import type { CellProblems } from "../tags/formula/rows";
import { useFormulasOf } from "../tags/formula/use-formulas-of";
import { useTags } from "../tags/store";
import type { ViewSource } from "../tags/views/types";
import { placeOf } from "../workspace/links";
import { titleOf } from "../workspace/names";
import { newPageHome } from "../workspace/page/new-page-home";
import { useWorkspace } from "../workspace/store";
import { noteAt } from "../workspace/tree";
import { addLinks, readForm, reorder, takeOut, withKind, withSettings, type PagesForm, type PagesKind } from "./form";
import { changeView, known } from "./live";
import { changeOf, orderOf, pagesOf, viewFor, type PagesShown } from "./pages";
import { linksTo, refusal } from "./place";
import { changesFormula, ownAfter, propertiesOf, readProperties, schemaFor } from "./schema";
import type { Settings } from "./settings";

const NOT_NOW = "This page cannot be changed right now.";
const NONE: readonly TagSchema[] = [];

export interface Pages {
  form: PagesForm;
  shown: PagesShown;
  /** Why calculated cells have no value. */
  problems: CellProblems;
  schema: TagSchema;
  view: TagView;
  source: Required<Pick<ViewSource, "add" | "takeOut" | "reorder" | "saveProperties">>;
  onChange(next: TagView): void;
  setKind(kind: PagesKind): void;
  /** Writes settings of the view; undefined takes one out. False when it was refused, which is told. */
  set(change: Settings): boolean;
  /** Adds links to these pages: at the spot they were dropped, with the value of the group there, else at the end. */
  addPages(paths: readonly string[], spot?: DropSpot): void;
}

/** `page` says where the page the view stands in is now. Null when the text is no view (any more). */
export function usePages(api: PagesViewApi, page: () => string): Pages | null {
  const source = useSyncExternalStore(api.subscribe, api.source);
  const notes = useWorkspace((s) => s.notes);
  const schemas = useTags((s) => s.schemas);
  useEffect(() => {
    if (useTags.getState().schemas === null) void useTags.getState().load();
  }, []);
  useEffect(() => {
    const forget = known({ api, page });
    return () => forget();
  }, [api, page]);

  const form = useMemo(() => readForm(source), [source]);
  // Read on every draw: a rename or a move changes the notes, which draws.
  const path = page();
  const linked = useMemo(() => {
    const here = noteAt(notes, path);
    return pagesOf(form?.items ?? [], notes, here ? placeOf(here) : { path, project: null });
  }, [form, notes, path]);
  const found = useMemo(() => propertiesOf(linked.notes, schemas ?? NONE), [linked.notes, schemas]);
  const kept = form?.settings.properties;
  const own = useMemo(() => readProperties(kept), [kept]);
  const schema = useMemo(() => schemaFor(found, own), [found, own]);
  const calculated = useFormulasOf(schemas ?? NONE, schema.properties, linked.notes);
  const shown = useMemo(() => ({ ...linked, notes: calculated.notes }), [linked, calculated.notes]);
  const view = useMemo(() => (form ? viewFor(form, schema) : null), [form, schema]);

  /** Changes the view's text, or says why not. */
  const change = useCallback(
    (edit: (source: string) => string): boolean => {
      const why = refusal(page()) ?? (changeView({ api, page }, edit) ? null : NOT_NOW);
      if (why) useWorkspace.getState().toast(why, "failed");
      return why === null;
    },
    [api, page],
  );

  return useMemo(() => {
    if (!form || !view) return null;
    const saveProperties = async (next: PropDef[]) => {
      const lost = found.find((def) => !next.some((d) => d.key === def.key));
      if (lost) {
        useWorkspace.getState().toast(`“${lost.key}” is a property of the pages themselves. Hide it here instead.`, "failed");
        return false;
      }
      if (changesFormula(schema.properties, next)) {
        useWorkspace.getState().toast("A formula belongs to a tag. Add or change it in the tag's database, and it shows here too.", "failed");
        return false;
      }
      const mine = ownAfter(found, own, next);
      return change((text) => withSettings(text, { properties: mine.length > 0 ? mine : undefined }));
    };
    const linksOf = (paths: readonly string[]) => {
      const { notes } = useWorkspace.getState();
      const here = page();
      return linksTo(here, paths.filter((p) => p !== here && !shown.places.has(p)).flatMap((p) => noteAt(notes, p) ?? []));
    };
    return {
      form,
      shown,
      problems: calculated.problems,
      schema,
      view,
      set: (settings) => change((text) => withSettings(text, settings)),
      setKind: (kind) => void change((text) => withKind(kind !== "list" && kind !== "gallery" && view.columns?.length === 0 ? withSettings(text, { columns: undefined }) : text, kind)),
      onChange: (next) => {
        const { settings, kind } = changeOf(view, next);
        change((text) => withSettings(kind ? withKind(text, kind) : text, settings));
      },
      addPages: (paths, spot) => {
        const links = linksOf(paths);
        const over = spot?.over ? shown.places.get(spot.over)?.[0] : undefined;
        if (links.length > 0 && !change((text) => addLinks(text, links, over === undefined ? undefined : over + (spot!.after ? 1 : 0)))) return;
        if (spot?.group) void giveValue(paths, spot.group, schema);
      },
      source: {
        add: (title, props = {}) => addPage(title, props, page, (path) => change((text) => addLinks(text, linksOf([path])))),
        takeOut: (paths) => void change((text) => takeOut(text, paths.flatMap((p) => shown.places.get(p) ?? []))),
        reorder: (paths) => void change((text) => reorder(text, orderOf(paths, shown.places, form.items.length))),
        saveProperties,
      },
    };
  }, [form, view, shown, calculated.problems, schema, found, own, change, page]);
}

/** Gives the pages the value of the group they were dropped in. */
async function giveValue(paths: readonly string[], group: NonNullable<DropSpot["group"]>, schema: TagSchema): Promise<void> {
  const { notes } = useWorkspace.getState();
  const values = valuesFor(paths.flatMap((path) => noteAt(notes, path) ?? []), group, schema);
  if (values.length === 0) return;
  const ran = await runAll(values.map(({ note, props }) => ({ kind: "update_props", path: note.path, props })), { reason: `Put pages in ${group.label}` });
  tellAll(ran, { noun: "page", did: (some) => `Put ${some} in ${group.label}`, undone: "Put the value back" });
}

/** Makes a page where one made in the page the view stands in goes, and has it linked. */
async function addPage(title: string, props: Record<string, unknown>, page: () => string, link: (path: string) => boolean): Promise<NoteMeta | null> {
  const { notes, create, toast, openPath } = useWorkspace.getState();
  // Asked first, so that no page is made that has no place in the view.
  const why = refusal(page());
  if (why) {
    toast(why, "failed");
    return null;
  }
  const values = Object.fromEntries(Object.entries(props).filter(([, v]) => v !== null && v !== undefined && v !== ""));
  const made = await create({ kind: "page", title: title.trim(), props: values, ...newPageHome(noteAt(notes, page())) }, false);
  if (!made) return null;
  if (!link(made.meta.path)) toast(`“${titleOf(made.meta)}” was made, but is not in this view`, { label: "Open", run: () => openPath(made.meta.path) });
  return made.meta;
}
