// What cells and menus ask of the tag's schema: add an option to a select,
// or a property to the table. Both go through the tag store, which writes the
// schema through the core and toasts a refusal. One stable object that reads
// the latest schema, so a schema change redraws no cell.

import { createContext, useMemo } from "react";

import type { PropDef, TagSchema } from "../../../../lib/vault/types";
import { useTags } from "../../store";
import { useLatest } from "./context";
import { addOption } from "./option-edit";

export interface SchemaTools {
  /** Adds `option` to the options of property `key`; true when the schema has it afterwards. */
  addOption(key: string, option: string): Promise<boolean>;
}

export const NO_SCHEMA_TOOLS: SchemaTools = { addOption: async () => false };

export const SchemaToolsContext = createContext<SchemaTools>(NO_SCHEMA_TOOLS);

/** Saves a tag's properties; whether the core took them. */
export const saveDefs = (tag: string, defs: readonly PropDef[]) => useTags.getState().saveProperties(tag, [...defs]);

export function useSchemaTools(schema: TagSchema | null): SchemaTools {
  const latest = useLatest(schema);
  return useMemo<SchemaTools>(
    () => ({
      async addOption(key, option) {
        const current = latest.current;
        if (!current) return false;
        const next = addOption(current.properties, key, option);
        // The schema already has it: nothing to write.
        if (!next) return current.properties.some((d) => d.key === key && d.options.some((o) => o.toLowerCase() === option.trim().toLowerCase()));
        return saveDefs(current.name, next);
      },
    }),
    [latest],
  );
}
