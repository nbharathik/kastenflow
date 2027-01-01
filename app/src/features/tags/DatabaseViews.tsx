// A tag's database under its name: the bar with its views, and the view in
// front with the pages it shows. The same in a tab and in a page.

import { useDeferredValue, useMemo, useRef, useState } from "react";

import type { NoteMeta, TagSchema, TagView } from "../../lib/vault/types";
import { usePlaceState } from "../workspace/place-state";
import { AddExistingPages } from "./AddExistingPages";
import { withoutFilters } from "./bar/fields";
import { FilteredEmpty } from "./bar/FilteredEmpty";
import type { Views } from "./bar/use-views";
import type { DropSpot } from "./drop-place";
import { FormulaProblems, useFormulaRows } from "./formula/use-formula-rows";
import { applyView, findInView } from "./model";
import { askToRename } from "./rename/request";
import { SchemaEditor } from "./SchemaEditor";
import { useTags } from "./store";
import { ParentTitlesProvider, useSubItems } from "./sub-items";
import { TagDropZone } from "./TagDropZone";
import { MadeContext, RevealedLine, useTagMembership, withRevealed } from "./use-membership";
import { ViewBar } from "./ViewBar";
import { ViewBody } from "./ViewBody";
import { ViewTabs } from "./ViewTabs";
import { openBeside } from "./views/beside";
import { KeptContext, useKept } from "./views/entries";
import { canPlace } from "./views/kanban/place";
import { useViewNow } from "./use-view-now";
import { useNewPage } from "./views/new-page";

interface Props {
  tag: string;
  schema: TagSchema | null;
  views: Views;
  /** The pages the view is about, filters aside. */
  carrying: NoteMeta[];
  /** In a page: the project folder it is in, for a view of one project's pages. */
  folder?: string | null;
  inPage?: boolean;
}

/** Their first or last row says how to go on, so nothing found takes only a line over them. */
const keepsShape = (view: TagView) => view.type !== "list" && view.type !== "gallery";

export function DatabaseViews({ tag, schema, views: state, carrying, folder = null, inPage = false }: Props) {
  const { views, index, view, select, save, change } = state;
  // Calculated cells are worked out by the core and laid over the rows.
  const calculated = useFormulaRows(tag, schema, carrying);
  const tagged = calculated.notes;
  const [query, setQuery] = usePlaceState(inPage ? `query ${tag}` : "query", "");
  // Typing stays instant; a long list catches up a moment later.
  const typed = useDeferredValue(query);
  const { at, titles } = useViewNow(view, schema);
  const passing = useMemo(() => applyView(tagged, view, schema, at, titles), [tagged, view, schema, at, titles]);
  const shown = useMemo(() => (typed.trim() ? findInView(passing, typed) : passing), [passing, typed]);
  const [editing, setEditing] = useState(false);
  // Pages dropped on the body, or picked with "Add existing pages", gain the tag.
  const membership = useTagMembership(tag, view, schema, folder);
  const kept = useKept(view.name, view, inPage);
  const takeIn = (paths: string[], spot?: DropSpot) => {
    kept.keep(paths);
    membership.add(paths, spot);
  };
  const listed = useMemo(() => withRevealed(shown, tagged, membership.revealed), [shown, tagged, membership.revealed]);
  const sub = useSubItems(tag, view, schema, tagged, listed, titles);

  const make = useNewPage({ tag, schema, view });
  const making = useRef(false);
  /** A page with the values the view asks for, beside the view with its title ready to type. */
  const newPage = async () => {
    if (making.current) return;
    making.current = true;
    const made = await make("", {}, true);
    making.current = false;
    if (!made) return;
    membership.made(made.path);
    kept.keep([made.path]);
    openBeside(made.path);
  };

  // Such a view shows what is filed in the project of the page it sits in.
  const homeless = view.scope === "project" && !inPage;
  const nothing = !homeless && listed.length === 0 && tagged.length > 0 && (typed.trim() !== "" || (view.filter?.length ?? 0) > 0);
  const searched = typed.trim() !== "" && !view.filter?.length;
  // Pages dragged in land where the pointer is.
  const place = { view, schema, ordered: canPlace(view, { schema }, tagged) };
  const clear = () => {
    setQuery("");
    if (view.filter?.length) change(withoutFilters(view));
  };

  return (
    <>
      <ViewBar
        view={view}
        schema={schema}
        shown={shown.length}
        total={tagged.length}
        rows={tagged}
        onChange={change}
        find={{ query, onQuery: setQuery }}
        subItems={{ menu: sub.menu, present: sub.chips !== null }}
        inPage={inPage}
        tabs={<ViewTabs views={views} active={index} schema={schema} onSelect={(i) => select(views[i]!.name)} onSave={save} />}
        onNew={homeless ? undefined : () => void newPage()}
        onNewForm={() => void import("../forms/open").then((m) => m.newWithForm(tag, folder))}
        onForms={() => void import("../forms/open").then((m) => m.chooseForm(tag, folder))}
        onAddExisting={() => membership.setPicking(true)}
        onSaveProperties={(properties) => useTags.getState().saveProperties(tag, properties)}
        onEditProperties={() => setEditing(true)}
        onRenameTag={inPage ? undefined : () => askToRename(tag)}
      />
      {nothing && keepsShape(view) && <FilteredEmpty line searched={searched} onClear={clear} />}
      <TagDropZone tag={tag} place={homeless ? undefined : place} onDrop={takeIn} className={inPage ? "" : "kasten-tagdb-body"}>
        {homeless ? (
          <p className="kasten-tag-empty">This view lists the notes filed in one project. In a project&rsquo;s page, type /database and pick it from the list.</p>
        ) : (
          <>
            <RevealedLine notes={listed.slice(shown.length)} view={view} schema={schema} onHide={membership.hideRevealed} />
            {nothing && !keepsShape(view) && <FilteredEmpty searched={searched} onClear={clear} />}
            {(!nothing || keepsShape(view)) && (
              <FormulaProblems value={calculated.problems}>
                <ParentTitlesProvider value={sub.chips}>
                  <MadeContext.Provider value={membership.made}>
                    <KeptContext.Provider value={kept}>
                      <ViewBody tag={tag} schema={schema} view={view} notes={sub.notes} pool={sub.pool} searched={nothing && typed.trim() !== ""} onChange={change} inPage={inPage} />
                    </KeptContext.Provider>
                  </MadeContext.Provider>
                </ParentTitlesProvider>
              </FormulaProblems>
            )}
          </>
        )}
      </TagDropZone>
      {membership.picking && <AddExistingPages tag={tag} onAdd={(paths) => takeIn(paths)} onClose={() => membership.setPicking(false)} />}
      {editing && <SchemaEditor tag={tag} schema={schema} onClose={() => setEditing(false)} />}
    </>
  );
}
