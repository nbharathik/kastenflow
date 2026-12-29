// In the question before several pages go to the trash: what each project
// among them takes along, which is everything in it.

import { useEffect, useState } from "react";

import type { ProjectContents } from "../../../lib/vault/types";
import { titleOf } from "../../workspace/names";
import { useWorkspace } from "../../workspace/store";
import { noteAt, projectFolder } from "../../workspace/tree";
import { takesWords } from "./contents";

/** Projects named one by one; the rest are counted. */
const MOST = 5;

export function ProjectsTake({ paths }: { paths: readonly string[] }) {
  const notes = useWorkspace((s) => s.notes);
  const going = paths.filter((p) => projectFolder(p) !== null);
  const named = going.slice(0, MOST).join("\n");
  const [found, setFound] = useState<ReadonlyMap<string, ProjectContents>>(new Map());

  useEffect(() => {
    const client = useWorkspace.getState().client;
    if (!named || !client) return;
    let live = true;
    // A project that cannot be counted still says that everything in it goes.
    const count = async (path: string) => [path, await client.projectContents(path).catch(() => null)] as const;
    void Promise.all(named.split("\n").map(count)).then((all) => {
      if (live) setFound(new Map(all.flatMap(([path, contents]) => (contents ? [[path, contents]] : []))));
    });
    return () => {
      live = false;
    };
  }, [named]);

  if (going.length === 0) return null;
  const more = going.length - MOST;
  return (
    <ul className="flex flex-col gap-1 text-ink">
      {named.split("\n").map((path) => {
        const note = noteAt(notes, path);
        return <li key={path}>{takesWords(note ? titleOf(note) : path, found.get(path) ?? null)}</li>;
      })}
      {more > 0 && <li>{more === 1 ? "One more project goes with everything in it." : `${more} more projects go, each with everything in it.`}</li>}
    </ul>
  );
}
