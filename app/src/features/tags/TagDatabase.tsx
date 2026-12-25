// A tag's database: the notes
// carrying it, through the tag's saved views (table, board, list or
// calendar or gallery) with each view's filters and sorts, all kept in the
// tag's YAML.

import "./tags.css";

import { Suspense, lazy, useEffect, useMemo, useState } from "react";

import type { TagSchema, TagView } from "../../lib/vault/types";
import { Menu } from "../../shell/Menu";
import { Icon } from "../../ui/Icon";
import { CalendarView } from "../calendar/CalendarView";
import { chipStyle, schemaOf, swatch } from "../panel/properties/schemas";
import { usePlaceState } from "../workspace/place-state";
import { useWorkspace } from "../workspace/store";
import { addNote } from "./actions";
import { loadActive, saveActive } from "./active-view";
import { AddExistingPages } from "./AddExistingPages";
import { DatabaseTools } from "./DatabaseTools";
import { FormulaProblems, useFormulaRows } from "./formula/use-formula-rows";
import { useNoteHome } from "./home";
import { applyView, findInView, notesWith, viewsOf } from "./model";
import { askToRename } from "./rename/request";
import { SchemaEditor } from "./SchemaEditor";
import { useTags } from "./store";
import { ParentTitlesProvider, useSubItems } from "./sub-items";
import { TagDropZone } from "./TagDropZone";
import { MadeContext, RevealedLine, useTagMembership, withRevealed } from "./use-membership";
import { changeWords, saveViews } from "./view-undo";
import { ViewBar } from "./ViewBar";
import { ViewTabs } from "./ViewTabs";
import { GalleryView } from "./views/GalleryView";
import { KanbanView } from "./views/KanbanView";
import { ListView } from "./views/ListView";
import { fillOf } from "./views/table/prefill";
import { TableView } from "./views/TableView";
import type { ViewProps } from "./views/types";

/** The timeline loads when a database first shows one. */
const TimelineView = lazy(() => import("./views/TimelineView").then((m) => ({ default: m.TimelineView })));

export function ViewBody(props: ViewProps) {
  switch (props.view.type) {
    case "kanban":
      return <KanbanView {...props} />;
    case "list":
      return <ListView {...props} />;
    case "gallery":
      return <GalleryView {...props} />;
    case "calendar":
      return <CalendarView scope={{ tag: props.tag, date: props.view.date, notes: props.notes, fill: fillOf(props.view, props.schema) }} />;
    case "timeline":
      return (
        <Suspense fallback={<p className="kasten-tag-empty">Loading the timeline…</p>}>
          <TimelineView {...props} />
        </Suspense>
      );
    default:
      return <TableView {...props} />;
  }
}

export function TagDatabase({ tag }: { tag: string }) {
  const schemas = useTags((s) => s.schemas);
  const notes = useWorkspace((s) => s.notes);
  useEffect(() => {
    void useTags.getState().load();
  }, []);

  const schema = schemaOf(schemas, tag) ?? null;
  const name = schema?.name ?? tag;
  const views = useMemo(() => viewsOf(schema), [schema]);
  const [active, setActive] = useState(() => loadActive(name));
  const index = Math.max(0, views.findIndex((v) => v.name === active));
  const view = views[index]!;
  const carrying = useMemo(() => notesWith(notes, name), [notes, name]);
  // Calculated cells are worked out by the core and laid over the rows.
  const calculated = useFormulaRows(name, schema, carrying);
  const tagged = calculated.notes;
  const [query, setQuery] = usePlaceState("query", "");
  const shown = useMemo(() => findInView(applyView(tagged, view, schema), query), [tagged, view, schema, query]);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  // Pages dropped on the body, or picked with "Add existing pages", gain the tag.
  const membership = useTagMembership(name, view, schema, null);
  const listed = useMemo(() => withRevealed(shown, tagged, membership.revealed), [shown, tagged, membership.revealed]);
  const sub = useSubItems(name, view, schema, tagged, listed);

  const change = (next: TagView) => {
    const text = changeWords(view, next);
    void saveViews(name, views.map((v, i) => (i === index ? next : v)), text === null ? null : { text });
    if (next.name !== view.name) select(next.name);
  };
  const select = (viewName: string) => {
    setActive(viewName);
    saveActive(name, viewName);
  };
  const tone = swatch(schema?.color);

  return (
    <div className="kasten-tagdb">
      <header className="kasten-tagdb-head">
        <h1>
          <span className="kasten-tagdb-chip" style={chipStyle(tone)}>
            #{name}
          </span>
        </h1>
        <span className="text-13 text-muted">
          {tagged.length.toLocaleString()} {tagged.length === 1 ? "note" : "notes"}
        </span>
        <span className="flex-1" />
        {/* Together, so a narrow window puts all of them on the next line and not one. */}
        <span className="kasten-tagdb-acts">
          <DatabaseTools properties={schema?.properties.length ?? 0} onProperties={() => setEditing(true)} onAddExisting={() => membership.setPicking(true)} onNew={() => setAdding(true)} />
          <Menu label={`Options for #${name}`} buttonClass="kasten-tagdb-button is-icon" items={[{ label: "Rename or merge this tag…", icon: <Icon name="edit" className="size-4" />, onSelect: () => askToRename(name) }]}>
            <Icon name="more" className="size-4" />
          </Menu>
        </span>
      </header>
      {adding && <NewNote tag={name} view={view} schema={schema} onMade={membership.made} onDone={() => setAdding(false)} />}
      <ViewTabs
        views={views}
        active={index}
        schema={schema}
        onSelect={(i) => select(views[i]!.name)}
        onSave={(next, selected, told) => {
          void saveViews(name, next, told);
          if (selected) select(selected);
        }}
      />
      <ViewBar view={view} schema={schema} shown={shown.length} total={tagged.length} rows={tagged} onChange={change} find={{ query, onQuery: setQuery }} subItems={{ menu: sub.menu, present: sub.chips !== null }} />
      <TagDropZone tag={name} onDrop={membership.add} className="kasten-tagdb-body">
        {view.scope === "project" ? (
          // Such a view shows what is filed in the project of the page it sits in.
          <p className="kasten-tag-empty">This view lists the notes filed in one project. In a project&rsquo;s page, type /database and pick it from the list.</p>
        ) : (
          <>
            <RevealedLine notes={listed.slice(shown.length)} view={view} schema={schema} onHide={membership.hideRevealed} />
            <FormulaProblems value={calculated.problems}>
              <ParentTitlesProvider value={sub.chips}>
                <MadeContext.Provider value={membership.made}>
                  <ViewBody tag={name} schema={schema} view={view} notes={sub.notes} pool={sub.pool} onChange={change} />
                </MadeContext.Provider>
              </ParentTitlesProvider>
            </FormulaProblems>
          </>
        )}
      </TagDropZone>
      {membership.picking && <AddExistingPages tag={name} onAdd={membership.add} onClose={() => membership.setPicking(false)} />}
      {editing && <SchemaEditor tag={name} schema={schema} onClose={() => setEditing(false)} />}
    </div>
  );
}

interface NewNoteProps {
  tag: string;
  /** The view in front: the note takes the values its filters ask for. */
  view: TagView;
  schema: TagSchema | null;
  onMade(path: string): void;
  onDone(): void;
}

/** A title field for a new note carrying the tag. */
export function NewNote({ tag, view, schema, onMade, onDone }: NewNoteProps) {
  const [title, setTitle] = useState("");
  const home = useNoteHome();
  const submit = async () => {
    const note = title.trim() ? await addNote(tag, title, fillOf(view, schema), home) : null;
    if (note) onMade(note.meta.path);
    onDone();
  };
  return (
    <form
      className="kasten-tagdb-new"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <input
        autoFocus
        aria-label={`New note in #${tag}`}
        placeholder={`New note in #${tag}…`}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onDone()}
        onBlur={() => !title.trim() && onDone()}
      />
      <button type="submit" disabled={!title.trim()}>
        Add
      </button>
    </form>
  );
}
