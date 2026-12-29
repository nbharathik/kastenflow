// Calculated cells for pages of several tags, as a view of picked pages shows
// them: each page has the values of its own tags' formulas. Where two of its
// tags calculate the same property, the first one's value stands.

import { useEffect, useMemo, useState } from "react";

import { isoDay } from "../../../lib/dates";
import type { FormulaFill, NoteMeta, PropDef, TagSchema } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";
import { formulaDefs, isFormula, NO_PROBLEMS, withFormulas } from "./rows";
import type { FormulaRows } from "./use-formula-rows";

/** The answers for several tags as one, for the properties in `keys`. */
export function mergeFills(fills: readonly FormulaFill[], keys: ReadonlySet<string>): FormulaFill {
  const merged: FormulaFill = { values: {}, problems: {} };
  const lay = <T,>(into: Record<string, Record<string, T>>, from: Record<string, Record<string, T>>) => {
    for (const [path, cells] of Object.entries(from)) for (const [key, value] of Object.entries(cells)) if (keys.has(key)) into[path] = { [key]: value, ...into[path] };
  };
  for (const fill of fills) {
    lay(merged.values, fill.values);
    lay(merged.problems, fill.problems);
  }
  return merged;
}

/** `properties` are the view's: only what is a formula there is laid over the pages. */
export function useFormulasOf(schemas: readonly TagSchema[], properties: readonly PropDef[], notes: NoteMeta[]): FormulaRows {
  const client = useWorkspace((s) => s.client);
  const keys = properties.filter(isFormula).map((def) => def.key).join("\n");
  // The tags that calculate something, with their formulas: a changed one means new answers.
  const asked = useMemo(() => {
    if (keys === "") return "";
    const used = new Set(notes.flatMap((note) => note.tags.map((tag) => tag.toLowerCase())));
    return JSON.stringify(schemas.filter((schema) => used.has(schema.name.toLowerCase()) && formulaDefs(schema).length > 0).map((schema) => [schema.name, formulaDefs(schema).map((def) => [def.key, def.formula])]));
  }, [keys, notes, schemas]);
  // Any note may count: a formula reads the notes a relation names, and the links to a page.
  const vault = useWorkspace((s) => (asked === "" ? null : s.notes));
  const [fill, setFill] = useState<{ for: string; answer: FormulaFill } | null>(null);
  useEffect(() => {
    if (!client || asked === "") return;
    let current = true;
    const today = isoDay(new Date());
    const tags = (JSON.parse(asked) as [string][]).map(([tag]) => tag);
    Promise.all(tags.map((tag) => client.tagFormulas(tag, today))).then(
      (fills) => current && setFill({ for: asked, answer: mergeFills(fills, new Set(keys.split("\n"))) }),
      () => current && setFill(null),
    );
    return () => {
      current = false;
    };
  }, [client, asked, keys, vault]);
  const answer = asked !== "" && fill?.for === asked ? fill.answer : null;
  return useMemo(() => (answer ? { notes: withFormulas(notes, answer), problems: answer.problems } : { notes, problems: NO_PROBLEMS }), [notes, answer]);
}
