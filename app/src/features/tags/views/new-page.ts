// The one way a view makes a page: with the values that let the view show it,
// in the source's own way or as a note carrying the tag.

import { useMemo } from "react";

import type { NoteMeta } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";
import { addNote } from "../actions";
import { useNoteHome } from "../home";
import { prefill } from "./table/prefill";
import type { ViewProps } from "./types";

export type NewPage = (title: string, props?: Record<string, unknown>, quiet?: boolean) => Promise<NoteMeta | null>;

/** Makes a page in the view's source. `props` (a column's value, a group's) stand over the values its filters imply. Null when it was refused, which is told; `quiet` says nothing when it worked. */
export function useNewPage({ tag, schema, view, project = null, add }: Pick<ViewProps, "tag" | "schema" | "view" | "project" | "add">): NewPage {
  const home = useNoteHome();
  return useMemo(
    () => async (title, props = {}, quiet = false) => {
      // With "match any" no one filter is implied.
      const values = { ...prefill(view.filter_mode === "any" ? undefined : view.filter, schema), ...props };
      try {
        if (add) return await add(title.trim(), values);
        return (await addNote(tag, title, values, { project: project ?? home.project, parent: home.parent }, quiet))?.meta ?? null;
      } catch (err) {
        useWorkspace.getState().toast(err instanceof Error ? err.message : String(err), "failed");
        return null;
      }
    },
    [tag, schema, view.filter, view.filter_mode, project, home.project, home.parent, add],
  );
}
