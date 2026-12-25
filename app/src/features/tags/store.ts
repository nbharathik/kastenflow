// The vault's tag schemas, for the Tag Database and the databases in pages.
// A saved view shows at once, then as the core wrote it; saved properties
// show once the core took them. A refusal is toasted and the schemas are
// read again.

import { create } from "zustand";

import type { PropDef, PropertyChange, PropertyReport, TagSchema, TagView } from "../../lib/vault/types";
import { isShown, withUnshown } from "../../lib/vault/unshown-views";
import { forgetSchemas, schemaOf } from "../panel/properties/schemas";
import { reloadOpenPage } from "../workspace/page/open-page";
import { useWorkspace } from "../workspace/store";
import { whole } from "./unread";

interface TagsState {
  /** Every schema, or null until they load. */
  schemas: TagSchema[] | null;
  load(): Promise<void>;
  /** Whether the core took them. */
  saveViews(tag: string, views: readonly TagView[]): Promise<boolean>;
  /** Whether the core took them. */
  saveProperties(tag: string, properties: PropDef[]): Promise<boolean>;
  /** Changes the properties, following new names and types into every note; null when it was refused. */
  changeProperties(tag: string, change: PropertyChange): Promise<PropertyReport | null>;
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** `next`, with each schema that says the same as before kept as the same object: a database reads them again whenever it opens, and need not be drawn again for it. */
function steady(before: TagSchema[] | null, next: TagSchema[]): TagSchema[] {
  if (!before) return next;
  const old = new Map(before.map((schema) => [schema.path, schema]));
  const kept = next.map((schema) => {
    const was = old.get(schema.path);
    return was && JSON.stringify(was) === JSON.stringify(schema) ? was : schema;
  });
  return kept.length === before.length && kept.every((schema, i) => schema === before[i]) ? before : kept;
}

/** Loads cross: the newest one's answer wins. */
let latest = 0;

export const useTags = create<TagsState>()((set, get) => {
  const replace = (schema: TagSchema) => {
    const list = get().schemas ?? [];
    const at = list.findIndex((s) => s.path === schema.path || s.name.toLowerCase() === schema.name.toLowerCase());
    set({ schemas: at < 0 ? [...list, schema] : list.map((s, i) => (i === at ? schema : s)) });
    forgetSchemas();
  };
  const refused = async (err: unknown) => {
    useWorkspace.getState().toast(message(err), "failed");
    await get().load();
  };
  return {
    schemas: null,
    async load() {
      const client = useWorkspace.getState().client;
      if (!client) return;
      const mine = ++latest;
      const schemas = await client.tagSchemas().catch(() => null);
      if (mine === latest && schemas) set({ schemas: steady(get().schemas, schemas) });
    },
    async saveViews(tag, views) {
      const client = useWorkspace.getState().client;
      if (!client) return false;
      const current = schemaOf(get().schemas, tag);
      // Views of a kind not known here are the file's: they stay in it, and are not sent.
      const next = views.filter(isShown).map(whole);
      if (current) replace({ ...current, views: withUnshown<Record<string, unknown>>(next, current.views) });
      try {
        replace(await client.setTagViews(tag, next));
        return true;
      } catch (err) {
        await refused(err);
        return false;
      }
    },
    async saveProperties(tag, properties) {
      const client = useWorkspace.getState().client;
      if (!client) return false;
      try {
        replace(await client.setTagProperties(tag, properties));
        return true;
      } catch (err) {
        await refused(err);
        return false;
      }
    },
    async changeProperties(tag, change) {
      const client = useWorkspace.getState().client;
      if (!client) return null;
      try {
        const report = await client.changeTagProperties(tag, change);
        replace(report.schema);
        // The notes were written too: their lists and the open pages follow.
        if (report.notes > 0) {
          await useWorkspace.getState().refresh();
          reloadOpenPage();
        }
        return report;
      } catch (err) {
        await refused(err);
        return null;
      }
    },
  };
});
