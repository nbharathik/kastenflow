// A tag database inside a page: the Tag Database in small. Switching tabs is
// this page's view of it; views, properties and notes are the tag's, the same
// as in the Tag Database.

import "./tags.css";

import { useEffect, useMemo } from "react";

import type { TagSchema } from "../../lib/vault/types";
import { schemaOf } from "../panel/properties/schemas";
import { useWorkspace } from "../workspace/store";
import { useViews } from "./bar/use-views";
import { DatabaseViews } from "./DatabaseViews";
import { NoteHomeContext } from "./home";
import { notesWith, projectFolderOf, scoped } from "./model";
import { useSteady } from "./steady";
import { useTags } from "./store";

const NO_PAGE = () => null;

/** `page` says which page it sits in now (a rename or a move changes the
 * path): notes made here become its sub-pages. */
export function EmbeddedDatabase({ tag, initial, page = NO_PAGE }: { tag: string; initial: string; page?: () => string | null }) {
  const schemas = useTags((s) => s.schemas);
  // A rename or a move changes the notes, which draws, and the page is read on every draw.
  useWorkspace((s) => s.notes);
  useEffect(() => {
    if (useTags.getState().schemas === null) void useTags.getState().load();
  }, []);
  const parent = page();
  const home = useMemo(() => ({ project: null, parent }), [parent]);
  if (schemas === null) return <p className="kasten-tag-empty">Opening #{tag}…</p>;
  const schema = schemaOf(schemas, tag) ?? null;
  return (
    <NoteHomeContext.Provider value={home}>
      <InPage tag={schema?.name ?? tag} schema={schema} initial={initial} folder={projectFolderOf(parent)} />
    </NoteHomeContext.Provider>
  );
}

/** A view saved with `scope: project` (a tag's "This project") shows only what
 * is filed in the project this page is in, and nothing in a page with none. */
function InPage({ tag, schema, initial, folder }: { tag: string; schema: TagSchema | null; initial: string; folder: string | null }) {
  const notes = useWorkspace((s) => s.notes);
  const views = useViews(tag, schema, initial);
  const { view } = views;
  const carrying = useSteady(useMemo(() => scoped(notesWith(notes, tag), view, folder), [notes, tag, view, folder]));
  return (
    <div className="kasten-db-embed-inner">
      <DatabaseViews tag={tag} schema={schema} views={views} carrying={carrying} folder={folder} inPage />
    </div>
  );
}
