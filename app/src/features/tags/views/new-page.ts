// The one way a view makes a page: with the values that let the view show it,
// in the source's own way or as a note carrying the tag.

import { useContext, useMemo } from "react";

import type { NoteMeta } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";
import { addNote } from "../actions";
import { useNoteHome } from "../home";
import { MadeContext } from "../use-membership";
import { KeptContext } from "./entries";
import { dayFill, fillOf } from "./table/prefill";
import type { ViewProps } from "./types";

export type NewPage = (title: string, props?: Record<string, unknown>, quiet?: boolean) => Promise<NoteMeta | null>;

/** Makes a page in the view's source. `props` (a column's value, a group's) stand over the values its filters imply. Null when it was refused, which is told; `quiet` says nothing when it worked. */
export function useNewPage({ tag, schema, view, project = null, add }: Pick<ViewProps, "tag" | "schema" | "view" | "project" | "add">): NewPage {
  const home = useNoteHome();
  // Told of each page, so that it stays in sight when the filters hide it, and where the view shows only its first entries.
  const told = useContext(MadeContext);
  const { keep } = useContext(KeptContext);
  return useMemo(
    () => async (title, props = {}, quiet = false) => {
      const values = { ...dayFill({ type: view.type, date: view.date, start: view.start }, schema), ...fillOf({ filter: view.filter, filter_mode: view.filter_mode }, schema), ...props };
      try {
        const made = add ? await add(title.trim(), values) : (await addNote(tag, title, values, { project: project ?? home.project, parent: home.parent }, quiet))?.meta;
        if (made) {
          told(made.path);
          keep([made.path]);
        }
        return made ?? null;
      } catch (err) {
        useWorkspace.getState().toast(err instanceof Error ? err.message : String(err), "failed");
        return null;
      }
    },
    [tag, schema, view.type, view.date, view.start, view.filter, view.filter_mode, project, home.project, home.parent, add, told, keep],
  );
}
