// What a view's rows hang on besides its own pages: the day, the day weeks
// start on, and the titles of the notes a relation names. Named here, so that
// the rows are worked out again when one of them changes and only then.

import { useMemo } from "react";

import type { TagSchema, TagView } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";
import { viewNow, type ViewNow } from "./match";
import { asksTitles } from "./model";
import { NO_TITLES, titlesOf, type Titles } from "./titles";

export function useViewNow(view: TagView, schema: TagSchema | null): { at: ViewNow; titles: Titles } {
  const { today, weekStart } = viewNow();
  const at = useMemo(() => ({ today, weekStart }), [today, weekStart]);
  const asks = asksTitles(view, schema);
  const notes = useWorkspace((s) => (asks ? s.notes : null));
  return { at, titles: notes ? titlesOf(notes) : NO_TITLES };
}
