// The Inbox: what was caught and has no place yet. The list at the left, the
// item it stands on at the right, and a key for each thing that can become of
// it, so that a batch is sorted from the keyboard alone. What a key does shows
// at once and is saved after (going.ts); every one can be undone.
//
// Under 700 px there is room for one of the two: the list, and Enter shows the
// item in its place until Esc.

import "./inbox.css";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { dayFrom } from "../../lib/dates";
import { modalOpen, modKey, typingIn } from "../../lib/keys";
import { useShell } from "../../lib/store";
import type { NoteMeta } from "../../lib/vault/types";
import type { MenuEntry } from "../../shell/Menu";
import { showOpenMenu } from "../../shell/open-menu";
import { loadMovePicker } from "../../shell/move-picker";
import { PointMenu } from "../../shell/PointMenu";
import { selectEntry } from "../../shell/select-entry";
import { Button } from "../../ui/Button";
import { ConfirmDialog } from "../../ui/ConfirmDialog";
import { useListKeys, useListState, type OpenEvent } from "../../ui/useListKeys";
import { ViewFrame } from "../../ui/ViewFrame";
import { useBoards } from "../boards/store";
import { titleOf } from "../workspace/names";
import { usePlaceState } from "../workspace/place-state";
import { howFrom, useWorkspace } from "../workspace/store";
import { inboxCards } from "../workspace/tree";
import { asksBeforeTrash, bringBack, goThere, intoJournal, keepCard, makePage, makeTask, throwAway } from "./finishing";
import { useNewFromPhone } from "./from-phone";
import { isGoing, isSaving, undoAfter, undoNewestAfter, useGoing } from "./going";
import { setReading, tagCard } from "./item-actions";
import { ItemList } from "./ItemList";
import { ItemPane, type Act } from "./ItemPane";
import type { Asked } from "./ItemPicker";
import { PickedItems } from "./PickedItems";
import { caughtThisWeek, deferredFrom, isDeferred, queueOf, READING_STATES, readingOf } from "./queue";
import { useHome, useRead } from "./read-ahead";
import { stillThere, type Suggested } from "./suggest";
import { useNarrow } from "./use-narrow";

const NARROW = 700;
/** Space goes on by most of a screen, so that a line or two stays in sight. */
const SCREENFUL = 0.85;

/** `triage` comes from the palette and Home: the first item is chosen and the keys are ready. */
export function Inbox({ triage = false }: { triage?: boolean }) {
  const notes = useWorkspace((s) => s.notes);
  const going = useGoing((s) => s.keys);
  const back = useGoing((s) => s.back);
  const today = dayFrom(0);
  const [weekOnly, setWeekOnly] = usePlaceState("inbox this week", false);
  const [laterOpen, setLaterOpen] = usePlaceState("inbox put off", false);
  const [at, setAt] = usePlaceState<string | null>("inbox at", null);
  const [picked, setPicked] = usePlaceState<readonly string[]>("inbox picked", []);
  const [asked, setAsked] = useState<{ what: Asked; paths: readonly string[]; many: boolean } | null>(null);
  const [confirm, setConfirm] = useState<readonly string[] | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; paths: readonly string[] } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const narrow = useNarrow(root, NARROW);
  const [open, setOpen] = useState(false);
  const alone = narrow && open;

  const queue = useMemo(() => {
    const all = queueOf(notes, today).filter((n) => !isGoing(going, n));
    return weekOnly ? caughtThisWeek(all, today) : all;
  }, [notes, today, going, weekOnly]);
  const later = useMemo(() => deferredFrom(notes, today).filter((n) => !isGoing(going, n)), [notes, today, going]);
  const fromPhone = useNewFromPhone(useMemo(() => inboxCards(notes), [notes]));
  const shown = useMemo(() => (laterOpen ? [...queue, ...later] : queue), [queue, later, laterOpen]);
  const rows = useMemo(() => shown.map((n) => n.path), [shown]);
  const byPath = useMemo(() => new Map(shown.map((n) => [n.path, n])), [shown]);

  const ask = (what: Asked, paths: readonly string[]) => {
    const many = keys.state.picked.size > 0;
    // In a narrow pane the item's own line is where its lists open.
    if (!many) setOpen(true);
    setAsked({ what, paths, many });
  };
  /** Does it to the items at `paths`: what is picked, or the one on show. */
  const act = (what: Act, paths: readonly string[]) => {
    if (paths.length === 0) return;
    if (what === "move") {
      if (keys.state.picked.size > 0) return ask("project", paths);
      return useShell.getState().setMoving(paths[0]!, (go) => void goThere(paths, go));
    }
    if (what === "tag" || what === "board" || what === "later") return ask(what, paths);
    if (what === "trash" && asksBeforeTrash(paths)) return setConfirm(paths);
    const run = { task: makeTask, page: makePage, journal: intoJournal, trash: throwAway }[what];
    void run(paths);
  };
  const actOn = (what: Act) => (paths: string[]) => act(what, paths);
  const place = (n: number) => (paths: string[]) => {
    const to = home?.places[n];
    // The places are those of the item on show, and it may not be drawn yet.
    if (to && paths.length > 0 && item?.path === keys.state.current) goTo(to, paths);
  };
  const goTo = (to: Suggested, paths: readonly string[]) => {
    if (!stillThere(to, useWorkspace.getState().notes, useBoards.getState().list)) return useWorkspace.getState().toast(`“${to.title}” is no longer there`, "failed");
    void goThere(paths, to.go);
  };
  const openItem = (path: string, event: OpenEvent) => {
    const plain = !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && event.button !== 1;
    // A click chooses; Enter opens the page, in a narrow pane after it has shown the item.
    if (plain && (event.button !== undefined || (narrow && !open))) return setOpen(true);
    useWorkspace.getState().openPath(path, plain ? "here" : howFrom(event));
  };

  const keys = useListKeys({
    rows,
    main: true,
    pickable: true,
    picked,
    onPicked: setPicked,
    onOpen: openItem,
    onNew: () => root.current?.querySelector<HTMLElement>("[data-capture-box]")?.focus(),
    onMenu: (path, { x, y }) => showOpenMenu({ clientX: x, clientY: y, preventDefault: () => {} }, path, [selectEntry(keys, path)]),
    textOf: (path) => (byPath.has(path) ? titleOf(byPath.get(path)!) : ""),
    actions: { move: actOn("move"), tag: actOn("tag"), date: actOn("later"), trash: actOn("trash"), all: (paths) => menuAtRow(paths) },
    keys: {
      "1": place(0),
      "2": place(1),
      "3": place(2),
      a: actOn("task"),
      b: actOn("board"),
      p: actOn("page"),
      y: actOn("journal"),
      u: () => void undoAfter(),
      " ": () => scroller.current?.scrollBy?.({ top: scroller.current.clientHeight * SCREENFUL }),
      ...(alone && { Escape: () => setOpen(false) }),
    },
  });
  const current = useListState(keys, (s) => s.current);

  // As a row leaves, the list goes on to the next one a moment after it is drawn: until then the last item stands.
  const held = useRef<NoteMeta | undefined>(undefined);
  const item = current === null ? undefined : (byPath.get(current) ?? (rows.length > 0 ? held.current : undefined));
  useLayoutEffect(() => {
    held.current = item;
  });
  const next = useMemo(() => shown.slice(item ? rows.indexOf(item.path) + 1 : 0).slice(0, 4), [shown, rows, item]);
  const read = useRead(item, next);
  const home = useHome(item, read);

  const menuAtRow = (paths: readonly string[]) => {
    const row = keys.state.current !== null ? document.getElementById(keys.domId(keys.state.current))?.getBoundingClientRect() : undefined;
    const pane = scroller.current?.getBoundingClientRect();
    const box = row?.width ? { x: row.left + 24, y: row.bottom } : { x: (pane?.left ?? 0) + 24, y: (pane?.top ?? 0) + 60 };
    setMenu({ ...box, paths });
  };

  /** What is seldom needed, for the items at `paths`. */
  const moreFor = (paths: readonly string[]): MenuEntry[] => {
    const one = paths.length === 1 ? byPath.get(paths[0]!) : undefined;
    const state = one && readingOf(one);
    return [
      ...(one ? [{ label: "Open the page", hint: "Enter", onSelect: () => useWorkspace.getState().openPath(one.path, "here") }] : []),
      ...(paths.some((path) => byPath.get(path) && isDeferred(byPath.get(path)!, today)) ? [{ label: "Bring it back now", onSelect: () => void bringBack(paths) }] : []),
      { label: "Keep as a note, in Pages", onSelect: () => void keepCard(paths) },
      ...(one
        ? [
            { label: "Add to a collection…", onSelect: () => (setOpen(true), setAsked({ what: "collection" as const, paths, many: false })) },
            "divider" as const,
            { heading: "Reading" },
            ...READING_STATES.map((name) => ({ label: name, checked: state === name, onSelect: () => void setReading(one, state === name ? null : name) })),
          ]
        : []),
    ];
  };
  const everything = (paths: readonly string[]): MenuEntry[] => [
    { label: "Somewhere else…", hint: "M", onSelect: () => act("move", paths) },
    { label: "Make a task", hint: "A", onSelect: () => act("task", paths) },
    { label: "Add a tag…", hint: "T", onSelect: () => act("tag", paths) },
    { label: "Put on a whiteboard…", hint: "B", onSelect: () => act("board", paths) },
    { label: "Keep as a page", hint: "P", onSelect: () => act("page", paths) },
    { label: "Write into today's journal", hint: "Y", onSelect: () => act("journal", paths) },
    { label: "Come back later…", hint: "D", onSelect: () => act("later", paths) },
    { label: "Move to the trash", hint: "Del", danger: true, onSelect: () => act("trash", paths) },
    "divider",
    ...moreFor(paths),
  ];

  // There is always a chosen item to begin with: the one from before, or the first.
  const latest = useRef({ rows, at });
  latest.current = { rows, at };
  const started = useRef(false);
  const were = useRef(0);
  useLayoutEffect(() => {
    if (rows.length > 0 && were.current === 0 && keys.state.current === null) {
      const { at } = latest.current;
      keys.goTo(at !== null && rows.includes(at) ? at : rows[0]!, false);
    }
    were.current = rows.length;
  }, [keys, rows]);
  useEffect(() => {
    setAt(current);
  }, [current, setAt]);

  // Asked for by the palette or Home: the keys are in the list, on the first item unless this is the way back to it.
  const asking = useRef(false);
  useEffect(() => {
    if (triage && !asking.current) {
      const { rows, at } = latest.current;
      const first = !started.current && at !== null && rows.includes(at) ? at : rows[0];
      if (first) keys.goTo(first, false);
      keys.focus();
    }
    asking.current = triage;
    started.current = true;
  }, [keys, triage]);

  // What an Undo brought back is shown.
  const seen = useRef(back);
  useEffect(() => {
    if (back === seen.current) return;
    seen.current = back;
    if (back && latest.current.rows.includes(back.path)) keys.goTo(back.path, false);
  }, [keys, back]);

  // Back from the item in a narrow pane: its row is in sight.
  useLayoutEffect(() => {
    if (narrow && !open) keys.reveal();
  }, [keys, narrow, open]);

  useEffect(() => {
    // Ready before M is pressed. If it cannot be loaded now, the key tries again.
    void loadMovePicker().catch(() => {});
    if (!useBoards.getState().loaded) void useBoards.getState().load();
    // Ctrl+Z right after a key means what that key did, and its change may still be running.
    const onKey = (event: KeyboardEvent) => {
      if (!modKey(event, "z") || event.defaultPrevented || !isSaving() || typingIn(event.target) || modalOpen()) return;
      event.preventDefault();
      void undoNewestAfter();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const only = item ? [item.path] : [];
  return (
    <ViewFrame
      title="Inbox"
      width="full"
      count={queue.length > 0 ? `${queue.length.toLocaleString()} to sort` : undefined}
      aside={
        weekOnly && (
          <Button size="sm" tone="quiet" title="Show everything again" onClick={() => setWeekOnly(false)}>
            Only this week
          </Button>
        )
      }
      more={[{ label: "Only this week", checked: weekOnly, onSelect: () => setWeekOnly((on) => !on) }]}
    >
      <div ref={root} className="inbox" data-narrow={narrow || undefined} data-open={(alone && item !== undefined) || undefined} data-empty={shown.length === 0 || undefined}>
        <ItemList keys={keys} byPath={byPath} queue={queue} later={later} laterOpen={laterOpen} onLater={() => setLaterOpen((on) => !on)} weekOnly={weekOnly} fromPhone={fromPhone}>
          <PickedItems keys={keys} total={rows.length} asked={asked?.many ? asked : null} onAsked={() => setAsked(null)} onAct={(what) => act(what, keys.subjects())} onAll={() => menuAtRow(keys.subjects())} />
        </ItemList>
        {item ? (
          <ItemPane
            item={item}
            read={read}
            home={home}
            scroller={scroller}
            onBack={narrow ? () => setOpen(false) : null}
            onPlace={(to) => goTo(to, only)}
            onTag={(tag) => void tagCard(item.path, tag)}
            onAct={(what) => act(what, only)}
            more={moreFor(only)}
            asked={asked && !asked.many ? asked : null}
            onAsked={() => setAsked(null)}
          />
        ) : (
          <div className="inbox-right" />
        )}
      </div>
      {menu && <PointMenu x={menu.x} y={menu.y} label="What to do" items={everything(menu.paths)} onClose={() => setMenu(null)} />}
      {confirm && (
        <ConfirmDialog
          title={`Move ${confirm.length.toLocaleString()} items to the trash?`}
          confirm="Move to trash"
          danger
          alert
          onConfirm={() => {
            setConfirm(null);
            void throwAway(confirm);
          }}
          onClose={() => setConfirm(null)}
        >
          They go to the vault's .trash folder, and each one can come back from Trash.
        </ConfirmDialog>
      )}
    </ViewFrame>
  );
}
