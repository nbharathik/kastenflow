// Why the filters of a view let nothing through (why.ts), for the pages it
// chooses among.

import { useMemo } from "react";

import type { NoteMeta, TagSchema, TagView } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";
import { titlesOf } from "../titles";
import { fieldOf, fieldsOf } from "./conditions";
import { whyNever } from "./why";

/** Why each filter of a view lets nothing through, or null for one that works. */
export function useFilterProblems(view: TagView, schema: TagSchema | null, rows: readonly NoteMeta[] | undefined): (string | null)[] {
  const notes = useWorkspace((s) => s.notes);
  return useMemo(() => {
    const filters = view.filter ?? [];
    if (!rows || filters.length === 0) return filters.map(() => null);
    const fields = fieldsOf(schema, view);
    const known = new Set(fields.map((f) => f.key));
    return whyNever({ filters, any: view.filter_mode === "any", fieldOf: (key) => fieldOf(fields, view, key), known: (key) => known.has(key), rows, notes, titles: () => titlesOf(notes) });
  }, [view, schema, rows, notes]);
}
