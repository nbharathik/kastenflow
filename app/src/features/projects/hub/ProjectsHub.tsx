// Projects: every project at a glance, as a list in groups or a gallery of
// cards. Each says how it is going, what comes next, how far it is and when it
// is due. Search, filter, sort, pin, re-status and archive from here, and start
// a new project by typing its name. The data is one read of the project
// summaries, read again when the vault's notes, boards or decks change.

import "../state/state.css";
import "./hub.css";
import "./cards.css";

import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/shallow";

import { freeKey, inFocusedPane, modalOpen } from "../../../lib/keys";
import type { ProjectSummary } from "../../../lib/vault/project-types";
import { PointMenu } from "../../../shell/PointMenu";
import { Segmented, type Choice } from "../../../ui/Segmented";
import { ViewFrame } from "../../../ui/ViewFrame";
import { Loading } from "../../../ui/Wait";
import { usePeek } from "../../peek/store";
import { usePlaceState } from "../../workspace/place-state";
import { usePrefs } from "../../workspace/prefs";
import { moveProject } from "../../workspace/project-actions";
import { useWorkspace } from "../../workspace/store";
import { noteAt } from "../../workspace/tree";
import { NextActionDialog } from "../../review-screens/project/NextActionDialog";
import { refOfSummary, type ProjectRef } from "../../review-screens/project/refs";
import { setUpSkills } from "../skills/setup-skills";
import { askToTrash } from "../trash/request";
import { cardMenu } from "./card-menu";
import type { CardActions } from "./CardParts";
import { Gallery, Skeleton } from "./Collection";
import { HubBar } from "./HubBar";
import { HubEmpty, type EmptyKind } from "./HubEmpty";
import { HubList } from "./HubList";
import { canShift, openPageOf, shiftProject, togglePin } from "./hub-actions";
import { dueOf, groupProjects, landing, neighbour } from "./hub-groups";
import { filterProjects, hubStats, sortProjects, statusCounts, type Focus, type HubLayout, type HubStats } from "./hub-model";
import { hubFilters, type HubFilters } from "./hub-filters";
import { useHubPrefs } from "./hub-prefs";
import { NewProjectRow } from "./NewProjectRow";
import { StatStrip } from "./StatStrip";
import type { NavActions } from "./use-card-nav";
import { useSummaries } from "./use-summaries";

const LAYOUTS: readonly Choice<HubLayout>[] = [
  { value: "gallery", label: "Gallery", icon: "gallery" },
  { value: "list", label: "List", icon: "list" },
];

/** Among the archived projects nothing needs a look. */
const NO_STATS: HubStats = { active: 0, overdue: 0, projectsOverdue: 0, reviews: 0, stale: 0 };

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
  /** A new project is being named, in the first row. */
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
  const asList = prefs.layout === "list";
  const pick = useCallback(
    (away: boolean) => sortProjects(filterProjects(all, { status: prefs.status, archived: away, focus, text: searched }, now), prefs.sort, { projectOrder, pinnedProjects }),
    [all, now, prefs.status, focus, searched, prefs.sort, projectOrder, pinnedProjects],
  );
  const shown = useMemo(() => pick(archived), [pick, archived]);
  const groups = useMemo(() => (asList ? groupProjects(shown, archived ? [] : pick(true), archived) : []), [asList, shown, archived, pick]);
  const days = useWorkspace(useShallow((s) => all.map((p) => dueOf(noteAt(s.notes, p.path)?.props))));
  const dues = useMemo(() => new Map(all.flatMap((p, i) => (days[i] ? [[p.folder, days[i]] as const] : []))), [all, days]);
  const stats = useMemo(() => hubStats(all, now), [all, now]);
  const counts = useMemo(() => statusCounts(all, archived), [all, archived]);
  const archivedCount = useMemo(() => all.filter((s) => s.archived).length, [all]);
  const pinned = useMemo(() => new Set(pinnedProjects), [pinnedProjects]);
  const folders = useMemo(() => shown.map((s) => s.folder), [shown]);
  /** The order can be changed by hand when the list is whole and in that order. */
  const reorderable = prefs.sort === "manual" && prefs.status === "all" && !archived && focus === null && searched.trim() === "";

  // "/" goes to the search field and C (or N) names a new project, from anywhere in the window that is not a field.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat || !freeKey(event)) return;
      const makes = !event.shiftKey && /^[cn]$/i.test(event.key) && usePrefs.getState().singleKeys;
      // With several panes, only the one that has the focus answers; behind a dialog, none does.
      if ((event.key !== "/" && !makes) || modalOpen() || !inFocusedPane(root.current)) return;
      event.preventDefault();
      if (makes) return setNaming(true);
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
      if (s) openPageOf(s, how);
    },
    page: (folder, how) => {
      const s = byFolder(folder);
      if (s) openPageOf(s, how);
    },
    peek: (folder) => {
      const path = byFolder(folder)?.path;
      const { peek, open, close } = usePeek.getState();
      if (path && peek?.path === path) close();
      else if (path) open(path, "side");
    },
    pin: togglePin,
    trash: (folder) => {
      const s = byFolder(folder);
      if (s) askToTrash(s.path);
    },
    menu: (folder, at) => {
      const s = byFolder(folder);
      if (s) cardActions.menu(s, at, null);
    },
    shift: (folder, step) => reorderable && shiftProject(folders, folders.indexOf(folder), step),
  };

  const change = ({ status, archived }: Partial<HubFilters>) => {
    if (status !== undefined) choose({ status });
    if (archived !== undefined) setArchived(archived);
  };
  const filters = hubFilters({ status: prefs.status, archived }, change, { status: counts, archived: archivedCount });
  const on = filters.filter((f) => f.value !== null).length + (focus === null ? 0 : 1);
  const narrowed = on > 0 || text.trim() !== "";
  const clearFilters = () => {
    change({ status: "all", archived: false });
    setFocus(null);
  };
  const clear = () => {
    setText("");
    clearFilters();
  };
  const layouts = useMemo(() => <Segmented label="Layout" value={prefs.layout} choices={LAYOUTS} onChange={(layout) => choose({ layout })} iconsOnly />, [prefs.layout, choose]);
  const kind: EmptyKind | null = error !== null && list === null ? "error" : list === null ? null : all.length === 0 ? "none" : shown.length > 0 || groups.length > 0 ? null : archived && archivedCount === 0 ? "archived" : "matches";

  /** The project `s` may change places with, one step earlier or later. */
  const besides = (s: ProjectSummary, step: -1 | 1): string | null => {
    if (!reorderable) return null;
    if (asList) return neighbour(groups, pinned, s.folder, step);
    const at = folders.indexOf(s.folder);
    return canShift(folders, at, step) ? folders[at + step]! : null;
  };
  const shift = (s: ProjectSummary, step: -1 | 1) => {
    const other = besides(s, step);
    const at = folders.indexOf(s.folder);
    if (other) moveProject(folders, at, landing(folders, at, other, step === 1));
  };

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
            onDown={() => root.current?.querySelector<HTMLElement>("[data-card], [data-list-keys]")?.focus()}
            shown={narrowed ? `${shown.length} of ${archived ? all.length : counts.all}` : undefined}
          >
            <StatStrip stats={archived ? NO_STATS : stats} focus={focus} onFocus={setFocus} />
          </HubBar>
        )}
        {naming && <NewProjectRow onClose={() => setNaming(false)} />}
        {list === null &&
          error === null &&
          (asList ? (
            <Loading when label="Loading the projects" shape="list">
              {null}
            </Loading>
          ) : (
            <Skeleton />
          ))}
        {kind && !(kind === "none" && naming) && (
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
        {kind === null &&
          list !== null &&
          (asList ? (
            <HubList groups={groups} order={reorderable ? folders : null} now={now} pinned={pinned} dues={dues} actions={cardActions} still={text !== ""} />
          ) : (
            <Gallery shown={shown} now={now} pinned={pinned} cardActions={cardActions} navActions={navActions} />
          ))}
      </div>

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
            earlier: besides(menu.s, -1) !== null,
            later: besides(menu.s, 1) !== null,
            list: asList,
            onShift: (step) => shift(menu.s, step),
            onNextAction: (s) => setPinning(refOfSummary(s)),
          })}
        />
      )}
    </ViewFrame>
  );
}
