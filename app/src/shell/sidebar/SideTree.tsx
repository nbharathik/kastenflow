// The sidebar's tree: one list of all its sections for the pointer, the keys
// and screen readers, drawing only the rows in view. The rows are plain
// (SideRow.tsx); what a click, a key, a drag or a menu does is here, once.

import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type RefObject } from "react";

import { lazyNow } from "../../lib/lazy-now";
import { movePageToTrash } from "../../features/projects/trash/request";
import { usePrefs } from "../../features/workspace/prefs";
import { useWorkspace } from "../../features/workspace/store";
import { goesInside } from "../../features/workspace/tree";
import { laterPart } from "../../lib/later";
import { useShell } from "../../lib/store";
import { IconButton } from "../../ui/Button";
import { RowList } from "../../ui/RowList";
import { RowWindow } from "../../ui/RowWindow";
import { useListField, useListState, type ListKeys } from "../../ui/useListKeys";
import { SearchField } from "../../ui/SearchField";
import { PointMenu } from "../PointMenu";
import { TreeDrag } from "./drag";
import { headMenu } from "./head-menu";
import { keysAtTop } from "./landing";
import { addTo, foldRow, foldSection, startRename } from "./open-row";
import type { PickedMenu } from "./PickedBar";
import { hasMenu, rowMenu } from "./row-menu";
import type { SideRow as Row, SideSection } from "./rows";
import { SectionHead } from "./SectionHead";
import { SideRow } from "./SideRow";
import { setFilter, showRow, useTreeState } from "./tree-state";
import { askNewStudio, useNewStudio } from "../../features/studio/requests";
import { useSideRows } from "./useSideRows";
import { useTree, useTreeKeys } from "./use-tree-keys";

const PickedBar = laterPart(() => import("./PickedBar").then((m) => m.PickedBar));
/** The new-Studio dialog loads when it is first opened. */
const NewStudioDialog = lazyNow(() => import("../../features/studio/NewStudioDialog").then((m) => m.NewStudioDialog));

/** The rows' height, as `--row-nav` has it (styles.css). */
const ROW = { comfortable: 28, compact: 24 } as const;

/** The field that narrows the tree to the titles that have what is typed. Escape clears it, and then closes it. */
function TreeFilter({ keys, value, none }: { keys: ListKeys; value: string; none: boolean }) {
  const field = useListField(keys, "tree");
  const box = useRef<HTMLDivElement>(null);
  const close = () => {
    setFilter(null);
    keys.focus();
  };
  useEffect(() => void box.current?.querySelector("input")?.focus(), []);
  return (
    <div ref={box} className="side-filter">
      <div className="flex items-center gap-1">
        <SearchField
          value={value}
          onChange={setFilter}
          placeholder="Filter pages"
          className="min-w-0 flex-1"
          input={{
            ...field,
            spellCheck: false,
            autoComplete: "off",
            onKeyDown: (event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                close();
              } else field.onKeyDown(event);
            },
          }}
        />
        <IconButton icon="close" size="sm" label="Close the filter" onClick={close} />
      </div>
      {none && <p className="side-nothing">No page is called “{value.trim()}”.</p>}
    </div>
  );
}

/** Where a row's menu is open: at the pointer, or under its "•••". */
interface MenuAt {
  id: string;
  x: number;
  y: number;
}

interface Props {
  /** ↑ from the first row. */
  onAbove(): void;
  /** Takes the keys to the first row, from what stands above the tree. */
  enter: RefObject<(() => void) | null>;
}

export function SideTree({ onAbove, enter }: Props) {
  const sections = useSideRows();
  const tree = useTree(sections);
  const filter = useTreeState((s) => s.filter);
  const typed = filter?.trim().toLowerCase() ?? "";
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const [asking, setAsking] = useState<PickedMenu | null>(null);
  const makingStudio = useNewStudio((s) => s.asked);
  const box = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);

  const newStudio = useCallback(() => askNewStudio(true), []);
  const { keys, onKeyDown } = useTreeKeys(tree, {
    makes: (section) => addTo(section.id, newStudio),
    menu: (id, at) => {
      const row = tree.row(id);
      if (!row || hasMenu(row)) setMenu({ id, ...at });
    },
    // One page goes the way its own menu sends it; several, by the bar.
    move: (ids) => {
      const row = tree.row(ids[0]!);
      if (keys.state.picked.size > 0) setAsking("move");
      else if (row?.note && row.kind === "note") {
        if (goesInside(row.note)) useShell.getState().setMoving(row.path);
        else useWorkspace.getState().toast(`“${row.title}” stays where it is`);
      }
    },
    tag: (ids) => {
      if (keys.state.picked.size === 0) keys.pick(ids[0]!);
      if (keys.state.picked.size > 0) setAsking("tag");
    },
    trash: (ids) => {
      const row = tree.row(ids[0]!);
      if (keys.state.picked.size > 0) setAsking("trash");
      else if (row?.kind === "note" && row.note) movePageToTrash(row.note);
      else if (row?.kind === "file") void useWorkspace.getState().trash(row.path!);
    },
    filter: () => setFilter(""),
    above: onAbove,
  });

  useImperativeHandle(enter, () => () => void (keys.press({ type: "go", to: "first" }), keys.focus()), [keys]);

  // What is typed goes to the first page it finds, so that Enter opens that.
  useLayoutEffect(() => {
    if (!typed) return;
    const found = sections.flatMap((s) => (s.folded ? [] : s.rows)).find((r) => r.path !== null && r.title.toLowerCase().includes(typed));
    if (found) keys.adopt({ current: found.id, place: keys.shape.at.get(found.id) ?? 0, run: null });
  }, [keys, sections, typed]);

  const arriving = useTreeState((s) => s.arriving);
  useLayoutEffect(() => {
    if (arriving === null) return;
    if (performance.now() > arriving.until) return showRow(null);
    const row = sections.flatMap((s) => (s.folded ? [] : s.rows)).find((r) => r.path === arriving.path);
    if (!row) return;
    keys.goTo(row.id, false);
    showRow(null);
  }, [keys, sections, arriving]);

  const latest = useRef(tree);
  useLayoutEffect(() => {
    latest.current = tree;
  });
  const drag = useMemo(
    () =>
      new TreeDrag({
        sections: () => latest.current.sections,
        picked: () => {
          const { picked } = keys.state;
          return [...new Set(latest.current.sections.flatMap((s) => s.rows.filter((r) => picked.has(r.id)).map((r) => r.path!)))];
        },
        unfold: (section) => foldSection(section.id, false),
      }),
    [keys],
  );
  useEffect(() => {
    drag.on(box.current, line.current);
    return () => {
      drag.end();
      drag.on(null, null);
    };
  }, [drag]);

  /** The small buttons of a row or a header, by their `data-do`. */
  const onClick = (event: MouseEvent<HTMLElement>) => {
    const el = event.target as HTMLElement;
    const what = el.closest<HTMLElement>("[data-do]")?.dataset.do;
    const id = el.closest<HTMLElement>("[data-row]")?.dataset.row;
    if (id === undefined) return;
    const row = tree.row(id);
    const section = tree.section(id);
    if (!what) {
      // A header opens its section's page, or folds where there is none; its arrow only folds.
      if (!row && section) {
        keys.stand(id);
        keys.open(id, event);
      }
      return;
    }
    keys.stand(id);
    if (what === "fold" && row) foldRow(row);
    else if (what === "fold" && section) foldSection(section.id, !section.folded);
    else if (what === "menu") {
      const at = el.closest("[data-do]")!.getBoundingClientRect();
      setMenu((open) => (open?.id === id ? null : { id, x: at.left, y: at.bottom + 4 }));
    } else if (what === "new" && section) addTo(section.id, newStudio);
  };

  const picking = useListState(keys, (s) => s.picked.size > 0);
  const row = menu && tree.row(menu.id);
  const head = menu && !row ? sections.find((s) => s.head === menu.id) : undefined;
  const around = (of: Row) => ({
    picked: keys.state.picked.has(of.id),
    picking,
    top: keysAtTop(tree.section(of.id)!),
    pick: () => {
      keys.pick(of.id);
      keys.focus();
    },
    rename: () => void startRename(of),
  });

  return (
    <>
      {filter !== null && <TreeFilter keys={keys} value={filter} none={typed !== "" && sections.length === 0} />}
      <div className="side-scroll" data-tree="">
        <div ref={box} className="side-tree-box" onDragStart={drag.start} onDragOver={drag.over} onDrop={drag.drop} onDragLeave={drag.leave} onDragEnd={drag.end}>
          <RowList
            label="Pages and projects"
            keys={keys}
            as="tree"
            size="nav"
            still={typed !== ""}
            className="side-tree"
            onKeyDown={onKeyDown}
            onClick={onClick}
            onDoubleClick={(event) => {
              const at = (event.target as HTMLElement).closest(".side-title")?.closest<HTMLElement>("[data-row]")?.dataset.row;
              const of = at === undefined ? undefined : tree.row(at);
              if (of && keys.state.picked.size === 0) startRename(of);
            }}
          >
            {sections.map((section) => (
              <SectionRows key={section.id} section={section} menu={menu?.id ?? null} />
            ))}
          </RowList>
          <div ref={line} className="side-line" aria-hidden="true" hidden />
        </div>
      </div>
      {picking && (
        <PickedBar keys={keys} asking={asking} ask={setAsking} />
      )}
      {menu && row && <PointMenu x={menu.x} y={menu.y} label={`More for ${row.title}`} items={rowMenu(row, around(row))} onClose={() => setMenu(null)} />}
      {menu && head && (
        <PointMenu
          x={menu.x}
          y={menu.y}
          label={`More for ${head.id}`}
          items={headMenu(head.id, { drawn: sections.map((s) => s.id), makes: () => addTo(head.id, newStudio), filter: () => setFilter("") })}
          onClose={() => setMenu(null)}
        />
      )}
      {makingStudio && (
        <NewStudioDialog onClose={() => askNewStudio(false)} />
      )}
    </>
  );
}

/** A section: its header, and those of its rows that are in view. */
function SectionRows({ section, menu }: { section: SideSection; menu: string | null }) {
  const height = usePrefs((p) => ROW[p.sidebarDensity]);
  const byId = useMemo(() => new Map(section.rows.map((r) => [r.id, r])), [section.rows]);
  const ids = useMemo(() => (section.folded ? [] : section.rows.map((r) => r.id)), [section]);
  return (
    <div role="group" aria-label={section.id} data-section={section.id} className="side-section">
      <SectionHead id={section.id} head={section.head} folded={section.folded} menuOpen={menu === section.head} />
      <RowWindow ids={ids} height={height}>
        {(id) => <SideRow row={byId.get(id)!} menuOpen={menu === id} />}
      </RowWindow>
    </div>
  );
}
