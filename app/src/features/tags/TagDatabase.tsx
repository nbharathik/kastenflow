// A tag's database in a tab: the notes carrying it, through the tag's saved
// views (table, board, list, gallery, calendar or timeline) with each view's
// filters and sorts, all kept in the tag's YAML. Its name stands in the
// pane's row.

import "./tags.css";

import { useEffect, useMemo } from "react";

import type { TagViewKind } from "../../lib/vault/types";
import { ViewFrame } from "../../ui/ViewFrame";
import { schemaOf } from "../panel/properties/schemas";
import { useWorkspace } from "../workspace/store";
import { loadActive, saveActive } from "./active-view";
import { useViews } from "./bar/use-views";
import { DatabaseViews } from "./DatabaseViews";
import { notesWith } from "./model";
import { useSteady } from "./steady";
import { useTags } from "./store";

export { ViewBody } from "./ViewBody";

/** Views that use all the width there is; a list and a gallery stay easy to read across. */
const WIDE: readonly TagViewKind[] = ["table", "kanban", "timeline", "calendar", "chart"];

export function TagDatabase({ tag }: { tag: string }) {
  const schemas = useTags((s) => s.schemas);
  const notes = useWorkspace((s) => s.notes);
  useEffect(() => {
    void useTags.getState().load();
  }, []);
  const schema = schemaOf(schemas, tag) ?? null;
  const name = schema?.name ?? tag;
  const views = useViews(name, schema, loadActive(name), (view) => saveActive(name, view));
  const carrying = useSteady(useMemo(() => notesWith(notes, name), [notes, name]));

  return (
    <ViewFrame title={`#${name}`} count={carrying.length} className={`kasten-tagdb${WIDE.includes(views.view.type) ? " is-wide" : ""}`}>
      <DatabaseViews tag={name} schema={schema} views={views} carrying={carrying} />
    </ViewFrame>
  );
}
