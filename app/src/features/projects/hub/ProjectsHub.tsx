// Projects: every project at a glance, and what to do next in each. Above the
// list stand the few that need a look. The same projects can be seen as a
// list, as cards, as a board by status and on a timeline; each way keeps its
// own grouping and order. The page paints what it showed last time, then
// follows the vault: nothing here has to be opened again to be right.

import "../state/state.css";
import "./hub.css";

import { lazy, Suspense, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { inFocusedPane, modalOpen, typingIn } from "../../../lib/keys";
import type { MenuEntry, MenuItem } from "../../../shell/menu-types";
import { PointMenu } from "../../../shell/PointMenu";
import { Icon } from "../../../ui/Icon";
import { Segmented } from "../../../ui/Segmented";
import { ViewFrame } from "../../../ui/ViewFrame";
import { Loading } from "../../../ui/Wait";
import { NextActionDialog } from "../../review-screens/project/NextActionDialog";
import { refOfSummary, type ProjectRef } from "../../review-screens/project/refs";
import { usePrefs } from "../../workspace/prefs";
import { moveProject } from "../../workspace/project-actions";
import { useWorkspace } from "../../workspace/store";
import { setUpSkills } from "../skills/setup-skills";
import { cardMenu } from "./card-menu";
import { canShift, openPageOf } from "./hub-actions";
import { landing, neighbour, type HubGroup } from "./hub-groups";
import { statusCounts, type Focus } from "./hub-model";
import { useHubPrefs } from "./hub-prefs";
import { HubBar } from "./HubBar";
import { HubEmpty, type EmptyKind } from "./HubEmpty";
import { HubList } from "./HubList";
import { HubMenus, type Asked } from "./HubMenus";
import { arrange, focusCounts, grouped } from "./page/arrange";
import { isActive } from "./page/item";
import { GoOnRows } from "./page/GoOnRows";
import { latestItems, sinceItems } from "./page/latest";
import { useLeft, useLeftScroll } from "./page/left";
import { NeedsLook } from "./page/NeedsLook";
import { PauseAsk } from "./page/PauseForm";
import { SectionBoundary, SectionError } from "./page/Section";
import { crossTo } from "./page/sections";
import { useSince } from "./page/since";
import { StepPopover } from "./page/StepPopover";
import { addPage } from "./page/step-actions";
import { currentIn, elementOf } from "./page/where";
import { useHeldOrder } from "./page/use-held-order";
import { useProjectItems } from "./page/use-items";
import type { HubActions, Way, WayGroup, WayProps } from "./page/way-props";

const CardsWay = lazy(() => import("./page/ways/CardsWay").then((m) => ({ default: m.CardsWay })));
const BoardWay = lazy(() => import("./page/ways/BoardWay").then((m) => ({ default: m.BoardWay })));
const TimelineWay = lazy(() => import("./page/ways/TimelineWay").then((m) => ({ default: m.TimelineWay })));
const ProjectPeek = lazy(() => import("./page/peek/ProjectPeek").then((m) => ({ default: m.ProjectPeek })));
const GoThrough = lazy(() => import("./page/through/GoThrough").then((m) => ({ default: m.GoThrough })));
const NewProject = lazy(() => import("./page/make/NewProject").then((m) => ({ default: m.NewProject })));

const WAY_CHOICES = [
  { value: "list", label: "List", icon: "list" },
  { value: "cards", label: "Cards", icon: "gallery" },
  { value: "board", label: "Board", icon: "kanban" },
  { value: "timeline", label: "Timeline", icon: "timeline" },
] as const;

interface MenuAt {
  /** The project's own menu, what was worked on last in it, or what others changed. */
  what: "project" | "latest" | "since";
  folder: string;
  x: number;
  y: number;
  select?: MenuItem | undefined;
}

export function ProjectsHub() {
  const vault = useWorkspace((s) => s.client?.label ?? "");
  const { items, now, today, keys, error, noSteps, reload } = useProjectItems();
  // The choices made for this vault, read before the first paint.
  useLayoutEffect(() => void useHubPrefs.getState().open(vault), [vault]);
  const prefs = useHubPrefs((s) => s.prefs);
  const { set: choose, setWay } = useHubPrefs.getState();
  const projectOrder = usePrefs((s) => s.projectOrder);
  const pinnedProjects = usePrefs((s) => s.pinnedProjects);
  const [text, setText] = useLeft(vault, "text", "");
  const [archived, setArchived] = useLeft(vault, "archived", false);
  const [focus, setFocus] = useLeft<Focus | null>(vault, "focus", null);
  const [settingUp, setSettingUp] = useState(false);
  /** A new project is being made. */
  const [making, setMaking] = useState(false);
  const [through, setThrough] = useState(false);
  const [beside, setBeside] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const [asked, setAsked] = useState<Asked | null>(null);
  /** Where a to-do is being typed: in the row of a section, or at an element. */
  const [typing, setTyping] = useState<{ folder: string; in: "needs" | "projects" | HTMLElement } | null>(null);
  /** The project whose next action is being picked. */
  const [pinning, setPinning] = useState<ProjectRef | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const searched = useDeferredValue(text);

  const all = useMemo(() => items ?? [], [items]);
  const byFolder = useMemo(() => new Map(all.map((i) => [i.folder, i])), [all]);
  const since = useSince(all);
  const { way, status } = prefs;
  const { group, sort } = prefs.ways[way];
  const order = useMemo(() => ({ projectOrder, pinnedProjects }), [projectOrder, pinnedProjects]);
  const shown = useMemo(() => arrange(all, { status, archived, focus, text: searched }, sort, order, now), [all, status, archived, focus, searched, sort, order, now]);
  // What is archived stands folded at the end of the whole list, and only there.
  const whole = status === "all" && !archived && focus === null && searched.trim() === "";
  const away = useMemo(() => (whole && way === "list" ? arrange(all, { status, archived: true, focus: null, text: "" }, sort, order, now) : []), [whole, way, all, status, sort, order, now]);
  const next = useMemo(() => grouped(shown, away, group, archived), [shown, away, group, archived]);

  // The groups keep their places while the hand is in them.
  const ids = useMemo(() => next.map((g) => ({ id: g.id, items: g.items.map((i) => i.folder) })), [next]);
  const there = useCallback((folder: string) => byFolder.has(folder), [byFolder]);
  const held = useHeldOrder(ids, JSON.stringify([way, group, sort, status, archived, focus, searched]), there);
  const names = useRef(new Map<string, string>());
  for (const g of next) names.current.set(g.id, g.name);
  const groups = useMemo<WayGroup[]>(() => held.groups.map((g) => ({ id: g.id, name: names.current.get(g.id) ?? "", items: g.items.flatMap((f) => byFolder.get(f) ?? []) })), [held.groups, byFolder]);
  const inOrder = useMemo(() => groups.filter((g) => g.id !== "group:archived").flatMap((g) => g.items), [groups]);

  const counts = useMemo(() => statusCounts(all.map((i) => i.s), false), [all]);
  const looks = useMemo(() => focusCounts(all, now), [all, now]);
  const archivedCount = useMemo(() => all.filter((i) => i.s.archived).length, [all]);
  const active = useMemo(() => all.filter((i) => isActive(i.s)), [all]);
  const pinned = useMemo(() => new Set(pinnedProjects), [pinnedProjects]);
  const folders = useMemo(() => shown.map((i) => i.folder), [shown]);
  /** The order can be changed by hand while the list is whole and in that order. */
  const reorderable = sort === "manual" && whole;
  useLeftScroll(vault, root, items !== null);

  // "/" goes to the filter, C makes a project; A adds a to-do and N a page to the project the keys are on, O lists what was worked on last in it.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented || event.repeat || typingIn(event.target)) return;
      const letter = event.shiftKey ? "" : event.key.toLowerCase();
      // With several panes, only the one that has the focus answers; behind a dialog, none does.
      if ((event.key !== "/" && !/^[cano]$/.test(letter)) || !usePrefs.getState().singleKeys || modalOpen() || !root.current || !inFocusedPane(root.current)) return;
      const on = event.key === "/" || letter === "c" ? null : currentIn(root.current);
      if ((letter === "a" || letter === "o") && !on) return;
      event.preventDefault();
      if (event.key === "/") {
        field.current?.focus();
        field.current?.select();
      } else if (letter === "a") latest.current.edit(on!, "step");
      else if (letter === "o") list.current("latest", on!);
      else if (on) addPage(on);
      else setMaking(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const { moved } = held;
  const state = useRef({ byFolder, way });
  state.current = { byFolder, way };
  const actions = useMemo<HubActions>(
    () => ({
      open: (folder, how) => {
        const s = state.current.byFolder.get(folder)?.s;
        if (s) openPageOf(s, how);
      },
      menu: (folder, at, from, select) => {
        anchor.current = from;
        // What the menu does (a status, a pin, the archive) is the person's own doing.
        moved();
        // The "…" button of a row whose menu is open closes it, as a menu button does.
        setMenu((was) => (from !== null && was?.folder === folder ? null : { what: "project", folder, x: at.x, y: at.y, select }));
      },
      peek: setBeside,
      edit: (folder, what) => {
        const item = state.current.byFolder.get(folder);
        if (!item) return;
        const el = elementOf(root.current, folder);
        const section = el?.closest<HTMLElement>("[data-section]")?.dataset.section;
        if (what === "step") return setTyping({ folder, in: section === "needs" ? "needs" : state.current.way === "list" || !el ? "projects" : el });
        if (what === "status") moved();
        const box = el?.getBoundingClientRect();
        // At the row, not at the pointer: a tall card's menu opens near its top.
        setAsked({ kind: what === "day" ? "date" : "status", projects: [item.s], x: (box?.left ?? 0) + 40, y: box ? Math.min(box.bottom, box.top + 40) : 0 });
      },
      moved,
    }),
    [moved],
  );
  const latest = useRef(actions);
  latest.current = actions;
  /** Opens a list of what is in the project, under its row or card. */
  const openList = useCallback((what: "latest" | "since", folder: string) => {
    anchor.current = null;
    const box = elementOf(root.current, folder)?.getBoundingClientRect();
    setMenu({ what, folder, x: (box?.left ?? 0) + 40, y: box ? Math.min(box.bottom, box.top + 40) : 0 });
  }, []);
  const list = useRef(openList);
  const onLatest = useCallback((folder: string) => openList("latest", folder), [openList]);
  const onSince = useCallback((folder: string) => openList("since", folder), [openList]);

  const middle = useMemo(() => <Segmented label="How to look at them" value={way} choices={WAY_CHOICES} onChange={(value: Way) => choose({ way: value })} iconsOnly />, [way, choose]);
  const more = useMemo<MenuEntry[]>(
    () => [
      {
        label: settingUp ? "Setting up…" : "Set up Skills",
        icon: <Icon name="book" className="size-4" />,
        disabled: settingUp,
        onSelect: () => {
          setSettingUp(true);
          void setUpSkills().finally(() => setSettingUp(false));
        },
      },
    ],
    [settingUp],
  );

  const clear = () => {
    setText("");
    setFocus(null);
    setArchived(false);
    choose({ status: "all" });
  };
  const kind: EmptyKind | null = items === null ? (error === null ? null : "error") : all.length === 0 ? "none" : groups.length > 0 ? null : archived && archivedCount === 0 ? "archived" : "matches";
  const asHub = () => groups.map((g) => ({ ...g, items: g.items.map((i) => i.s) })) as unknown as HubGroup[];
  /** The project it may change places with, one step earlier or later. */
  const besides = (folder: string, step: -1 | 1): string | null => {
    if (!reorderable || way === "timeline") return null;
    if (way === "list" || group !== "none") return neighbour(asHub(), pinned, folder, step);
    const at = folders.indexOf(folder);
    return canShift(folders, at, step) ? folders[at + step]! : null;
  };
  const shift = (folder: string, step: -1 | 1) => {
    const other = besides(folder, step);
    const at = folders.indexOf(folder);
    if (other) moveProject(folders, at, landing(folders, at, other, step === 1));
  };

  const wayProps: WayProps = { items: inOrder, groups, group, today, now, keys, beside, actions };
  const typeIn = (section: "needs" | "projects") => (folder: string | null) => setTyping(folder === null ? null : { folder, in: section });
  const typeNeeds = useMemo(() => typeIn("needs"), []);
  const typeList = useMemo(() => typeIn("projects"), []);
  const besideItem = beside === null ? undefined : byFolder.get(beside);
  const menuItem = menu && byFolder.get(menu.folder);
  const typed = typing && byFolder.get(typing.folder);

  return (
    <ViewFrame
      title="Projects"
      count={items === null || all.length === 0 ? undefined : counts.all}
      middle={middle}
      actions={[{ id: "new", label: "New project", icon: "plus", text: true, primary: items === null || items.length > 0, keys: "C", onSelect: () => setMaking(true) }]}
      more={more}
    >
      <div className="kasten-hub" ref={root}>
        {all.length > 0 && (
          <HubBar
            ref={field}
            prefs={prefs}
            onPrefs={choose}
            onWay={setWay}
            counts={counts}
            focusCounts={looks}
            archived={archived}
            archivedCount={archivedCount}
            onArchived={setArchived}
            focus={focus}
            onFocus={setFocus}
            text={text}
            onText={setText}
            onDown={() => root.current && field.current && crossTo(root.current, field.current, 1)}
            onThrough={active.length > 0 ? () => setThrough(true) : null}
          />
        )}
        {making && (
          <Suspense fallback={null}>
            <NewProject onClose={() => setMaking(false)} />
          </Suspense>
        )}
        {items !== null && error !== null && <SectionError words={`The projects could not be brought up to date: ${error}`} onRetry={reload} />}
        {items !== null && noSteps && <SectionError words="The to-dos are not read yet, so the next steps are missing." onRetry={reload} />}
        {items === null && error === null && (
          <Loading when label="Loading the projects" shape="list">
            {null}
          </Loading>
        )}
        {kind && <HubEmpty kind={kind} error={error} filters={[archived, focus !== null, !archived && focus === null && prefs.status !== "all"].filter(Boolean).length} searched={text.trim()} onNew={() => setMaking(true)} onClear={clear} onRetry={reload} />}
        {kind === null && items !== null && (
          <>
            {whole && (
              <SectionBoundary name="“Needs a look”">
                <NeedsLook
                  items={all}
                  today={today}
                  keys={keys}
                  folded={prefs.calm}
                  onFold={(calm) => choose({ calm })}
                  onAll={() => setFocus("need")}
                  typing={typing?.in === "needs" ? typing.folder : null}
                  onType={typeNeeds}
                  actions={actions}
                />
              </SectionBoundary>
            )}
            {whole && (
              <SectionBoundary name="“Go on”">
                <GoOnRows />
              </SectionBoundary>
            )}
            <section
              className="kasten-hub-section"
              aria-label="All projects"
              data-section="projects"
              {...held.box}
              onKeyDown={(event) => {
                // The list looks to its own ends; cards leave the key that finds none further.
                const card = (event.target as HTMLElement).closest<HTMLElement>("[data-card]");
                if (way === "list" || event.defaultPrevented || !card) return;
                if (event.altKey && way === "cards" && /^Arrow/.test(event.key)) {
                  event.preventDefault();
                  moved();
                  shift(card.dataset.card!, event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1);
                  requestAnimationFrame(() => card.focus());
                  return;
                }
                if (event.key !== "ArrowUp" || event.altKey) return;
                if (root.current && crossTo(root.current, event.currentTarget, -1)) event.preventDefault();
              }}
            >
              <SectionBoundary name={way === "list" ? "The list" : way === "cards" ? "The cards" : way === "board" ? "The board" : "The timeline"}>
                {way === "list" ? (
                  <HubList
                    {...wayProps}
                    vault={vault}
                    folded={prefs.folded}
                    onFolded={(folded) => choose({ folded })}
                    order={reorderable ? folders : null}
                    pinned={pinned}
                    columns={prefs.columns}
                    sort={sort}
                    onSort={(by) => setWay({ sort: by })}
                    since={since}
                    onSince={onSince}
                    onLatest={onLatest}
                    typing={typing?.in === "projects" ? typing.folder : null}
                    onType={typeList}
                    still={text !== ""}
                  />
                ) : (
                  <Suspense fallback={<div className="kasten-hub-room" />}>{way === "cards" ? <CardsWay {...wayProps} /> : way === "board" ? <BoardWay {...wayProps} /> : <TimelineWay {...wayProps} />}</Suspense>
                )}
              </SectionBoundary>
            </section>
          </>
        )}
        {!whole && kind === null && items !== null && (
          <p className="kasten-hub-foot-note">
            {inOrder.length} of {archived ? archivedCount : counts.all}
            <button type="button" className="kasten-hub-link" onClick={clear}>
              Clear filters
            </button>
          </p>
        )}
      </div>

      {besideItem && (
        <Suspense fallback={null}>
          <ProjectPeek item={besideItem} onClose={() => setBeside(null)} />
        </Suspense>
      )}
      {through && (
        <Suspense fallback={null}>
          <GoThrough items={active} onClose={() => setThrough(false)} />
        </Suspense>
      )}
      <PauseAsk />
      {pinning && <NextActionDialog project={pinning} onClose={() => setPinning(null)} />}
      {asked && <HubMenus asked={asked} onAsk={setAsked} onClose={() => setAsked(null)} />}
      {typed && typing.in instanceof HTMLElement && <StepPopover folder={typed.folder} title={typed.title} from={typing.in} onClose={() => setTyping(null)} />}
      {menu && menuItem && (
        <PointMenu
          x={menu.x}
          y={menu.y}
          label={menu.what === "project" ? `${menuItem.title} options` : menu.what === "latest" ? `Worked on last in ${menuItem.title}` : `New in ${menuItem.title}`}
          anchor={anchor}
          onClose={() => setMenu(null)}
          items={menu.what === "latest" ? latestItems(menuItem, now) : menu.what === "since" ? sinceItems(since.get(menu.folder)) : cardMenu({
            s: menuItem.s,
            select: menu.select,
            next: menuItem.next,
            keys,
            pinned: pinned.has(menu.folder),
            earlier: besides(menu.folder, -1) !== null,
            later: besides(menu.folder, 1) !== null,
            list: way === "list",
            onShift: (step) => shift(menu.folder, step),
            onNextAction: (s) => setPinning(refOfSummary(s)),
            actions,
            onLatest: () => onLatest(menu.folder),
          })}
        />
      )}
    </ViewFrame>
  );
}
