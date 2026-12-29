// What the overview writes to the vault: its saved tables go into the project
// page's `overview` property through the core's update_props (one commit each),
// in order, so two quick changes never write over each other; new pages and
// cards are made in the project's folder. The tables are shown at once from
// what the person did, and corrected from the page's own properties if a write
// fails.

import { useCallback, useEffect, useRef, useState } from "react";

import type { NoteMeta, TagView } from "../../../lib/vault/types";
import { ROW_FIELDS } from "../../tags/model";
import { placeOf, rowFill } from "../../tags/views/table/prefill";
import { writeProps } from "../../calendar/write";
import { useWorkspace } from "../../workspace/store";
import type { Say } from "../../workspace/undo";
import { overviewProp, readOverview, type Overview } from "./overview";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Writes the `overview` property of the page at `path`; an error when it could not. */
export type WriteOverview = (path: string, overview: string[] | null) => Promise<unknown>;

const writeAlone: WriteOverview = async (path, overview) => {
  const { client, noteChanged } = useWorkspace.getState();
  noteChanged((await writeProps(client!, path, { overview })).meta);
};

/** The overview of `project`, and a way to change it (false when it could not be written): kept in step with the page's properties, and written in order,
 * with `write` when more than the property changes. */
export function useSavedOverview(project: NoteMeta): [Overview, (next: Overview, say?: Say, write?: WriteOverview) => Promise<boolean>] {
  const fromPage = project.props.overview;
  const stamp = JSON.stringify(fromPage ?? null);
  const [overview, setOverview] = useState<Overview>(() => readOverview(project.props));
  const writing = useRef(0);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const latest = useRef(project);
  useEffect(() => {
    latest.current = project;
  });

  // Another window, an agent or an undo changed the property: follow it, unless a write of ours is still on its way.
  useEffect(() => {
    if (writing.current === 0) setOverview(readOverview(latest.current.props));
  }, [stamp]);

  const save = useCallback(async (next: Overview, say: Say = useWorkspace.getState().toast, write: WriteOverview = writeAlone) => {
    setOverview(next);
    writing.current++;
    const run = chain.current.then(async () => {
      if (!useWorkspace.getState().client) return false;
      try {
        await write(latest.current.path, overviewProp(next));
        return true;
      } catch (err) {
        say(`The project's views could not be saved: ${message(err)}`, "failed");
        setOverview(readOverview(latest.current.props));
        return false;
      }
    });
    chain.current = run;
    const written = await run;
    writing.current--;
    return written;
  }, []);

  return [overview, save];
}

/** What a new note in `view` gets: `given`, else what the view's filters ask for; its project, type and tags are not properties. */
export function propsFor(view: TagView | undefined, given?: Record<string, unknown>): Record<string, unknown> {
  const values = given ?? (view ? rowFill(view) : {});
  return Object.fromEntries(Object.entries(values).filter(([key]) => !(ROW_FIELDS as readonly string[]).includes(key)));
}

/** A new page called `title` in the project's folder, not opened (the view it was made in lists it): with `props`, else with what the filters of
 * `view` ask for. Null, with a notice, if it could not be made. */
export async function makeProjectPage(folder: string, title: string, view?: TagView, props?: Record<string, unknown>): Promise<NoteMeta | null> {
  const made = await useWorkspace.getState().create({ ...(view ? placeOf(view) : { kind: "page" as const }), title: title.trim(), project: folder, props: propsFor(view, props) }, false);
  return made?.meta ?? null;
}
