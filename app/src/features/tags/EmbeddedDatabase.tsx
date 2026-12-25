// A tag database inside a page: the Tag Database in small.
// Its views as tabs, with "+ View" to add a table, board, list, gallery or
// calendar; the view's filters and sorts; Properties (an icon), to add the
// details notes carry; and New (an icon). Switching tabs is this page's view of it; views,
// properties and notes are the tag's, the same as in the Tag Database.

import "./tags.css";

import { useEffect, useMemo, useState } from "react";

import type { TagView } from "../../lib/vault/types";
import { schemaOf } from "../panel/properties/schemas";
import { useWorkspace } from "../workspace/store";
import { AddExistingPages } from "./AddExistingPages";
import { DatabaseTools } from "./DatabaseTools";
import { FormulaProblems, useFormulaRows } from "./formula/use-formula-rows";
import { NoteHomeContext } from "./home";
import { applyView, notesWith, projectFolderOf, scoped, viewsOf } from "./model";
import { SchemaEditor } from "./SchemaEditor";
import { useTags } from "./store";
import { ParentTitlesProvider, useSubItems } from "./sub-items";
import { NewNote, ViewBody } from "./TagDatabase";
import { TagDropZone } from "./TagDropZone";
import { MadeContext, RevealedLine, useTagMembership, withRevealed } from "./use-membership";
import { changeWords, saveViews } from "./view-undo";
import { ViewBar } from "./ViewBar";
import { ViewTabs } from "./ViewTabs";

const NO_PAGE = () => null;

/** `page` says which page it sits in now (a rename or a move changes the
 * path): notes made here become its sub-pages. */
export function EmbeddedDatabase({
  tag,
  initial,
  page = NO_PAGE,
}: {
  tag: string;
  initial: string;
  page?: () => string | null;
}) {
  const schemas = useTags((s) => s.schemas);
  const notes = useWorkspace((s) => s.notes);
  useEffect(() => {
    if (useTags.getState().schemas === null) void useTags.getState().load();
  }, []);
  const schema = schemaOf(schemas, tag) ?? null;
  const name = schema?.name ?? tag;
  const views = useMemo(() => viewsOf(schema), [schema]);
  const [active, setActive] = useState(initial);
  const index = Math.max(
    0,
    views.findIndex((v) => v.name.toLowerCase() === active.toLowerCase()),
  );
  const view = views[index]!;
  // Read on every draw; a rename or a move changes the notes, which draws.
  const parent = page();
  // A view saved with `scope: project` (a tag's "This project") shows only what is
  // filed in the project this page is in, and nothing in a page with none.
  const folder = projectFolderOf(parent);
  const carrying = useMemo(
    () => scoped(notesWith(notes, name), view, folder),
    [notes, name, view, folder],
  );
  // Calculated cells are worked out by the core and laid over the rows.
  const calculated = useFormulaRows(name, schema, carrying);
  const tagged = calculated.notes;
  const shown = useMemo(
    () => applyView(tagged, view, schema),
    [tagged, view, schema],
  );
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const home = useMemo(() => ({ project: null, parent }), [parent]);
  // Pages dropped on the list, or picked with "Add existing pages", gain the tag.
  const membership = useTagMembership(name, view, schema, folder);
  const listed = useMemo(() => withRevealed(shown, tagged, membership.revealed), [shown, tagged, membership.revealed]);
  const sub = useSubItems(name, view, schema, tagged, listed);
  const change = (next: TagView) => {
    const text = changeWords(view, next);
    void saveViews(
      name,
      views.map((v, i) => (i === index ? next : v)),
      text === null ? null : { text },
    );
    if (next.name !== view.name) setActive(next.name);
  };
  if (schemas === null)
    return <p className="kasten-tag-empty">Opening #{tag}…</p>;
  return (
    <NoteHomeContext.Provider value={home}>
      <div className="kasten-db-embed-inner">
        <ViewTabs
          views={views}
          active={index}
          schema={schema}
          onSelect={(i) => setActive(views[i]!.name)}
          onSave={(next, selected, told) => {
            void saveViews(name, next, told);
            if (selected) setActive(selected);
          }}
        />
        <div className="kasten-db-embed-bar">
          <ViewBar
            view={view}
            schema={schema}
            shown={shown.length}
            total={tagged.length}
            rows={tagged}
            onChange={change}
            subItems={{ menu: sub.menu, present: sub.chips !== null }}
          />
          <DatabaseTools
            properties={schema?.properties.length ?? 0}
            onProperties={() => setEditing(true)}
            onAddExisting={() => membership.setPicking(true)}
            onNew={() => setAdding(true)}
          />
        </div>
        {adding && <NewNote tag={name} view={view} schema={schema} onMade={membership.made} onDone={() => setAdding(false)} />}
        <TagDropZone tag={name} onDrop={membership.add}>
          <RevealedLine
            notes={listed.slice(shown.length)}
            view={view}
            schema={schema}
            onHide={membership.hideRevealed}
          />
          <FormulaProblems value={calculated.problems}>
            <ParentTitlesProvider value={sub.chips}>
              <MadeContext.Provider value={membership.made}>
                <ViewBody
                  tag={name}
                  schema={schema}
                  view={view}
                  notes={sub.notes}
                  pool={sub.pool}
                  onChange={change}
                />
              </MadeContext.Provider>
            </ParentTitlesProvider>
          </FormulaProblems>
        </TagDropZone>
        {membership.picking && (
          <AddExistingPages
            tag={name}
            onAdd={membership.add}
            onClose={() => membership.setPicking(false)}
          />
        )}
        {editing && (
          <SchemaEditor
            tag={name}
            schema={schema}
            onClose={() => setEditing(false)}
          />
        )}
      </div>
    </NoteHomeContext.Provider>
  );
}
