// The bar for picked pages itself (PagesBar.tsx loads it): the everyday things
// as buttons with their keys, everything under "All", and the panel of what
// was asked for over the button it belongs to.

import { useEffect, useRef, type RefObject } from "react";

import { inFocusedPane, modalOpen, typingIn } from "../../../lib/keys";
import type { NoteMeta, PropDef } from "../../../lib/vault/types";
import { PickAction, PickBar, PickDivider } from "../../../ui/PickBar";
import { lineIcon } from "../../../ui/glyph";
import type { IconName } from "../../../ui/icons";
import { commandOf } from "../../../ui/list-core";
import { asksBeforeTrash } from "../../library/bulk";
import { settable } from "../../tags/views/table/SetProperty";
import { titleOf } from "../../workspace/names";
import { usePrefs } from "../../workspace/prefs";
import { useWorkspace } from "../../workspace/store";
import { noteAt } from "../../workspace/tree";
import { openManyInTabs } from "../open-tabs";
import type { PagesBarProps } from "../PagesBar";
import { dateDef, statusDef } from "../page-props";
import { PutInView } from "../put-in-view";
import { usePageActions, type PageActions, type PickMenu } from "../use-page-actions";
import { actsOn } from "./acts";
import { Panel, type Everything } from "./Panels";
import { TrashQuestion } from "./TrashQuestion";
import { useBulk } from "./use-bulk";

/** Room for each notice under the bar, so that neither hides the other. */
const TOAST_ROOM = 44;
const NONE: readonly PropDef[] = [];

/** For a view whose list has no keys of its own yet: the bar's letters act on what is picked, and Escape lets go of it. An open panel or dialog takes them first. */
function useOwnKeys(on: boolean, bar: RefObject<HTMLElement | null>, actions: PageActions["actions"], paths: string[], clear: () => void): void {
  const latest = useRef({ actions, paths, clear });
  latest.current = { actions, paths, clear };
  useEffect(() => {
    if (!on) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !modalOpen()) latest.current.clear();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.isComposing || typingIn(event.target) || modalOpen() || !inFocusedPane(bar.current)) return;
      const command = commandOf(event, usePrefs.getState().singleKeys);
      const run = command?.type === "act" ? latest.current.actions[command.action] : undefined;
      if (!run) return;
      event.preventDefault();
      run(latest.current.paths);
    };
    window.addEventListener("keydown", onEscape);
    // On the document, so before the window's own shortcuts: Ctrl+K is the bar's while something is picked.
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onEscape);
      document.removeEventListener("keydown", onKey);
    };
  }, [on, bar]);
}

export function Bar({ keys, rows, total, onPickAll, onClear, properties = NONE, noun = "page", place = "foot", asked, takeOut, more, putInView, tagColors, onDone }: PagesBarProps) {
  const own = usePageActions({ properties });
  const { ask, asking } = asked ?? own;
  const toasts = useWorkspace((s) => s.toasts.length);
  const bulk = useBulk(noun);
  const { busy } = bulk;
  const bar = useRef<HTMLDivElement>(null);

  // The picked ones, or the row a key was pressed on; while something runs, those it runs on, wherever they go meanwhile.
  const { notes } = useWorkspace.getState();
  const live: readonly NoteMeta[] = rows.length > 0 ? rows : (asking?.paths ?? []).flatMap((path) => noteAt(notes, path) ?? []);
  const kept = useRef(live);
  if (!busy) kept.current = live;
  const these = busy ? kept.current : live;
  const paths = these.map((r) => r.path);
  const acts = actsOn(these, noun, bulk);

  const clear = () => {
    if (onClear) onClear();
    else keys?.clear();
  };
  const close = () => ask(null);
  const to = (menu: PickMenu) => ask(menu, asking?.paths ?? null);
  const toggle = (menu: PickMenu) => (asking?.menu === menu ? close() : to(menu));
  const act = (work: () => Promise<boolean>, leaves = false) => {
    close();
    void work().then((worked) => {
      if (!worked) return;
      if (leaves) clear();
      onDone?.();
    });
  };
  /** For what does not change the pages: at once, and they stay picked. */
  const now = (run: () => void) => () => {
    close();
    run();
  };

  const asksTrash = asking?.menu === "trash";
  const trash = () => act(acts.trash, true);
  const latest = useRef({ trash, paths });
  latest.current = { trash, paths };
  useEffect(() => {
    // A few go at once, with Undo; many, and a project, are asked about below.
    if (asksTrash && !asksBeforeTrash(latest.current.paths)) latest.current.trash();
  }, [asksTrash]);

  useOwnKeys(!keys && !asked && rows.length > 0 && !asking && !busy, bar, own.actions, paths, clear);

  const status = statusDef(properties);
  const date = dateDef(properties);
  const canSet = settable(properties).length > 0;
  const tagged = these.some((r) => r.tags.length > 0);
  const view = putInView ? now(() => putInView([...these])) : PutInView ? () => toggle("view") : null;
  const out = takeOut && now(() => {
    takeOut(paths);
    clear();
  });

  const line = (key: string, label: string, icon: IconName, run: () => void, detail?: string): Everything => ({ key, label, icon: lineIcon(icon), detail, run });
  const everything: Everything[] = [
    ...(view ? [line("view", "Put in a view", "list-plus", putInView ? view : () => to("view"))] : []),
    ...(status ? [line("status", `Set ${status.key}`, "circle-dot", () => to("status"), "S")] : []),
    ...(date ? [line("date", `Set ${date.key}`, "calendar", () => to("date"), "D")] : []),
    line("tag", "Add a tag", "tag", () => to("tag"), "T"),
    ...(tagged ? [line("untag", "Remove a tag", "remove", () => to("untag"))] : []),
    line("move", "Move to a project", "move-to", () => to("move"), "M"),
    ...(canSet ? [line("set", "Set a property", "edit", () => to("set"))] : []),
    line("page", "Put inside a page", "page-plus", () => to("page")),
    line("board", "Add to a whiteboard", "board", () => to("board")),
    line("duplicate", "Duplicate", "copy", () => act(acts.duplicate, true)),
    line("stack", "Open side by side", "stack", now(acts.stack)),
    line("tabs", "Open in tabs", "layers", now(() => openManyInTabs(paths))),
    ...(more ?? []).map((one) => line(`more ${one.label}`, one.label, one.icon, now(() => one.run([...these])))),
    ...(out ? [line("out", "Take out of this view", "minus", out)] : []),
    line("trash", "Move to trash", "trash", () => to("trash"), "Del"),
  ];

  /** The panels that have a button of their own; the others open over "All". */
  const buttons = new Set<PickMenu>(["view", "status", "date", "tag", "move", "set", "trash"]);
  const at = asking && !busy && these.length > 0 ? asking.menu : null;
  const panel = (menu: PickMenu) =>
    at !== null && (at === menu || (menu === "all" && !buttons.has(at))) && (
      <Panel key={at} menu={at} rows={these} properties={properties} acts={acts} within={bar} tagColors={tagColors} everything={everything} onClose={close} act={act} onDone={() => (close(), clear(), onDone?.())} />
    );
  const button = { disabled: busy !== null };
  return (
    <>
      <PickBar
        label={`Picked ${noun}s`}
        bar={bar}
        place={place}
        count={these.length}
        says={busy ?? (rows.length === 0 && these.length === 1 ? `“${titleOf(these[0]!)}”` : undefined)}
        total={rows.length > 0 ? total : undefined}
        onPickAll={onPickAll}
        busy={busy !== null}
        lift={toasts * TOAST_ROOM}
        onClear={rows.length > 0 ? clear : close}
        clearLabel={rows.length > 0 ? "Let go" : "Close"}
      >
        {view && (
          <PickAction icon="list-plus" label="Put in a view" open={putInView ? undefined : at === "view"} {...button} onPress={view}>
            {panel("view")}
          </PickAction>
        )}
        {status && (
          <PickAction icon="circle-dot" label="Status" keys="S" open={at === "status"} {...button} onPress={() => toggle("status")}>
            {panel("status")}
          </PickAction>
        )}
        {date && (
          <PickAction icon="calendar" label="Date" keys="D" open={at === "date"} {...button} onPress={() => toggle("date")}>
            {panel("date")}
          </PickAction>
        )}
        <PickAction icon="tag" label="Tag" keys="T" open={at === "tag"} {...button} onPress={() => toggle("tag")}>
          {panel("tag")}
        </PickAction>
        <PickAction icon="move-to" label="Move" keys="M" open={at === "move"} {...button} onPress={() => toggle("move")}>
          {panel("move")}
        </PickAction>
        {canSet && (
          <PickAction icon="edit" label="Set property" open={at === "set"} {...button} onPress={() => toggle("set")}>
            {panel("set")}
          </PickAction>
        )}
        {out && <PickAction icon="minus" label="Take out of this view" {...button} onPress={out} />}
        <PickDivider />
        <PickAction icon="trash" iconOnly danger label="Move to trash (Del)" {...button} onPress={() => to("trash")} />
        <PickAction label="All" quiet keys="Mod+K" open={at === "all" || (at !== null && !buttons.has(at))} {...button} onPress={() => (at === "all" || (at !== null && !buttons.has(at)) ? close() : to("all"))}>
          {panel("all")}
        </PickAction>
      </PickBar>
      {at === "trash" && asksBeforeTrash(paths) && <TrashQuestion paths={paths} noun={noun} onConfirm={trash} onClose={close} />}
    </>
  );
}
