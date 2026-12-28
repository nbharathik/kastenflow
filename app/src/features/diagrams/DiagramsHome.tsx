import "./diagrams.css";

import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";

import { holdsFolder } from "../../lib/dropped-folder";
import { useWidth } from "../../lib/use-width";
import { favouriteItem } from "../../shell/favourite-item";
import type { MenuEntry } from "../../shell/menu-types";
import { homeItem, openEntries } from "../../shell/open-menu";
import { PointMenu } from "../../shell/PointMenu";
import { FilterButton, FilterChips, type FilterDef } from "../../ui/FilterChips";
import { EmptyState } from "../../ui/States";
import { Icon } from "../../ui/Icon";
import { RowList } from "../../ui/RowList";
import { SearchField } from "../../ui/SearchField";
import { Segmented } from "../../ui/Segmented";
import { useListField, useListKeys } from "../../ui/useListKeys";
import { ViewFrame } from "../../ui/ViewFrame";
import { projectTitle } from "../boards/store";
import { Dropdown } from "../library/Dropdown";
import { importDiagrams, newDiagram, IMPORT_ACCEPT } from "./actions";
import { drawFromScratch } from "./ai/actions";
import { diagramItems } from "./diagram-items";
import { DiagramCard, DiagramRow } from "./DiagramTile";
import { InstallNotice } from "./InstallNotice";
import { useDiagramEditor } from "./editor";
import { useDiagramHost } from "./host-store";
import { useDiagrams } from "./store";
import { usePlaceState } from "../workspace/place-state";
import { howFrom, useWorkspace } from "../workspace/store";

type Sort = "title" | "newest";
type Layout = "grid" | "list";

const LAYOUT_KEY = "kasten.diagrams.layout";
const readLayout = (): Layout => {
  try {
    return localStorage.getItem(LAYOUT_KEY) === "list" ? "list" : "grid";
  } catch {
    return "grid";
  }
};

/** The cards' least width and the gap between them: how many stand side by side is worked out from these, for the arrow keys. */
const CARD = 228;
const GAP = 16;

/** The choice of the project filter for diagrams outside every project. */
const NONE = "\u0000none";

/** The Diagrams view: every diagram as a card with its picture (or a row), searched, filtered by project and sorted; a way to
 * make one, import files made elsewhere and the offer to install the editor while it is missing. */
export function DiagramsHome() {
  const list = useDiagrams((s) => s.list);
  const loaded = useDiagrams((s) => s.loaded);
  const notes = useWorkspace((s) => s.notes);
  const installed = useDiagramEditor((s) => s.info?.installed ?? false);
  const [query, setQuery] = usePlaceState("query", "");
  const [project, setProject] = usePlaceState<string | null>("project", null);
  const [sort, setSort] = usePlaceState<Sort>("sort", "title");
  const [layout, setLayout] = useState<Layout>(readLayout);
  const [menu, setMenu] = useState<{ path: string; x: number; y: number } | null>(null);
  const [over, setOver] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const columns = Math.max(1, Math.floor((useWidth(box) + GAP) / (CARD + GAP)));

  useEffect(() => {
    void useDiagrams.getState().load();
    void useDiagramEditor.getState().refresh();
  }, []);

  // A picture that is missing or out of date is drawn again, quietly, while the editor is installed.
  useEffect(() => {
    if (!installed) return;
    for (const d of list) if (d.preview !== "fresh" && !d.problem) useDiagramHost.getState().redraw(d.path);
  }, [list, installed]);

  const projects = useMemo(() => [...new Set(list.map((d) => d.project).filter((p): p is string => p !== null))].sort((a, b) => projectTitle(notes, a).localeCompare(projectTitle(notes, b))), [list, notes]);

  const words = query.trim().toLowerCase();
  const shown = useMemo(() => {
    const kept = list.filter((d) => (project === null || (project === NONE ? d.project === null : d.project === project)) && (!words || d.title.toLowerCase().includes(words)));
    return sort === "newest" ? [...kept].sort((a, b) => b.modified - a.modified || a.title.localeCompare(b.title)) : kept;
  }, [list, project, words, sort]);

  const target = project === NONE ? null : project;
  const add = () => void newDiagram({ project: target });
  const rows = useMemo(() => shown.map((d) => d.path), [shown]);
  const keys = useListKeys({
    rows,
    layout: layout === "grid" ? "gallery" : "list",
    columns,
    main: true,
    onOpen: (path, event) => useWorkspace.getState().openPath(path, howFrom(event)),
    onNew: add,
    onFilter: () => field.current?.focus(),
    onMenu: (path, at) => setMenu({ path, ...at }),
    textOf: (path) => list.find((d) => d.path === path)?.title ?? "",
    actions: { trash: ([path]) => path && void useWorkspace.getState().trash(path) },
  });
  const typing = useListField(keys, "grid");
  const asked = menu && list.find((d) => d.path === menu.path);
  const filters: FilterDef[] = [
    {
      id: "project",
      label: "Project",
      icon: "project",
      value: project === null ? null : project === NONE ? "Not in a project" : projectTitle(notes, project),
      chosen: project,
      options: [{ value: NONE, label: "Not in a project" }, ...projects.map((p) => ({ value: p, label: projectTitle(notes, p) }))],
      onPick: setProject,
      onClear: () => setProject(null),
      list: true,
    },
  ];
  const choose = (next: Layout) => {
    setLayout(next);
    try {
      localStorage.setItem(LAYOUT_KEY, next);
    } catch {
      // The choice holds for this window.
    }
  };
  const drop = (event: DragEvent) => {
    setOver(false);
    if (!event.dataTransfer.files.length || holdsFolder(event.dataTransfer)) return;
    event.preventDefault();
    event.stopPropagation();
    void importDiagrams([...event.dataTransfer.files], target);
  };

  const more = useMemo<MenuEntry[]>(
    () => [{ label: "New from a draw.io template…", icon: <Icon name="template" className="size-4" />, hint: installed ? undefined : "needs the editor", onSelect: () => void newDiagram({ project: target, template: true }) }],
    [installed, target],
  );

  return (
    <ViewFrame
      title="Diagrams"
      className={`min-h-full pb-24 ${over ? "bg-soft" : ""}`}
      count={list.length || undefined}
      actions={[
        { id: "ai", label: "Draw with AI", icon: "sparkle", onSelect: () => drawFromScratch() },
        { id: "import", label: "Import…", icon: "upload", onSelect: () => file.current?.click() },
        ...(list.length === 0 ? [] : [{ id: "new", label: "New diagram", icon: "plus" as const, text: true, keys: "C", onSelect: add }]),
      ]}
      more={more}
    >
      <div
        className="min-h-[60vh]"
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
      >
      <input
        ref={file}
        type="file"
        multiple
        hidden
        accept={IMPORT_ACCEPT}
        aria-label="Import diagrams"
        onChange={(event) => {
          void importDiagrams([...(event.target.files ?? [])], target);
          event.target.value = "";
        }}
      />
      <InstallNotice className="mb-4" />

      {list.length > 0 && (
        <div className="ui-tools">
          <SearchField value={query} onChange={setQuery} placeholder="Find a diagram" main field={field} input={typing} />
          <FilterButton filters={filters} />
          <FilterChips filters={filters} onClearAll={() => setProject(null)} />
          <span className="ui-tools-end">
            <Dropdown
              quiet
              label="Sort"
              value={sort}
              display={sort === "title" ? "Sort: title" : "Sort: newest"}
              onChange={(next) => setSort(next as Sort)}
              options={[
                { value: "title", label: "Title" },
                { value: "newest", label: "Newest first" },
              ]}
            />
            <Segmented
              label="Layout"
              value={layout}
              iconsOnly
              choices={[
                { value: "grid", label: "Cards", icon: "gallery" },
                { value: "list", label: "List", icon: "list" },
              ]}
              onChange={choose}
            />
          </span>
        </div>
      )}

      {loaded && list.length === 0 && (
        <EmptyState icon="diagram" title="No diagrams yet" text="Draw one, or drop a .drawio file here." action={{ main: true, label: "Draw your first diagram", run: add }} />
      )}

      {list.length > 0 && shown.length === 0 && <p className="mt-10 text-center text-14 text-muted">No diagram matches.</p>}

      <div ref={box}>
        {shown.length > 0 && (
          <RowList label="Diagrams" keys={keys}>
            <div role="presentation" className={layout === "grid" ? "grid" : undefined} style={layout === "grid" ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: GAP } : undefined}>
              {shown.map((info) => {
                const Item = layout === "grid" ? DiagramCard : DiagramRow;
                return <Item key={info.path} info={info} project={info.project && projectTitle(notes, info.project)} />;
              })}
            </div>
          </RowList>
        )}
      </div>
      {menu && asked && <PointMenu x={menu.x} y={menu.y} label={asked.title} items={[...openEntries(asked.path), "divider", favouriteItem(asked.path), ...homeItem(asked.path), ...diagramItems(asked.path, notes)]} onClose={() => setMenu(null)} />}
      </div>
    </ViewFrame>
  );
}
