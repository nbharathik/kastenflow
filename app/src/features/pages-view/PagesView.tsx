// A fixed list of pages in a page, shown as a list, a table, a gallery or a
// board. The same views as a tag's database, over the pages its links go to:
// adding a page adds its link, taking one out removes only the link, and a cell
// or a card changed writes to that page, as anywhere.

import "../tags/tags.css";
import "./pages-view.css";

import { useCallback, useDeferredValue, useMemo, useRef, useState } from "react";

import type { NoteMeta } from "../../lib/vault/types";
import { Button } from "../../ui/Button";
import { EmptyState } from "../../ui/States";
import type { PagesViewApi } from "../pages/editor/links";
import { PickPages } from "../tags/AddExistingPages";
import { FilteredEmpty } from "../tags/bar/FilteredEmpty";
import { withoutFilters } from "../tags/bar/fields";
import type { DropSpot } from "../tags/drop-place";
import { FormulaProblems } from "../tags/formula/use-formula-rows";
import { findInView, groupDef } from "../tags/model";
import { TagDropZone } from "../tags/TagDropZone";
import { ViewBar } from "../tags/ViewBar";
import { ViewBody } from "../tags/ViewBody";
import { openBeside } from "../tags/views/beside";
import { KeptContext, useKept } from "../tags/views/entries";
import { useNewPage } from "../tags/views/new-page";
import { byModified, matchTitles } from "../workspace/overlays/match";
import { useWorkspace } from "../workspace/store";
import { addStatus } from "./add-status";
import { shownIn, type PagesShown } from "./pages";
import { PagesHead } from "./PagesHead";
import { usePages, type Pages } from "./use-pages";

/** Rows the picker lists at once. */
const LISTED = 40;

/** `page` says where the page it stands in is now. */
export function PagesView({ api, page }: { api: PagesViewApi; page: () => string }) {
  const pages = usePages(api, page);
  return pages && <Shown pages={pages} page={page} fresh={api.fresh} />;
}

function Shown({ pages, page, fresh }: { pages: Pages; page: () => string; fresh: boolean }) {
  const { form, shown, problems, schema, view, source, onChange, setKind, set, addPages } = pages;
  const [query, setQuery] = useState("");
  const typed = useDeferredValue(query);
  const [picking, setPicking] = useState(fresh);
  const passing = useMemo(() => shownIn(shown.notes, view, schema), [shown.notes, view, schema]);
  const listed = useMemo(() => (typed.trim() ? findInView(passing, typed) : passing), [passing, typed]);
  const name = typeof form.settings.name === "string" ? form.settings.name.trim() : "";
  // Folds and scrolling are remembered under it.
  const tag = `pages in ${page()} ${name}`;

  const kept = useKept(view.name, view, true);
  const takeIn = (paths: readonly string[], spot?: DropSpot) => {
    kept.keep(paths);
    addPages(paths, spot);
  };
  const make = useNewPage({ tag, schema, view, add: source.add });
  const making = useRef(false);
  const newPage = async () => {
    if (making.current) return;
    making.current = true;
    const made = await make("");
    making.current = false;
    if (!made) return;
    kept.keep([made.path]);
    openBeside(made.path);
  };
  const offer = useCallback(
    (notes: readonly NoteMeta[], query: string) => {
      const free = notes.filter((note) => note.kind !== "template" && note.path !== page() && !shown.places.has(note.path));
      return query.trim() ? matchTitles(free, query, LISTED) : byModified(free).slice(0, LISTED);
    },
    [shown.places, page],
  );

  const empty = shown.notes.length === 0;
  const nothing = !empty && listed.length === 0;
  const startless = view.type === "kanban" && !groupDef(view, schema);
  const clear = () => {
    setQuery("");
    if (view.filter?.length) onChange(withoutFilters(view));
  };
  return (
    <div className="kasten-db-embed-inner kasten-pages">
      <ViewBar
        view={view}
        schema={schema}
        shown={listed.length}
        total={shown.notes.length}
        onChange={onChange}
        find={{ query, onQuery: setQuery }}
        inPage
        tabs={<PagesHead kind={form.kind} name={name} onKind={setKind} onName={(next) => set({ name: next || undefined })} onAddPages={() => setPicking(true)} />}
        onNew={() => void newPage()}
        onAddExisting={() => setPicking(true)}
        onSaveProperties={source.saveProperties}
      />
      <TagDropZone tag={tag} label="Add to this view" place={{ view, schema, ordered: !view.sort?.length }} onDrop={takeIn}>
        {empty ? (
          <EmptyState title="No pages here yet" action={{ label: "Add pages…", run: () => setPicking(true) }} />
        ) : startless ? (
          <NoStatus pages={pages} />
        ) : nothing ? (
          <FilteredEmpty line={view.type === "table" || view.type === "kanban"} onClear={clear} />
        ) : (
          <FormulaProblems value={problems}>
            <KeptContext.Provider value={kept}>
              <ViewBody tag={tag} schema={schema} view={view} notes={listed} pool={shown.notes} onChange={onChange} label={name || "Pages in this view"} inPage {...source} />
            </KeptContext.Provider>
          </FormulaProblems>
        )}
      </TagDropZone>
      <Absent shown={shown} />
      {picking && <PickPages label="Add pages to this view" find="Find pages to add" none="Every page is in this view already" offer={offer} onAdd={(paths) => takeIn(paths)} onClose={() => setPicking(false)} />}
    </div>
  );
}

/** A board of pages that have no choice to make columns from: one step gives them one, and says that it writes to them. */
function NoStatus({ pages: { shown, schema, form, set } }: { pages: Pages }) {
  const [busy, setBusy] = useState(false);
  const count = shown.notes.length;
  const run = async () => {
    setBusy(true);
    try {
      await addStatus({ notes: shown.notes, schema, form, set });
    } catch (err) {
      useWorkspace.getState().toast(err instanceof Error ? err.message : String(err), "failed");
    }
    setBusy(false);
  };
  return (
    <div className="kasten-pages-start" role="note">
      <p>A board makes its columns from a choice each page has, and these pages have none.</p>
      <Button tone="primary" size="sm" disabled={busy} onClick={() => void run()}>
        {count === 1 ? "Add a Status to this page" : `Add a Status to these ${count.toLocaleString()} pages`}
      </Button>
      <p className="kasten-pages-quiet">This writes “status: Todo” into {count === 1 ? "the page" : "the pages"}, where there is none.</p>
    </div>
  );
}

/** Says quietly that links lead nowhere now. They stay, and their pages come back with them. */
function Absent({ shown: { missing, unclear } }: { shown: PagesShown }) {
  if (missing + unclear === 0) return null;
  const parts = [
    ...(missing > 0 ? [missing === 1 ? "1 page is not here right now" : `${missing} pages are not here right now`] : []),
    ...(unclear > 0 ? [unclear === 1 ? "1 link fits several pages" : `${unclear} links fit several pages`] : []),
  ];
  return <p className="kasten-pages-quiet">{parts.join(". ")}</p>;
}
