// Projects: every project at a glance, as a gallery of cards or a compact
// list. Each shows its status and health, how its to-dos are going, what to do
// next and when it last changed. Search, filter, sort, pin, re-status and archive from here, and start a
// new project from a setup. The data is one read of the project summaries,
// read again when the vault's notes, boards or decks change.

import "../state/state.css";
import "./hub.css";
import "./cards.css";

import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { freeKey, inFocusedPane, modalOpen } from "../../../lib/keys";
import type { ProjectSummary } from "../../../lib/vault/project-types";
import { PointMenu } from "../../../shell/PointMenu";
import { Segmented, type Choice } from "../../../ui/Segmented";
import { ViewFrame } from "../../../ui/ViewFrame";
import { usePlaceState } from "../../workspace/place-state";
import { usePrefs } from "../../workspace/prefs";
import { useWorkspace } from "../../workspace/store";
import { NextActionDialog } from "../../review-screens/project/NextActionDialog";
import { refOfSummary, type ProjectRef } from "../../review-screens/project/refs";
import { setUpSkills } from "../skills/setup-skills";
import { cardMenu } from "./card-menu";
import type { CardActions } from "./CardParts";
import { Collection, Skeleton } from "./Collection";
import { HubBar } from "./HubBar";
import { HubEmpty, type EmptyKind } from "./HubEmpty";
import { canShift, openOverviewOf, openPageOf, shiftProject, togglePin } from "./hub-actions";
import { filterProjects, hubStats, sortProjects, statusCounts, type Focus, type HubLayout } from "./hub-model";
import { hubFilters, type HubFilters } from "./hub-filters";
import { useHubPrefs } from "./hub-prefs";
import { NewProject } from "./NewProject";
import type { NavActions } from "./use-card-nav";
import { useSummaries } from "./use-summaries";

const LAYOUTS: readonly Choice<HubLayout>[] = [
  { value: "gallery", label: "Gallery", icon: "gallery" },
  { value: "list", label: "List", icon: "list" },
];

interface MenuAt {
  s: ProjectSummary;
  x: number;
  y: number;
}

export function ProjectsHub() {
  const vault = useWorkspace((s) => s.client?.label ?? "");
  const { list, now, error, reload } = useSummaries();
  const prefs = useHubPrefs((s) => s.prefs);
  const projectOrder = usePrefs((s) => s.projectOrder);
  const pinnedProjects = usePrefs((s) => s.pinnedProjects);
  const [text, setText] = usePlaceState("text", "");
  const [archived, setArchived] = usePlaceState("archived", false);
  const [focus, setFocus] = usePlaceState<Focus | null>("focus", null);
  const [settingUp, setSettingUp] = useState(false);
  const startSkills = () => {
    setSettingUp(true);
    void setUpSkills().finally(() => setSettingUp(false));
  };
  const [naming, setNaming] = useState(false);
  const [menu, setMenu] = useState<MenuAt | null>(null);
  /** The project whose next action is being picked. */
  const [pinning, setPinning] = useState<ProjectRef | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const searched = useDeferredValue(text);

  // The choices made for this vault, read before the first paint.
  useLayoutEffect(() => {
    useHubPrefs.getState().open(vault);
  }, [vault]);
  const choose = useHubPrefs.getState().set;

  const all = useMemo(() => list ?? [], [list]);
  const shown = useMemo(
    () => sortProjects(filterProjects(all, { status: prefs.status, archived, focus, text: searched }, now), prefs.sort, { projectOrder, pinnedProjects }),
    [all, now, prefs.status, archived, focus, searched, prefs.sort, projectOrder, pinnedProjects],
  );
  const stats = useMemo(() => hubStats(all, now), [all, now]);
  const counts = useMemo(() => statusCounts(all, archived), [all, archived]);
  const archivedCount = useMemo(() => all.filter((s) => s.archived).length, [all]);
  const pinned = useMemo(() => new Set(pinnedProjects), [pinnedProjects]);
  const folders = useMemo(() => shown.map((s) => s.folder), [shown]);
  /** The order can be changed by hand when the list is whole and in that order. */
  const reorderable = prefs.sort === "manual" && prefs.status === "all" && !archived && focus === null && searched.trim() === "";

  // "/" goes to the search field from anywhere in the window that is not a field.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey || !freeKey(event)) return;
      // With several panes, only the one that has the focus answers; behind a dialog, none does.
      if (modalOpen() || !inFocusedPane(root.current)) return;
      event.preventDefault();
      field.current?.focus();
      field.current?.select();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const cardActions = useMemo<CardActions>(
    () => ({
      menu(s, at, from) {
        anchor.current = from;
        // The "…" button of a card whose menu is open closes it, as a menu button does.
        setMenu((was) => (from !== null && was?.s.folder === s.folder ? null : { s, x: at.x, y: at.y }));
      },
    }),
    [],
  );
  const byFolder = (folder: string) => shown.find((s) => s.folder === folder);
  const navActions: NavActions = {
    open: (folder, how) => {
      const s = byFolder(folder);
      if (s) openOverviewOf(s, how);
    },
    page: (folder, how) => {
      const s = byFolder(folder);
      if (s) openPageOf(s, how);
    },
    pin: togglePin,
    menu: (folder, at) => {
      const s = byFolder(folder);
      if (s) cardActions.menu(s, at, null);
    },
    shift: (folder, step) => reorderable && shiftProject(folders, folders.indexOf(folder), step),
  };

  const change = ({ status, ...rest }: Partial<HubFilters>) => {
    if (status !== undefined) choose({ status });
    if (rest.focus !== undefined) setFocus(rest.focus);
    if (rest.archived !== undefined) setArchived(rest.archived);
  };
  const filters = hubFilters({ status: prefs.status, focus, archived }, change, { status: counts, stats, archived: archivedCount });
  const on = filters.filter((f) => f.value !== null).length;
  const narrowed = on > 0 || text.trim() !== "";
  const clearFilters = () => change({ status: "all", focus: null, archived: false });
  const clear = () => {
    setText("");
    clearFilters();
  };
  const layouts = useMemo(() => <Segmented label="Layout" value={prefs.layout} choices={LAYOUTS} onChange={(layout) => choose({ layout })} iconsOnly />, [prefs.layout, choose]);
  const kind: EmptyKind | null = error !== null && list === null ? "error" : list === null ? null : all.length === 0 ? "none" : shown.length > 0 ? null : archived && archivedCount === 0 ? "archived" : "matches";

  return (
    <ViewFrame
      title="Projects"
      count={kind === "none" || list === null ? undefined : counts.all}
      middle={kind === "none" || list === null ? undefined : layouts}
      actions={[
        { id: "skills", label: settingUp ? "Setting up…" : "Set up Skills", icon: "book", disabled: settingUp, onSelect: startSkills },
        { id: "new", label: "New project", icon: "plus", text: true, onSelect: () => setNaming(true) },
      ]}
    >
      <div className="kasten-hub" ref={root}>
        {kind !== "none" && kind !== "error" && list !== null && (
          <HubBar
            field={field}
            text={text}
            onText={setText}
            filters={filters}
            onClearFilters={clearFilters}
            sort={prefs.sort}
            onSort={(sort) => choose({ sort })}
            onDown={() => root.current?.querySelector<HTMLElement>("[data-card]")?.focus()}
            shown={narrowed ? `${shown.length} of ${archived ? all.length : counts.all}` : undefined}
          />
        )}
        {list === null && error === null && <Skeleton />}
        {kind && (
          <HubEmpty
            kind={kind}
            error={error}
            filters={on}
            searched={searched.trim()}
            onNew={() => setNaming(true)}
            onClear={kind === "archived" ? () => setArchived(false) : clear}
            onRetry={reload}
          />
        )}
        {kind === null && list !== null && <Collection shown={shown} layout={prefs.layout} now={now} pinned={pinned} cardActions={cardActions} navActions={navActions} />}
      </div>

      {naming && <NewProject onClose={() => setNaming(false)} />}
      {pinning && <NextActionDialog project={pinning} onClose={() => setPinning(null)} />}
      {menu && (
        <PointMenu
          x={menu.x}
          y={menu.y}
          label={`${menu.s.title} options`}
          anchor={anchor}
          onClose={() => setMenu(null)}
          items={cardMenu({
            s: menu.s,
            pinned: pinned.has(menu.s.folder),
            earlier: reorderable && canShift(folders, folders.indexOf(menu.s.folder), -1),
            later: reorderable && canShift(folders, folders.indexOf(menu.s.folder), 1),
            onShift: (step) => shiftProject(folders, folders.indexOf(menu.s.folder), step),
            onNextAction: (s) => setPinning(refOfSummary(s)),
          })}
        />
      )}
    </ViewFrame>
  );
}
