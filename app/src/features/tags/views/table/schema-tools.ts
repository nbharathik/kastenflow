// What cells and menus ask of the table's properties: add an option to a
// select, or a property to the table. They go through the tag store, which
// writes the tag's schema through the core and toasts a refusal, or to the
// source when it keeps its properties itself. One stable object that reads the
// latest schema, so a schema change redraws no cell.

import { createContext, useMemo } from "react";

import type { PropDef, PropertyChange, TagSchema } from "../../../../lib/vault/types";
import { applyChange } from "../../property-changes";
import { useTags } from "../../store";
import { useLatest } from "./context";
import { addOption } from "./option-edit";

export interface SchemaTools {
  /** Adds `option` to the options of property `key`; true when the schema has it afterwards. */
  addOption(key: string, option: string): Promise<boolean>;
  /** Saves the properties; null where there is nowhere to keep them. */
  save: ((defs: readonly PropDef[]) => Promise<boolean>) | null;
  /** Changes the properties, new names of options followed into the pages; `quiet` says nothing and is only for Ctrl+Z. */
  change(before: TagSchema, change: PropertyChange, quiet?: boolean): Promise<boolean>;
}

export const NO_SCHEMA_TOOLS: SchemaTools = { addOption: async () => false, save: null, change: async () => false };

export const SchemaToolsContext = createContext<SchemaTools>(NO_SCHEMA_TOOLS);

type SaveOwn = (properties: PropDef[]) => Promise<boolean>;

/** `tag` names the schema to write when there is none yet; null for a table that is not one tag's. `own` is the source's way of keeping its properties. */
export function useSchemaTools(schema: TagSchema | null, tag: string | null = null, own?: SaveOwn): SchemaTools {
  const latest = useLatest({ schema, tag, own });
  const can = own !== undefined || schema !== null || tag !== null;
  return useMemo<SchemaTools>(() => {
    const save = async (defs: readonly PropDef[]) => {
      const { schema, tag, own } = latest.current;
      if (own) return own([...defs]);
      const name = schema?.name ?? tag;
      return name === null ? false : useTags.getState().saveProperties(name, [...defs]);
    };
    return {
      save: can ? save : null,
      // A source that keeps its own properties has no pages to follow them into.
      change: (before, change, quiet) => (latest.current.own ? save(change.properties) : applyChange(before, change, quiet)),
      async addOption(key, option) {
        const { schema } = latest.current;
        if (!schema) return false;
        const next = addOption(schema.properties, key, option);
        // The schema already has it: nothing to write.
        if (!next) return schema.properties.some((d) => d.key === key && d.options.some((o) => o.toLowerCase() === option.trim().toLowerCase()));
        return save(next);
      },
    };
  }, [latest, can]);
}
