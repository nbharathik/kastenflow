// The panels the bar for picked pages opens over itself, one for each thing it
// asks for. The sidebar's bar opens the same ones.

import { Suspense, useEffect, useState, type RefObject } from "react";

import { readableDate } from "../../../lib/dates";
import type { BoardInfo, NoteMeta, PropDef } from "../../../lib/vault/types";
import { lineIcon } from "../../../ui/glyph";
import { cleanTag } from "../../library/bulk";
import { Picker, type PickerOption } from "../../library/Picker";
import { optionSwatch } from "../../panel/properties/schemas";
import { propOf } from "../../panel/properties/values";
import { SetProperty, settable } from "../../tags/views/table/SetProperty";
import { titleOf } from "../../workspace/names";
import { useWorkspace } from "../../workspace/store";
import { noteAt } from "../../workspace/tree";
import { dateDef, statusDef } from "../page-props";
import { PutInView } from "../put-in-view";
import type { PickMenu } from "../use-page-actions";
import type { Acts } from "./acts";
import { DatePanel } from "./DatePanel";
import { OFF, pageOptions, placeOptions, tagOptions, untagOptions } from "./options";

/** One line under "All": what it is called, its key, and what it does. */
export interface Everything extends PickerOption {
  run(): void;
}

interface Props {
  menu: PickMenu;
  rows: readonly NoteMeta[];
  properties?: readonly PropDef[];
  acts: Acts;
  within: RefObject<HTMLElement | null>;
  tagColors?: Readonly<Record<string, string>>;
  /** What "All" lists. */
  everything?: readonly Everything[];
  onClose(): void;
  /** Runs what was chosen; with `leaves`, the pick is let go of once it worked. */
  act(work: () => Promise<boolean>, leaves?: boolean): void;
  /** The pages went somewhere: the pick is let go of. */
  onDone(): void;
}

const NO_PROPERTIES: readonly PropDef[] = [];
const CLEAR = "\u0000clear";

export function Panel(props: Props) {
  const { menu, rows, properties = NO_PROPERTIES, acts, within, everything, onClose, act, onDone } = props;
  const same = { within, onClose };
  switch (menu) {
    case "view":
      return PutInView && <Suspense fallback={null}><PutInView rows={rows} {...same} onDone={onDone} /></Suspense>;
    case "status": {
      const def = statusDef(properties);
      return def && <StatusPanel {...props} def={def} />;
    }
    case "date": {
      const def = dateDef(properties);
      return def && <DatePanel def={def} rows={rows} {...same} onSet={(day) => act(() => acts.set(def, day, readableDate(day)))} />;
    }
    case "tag":
    case "untag":
      return <TagPanel {...props} />;
    case "move":
      return <MovePanel {...props} />;
    case "set":
      return <SetProperty properties={settable(properties)} {...same} onSet={(def, value, said) => act(() => acts.set(def, value, said))} />;
    case "page":
      return <InsidePanel {...props} />;
    case "board":
      return <BoardPanel {...props} />;
    case "all":
      return <Picker label="Everything for these" placeholder="Find an action…" options={everything ?? []} onPick={(key) => everything?.find((one) => one.key === key)?.run()} empty="No action matches" {...same} />;
    default:
      return null;
  }
}

function StatusPanel({ rows, def, acts, act, within, onClose }: Props & { def: PropDef }) {
  const now = new Set(rows.map((row) => propOf(row.props, def.key) ?? null));
  const options: PickerOption[] = [
    ...def.options.map((option) => ({ key: option, label: option, detail: now.size === 1 && now.has(option) ? "now" : undefined, icon: <span className="block size-2 rounded-full" style={{ background: optionSwatch(option, def.options).fg }} /> })),
    { key: CLEAR, label: `Clear ${def.key}`, detail: "empty" },
  ];
  return <Picker label={`Set ${def.key}`} placeholder="Find a status…" options={options} onPick={(key) => act(() => (key === CLEAR ? acts.set(def, null, "") : acts.set(def, key, key)))} within={within} onClose={onClose} />;
}

function TagPanel({ menu, rows, acts, act, tagColors, within, onClose }: Props) {
  const notes = useWorkspace((s) => s.notes);
  const only = menu === "untag";
  const options = only ? untagOptions(rows) : tagOptions(notes, rows, tagColors);
  const fresh = (text: string) => {
    const tag = cleanTag(text);
    return tag && !options.some((o) => o.key.slice(1).toLowerCase() === tag.toLowerCase()) ? tag : null;
  };
  const pick = (key: string) => act(() => (key.startsWith(OFF) ? acts.untag(key.slice(1)) : acts.tag(key.slice(1))));
  return (
    <Picker
      label={only ? "Remove tag" : "Tag"}
      placeholder={only ? "Find a tag…" : "Find or type a tag…"}
      options={options}
      onPick={pick}
      create={
        only
          ? undefined
          : {
              label: (text) => (fresh(text) ? `Add #${fresh(text)}` : null),
              run: (text) => {
                const tag = fresh(text);
                if (tag) act(() => acts.tag(tag));
              },
            }
      }
      empty={only ? "No tag matches" : "A tag has letters, digits, - _ or /"}
      within={within}
      onClose={onClose}
    />
  );
}

function MovePanel({ acts, act, within, onClose }: Props) {
  const places = placeOptions(useWorkspace((s) => s.notes));
  return <Picker label="Move to" placeholder="Find a project…" options={places} onPick={(key) => act(() => acts.move(key || null, places.find((o) => o.key === key)?.label ?? "Pages"), true)} empty="No project matches" within={within} onClose={onClose} />;
}

function InsidePanel({ rows, acts, act, within, onClose }: Props) {
  const notes = useWorkspace((s) => s.notes);
  const options = pageOptions(notes, rows.map((r) => r.path));
  const pick = (path: string) => {
    const target = noteAt(notes, path);
    if (target) act(() => acts.inside(target), true);
  };
  return <Picker label="Put inside" placeholder="Find a page…" options={options} onPick={pick} empty="No page matches" within={within} onClose={onClose} />;
}

function BoardPanel({ acts, act, within, onClose }: Props) {
  const notes = useWorkspace((s) => s.notes);
  // Read when it opens, so that a whiteboard made a moment ago is there.
  const [boards, setBoards] = useState<BoardInfo[] | null>(null);
  useEffect(() => {
    let here = true;
    const { client, toast } = useWorkspace.getState();
    void client?.boards().then(
      (list) => here && setBoards(list),
      (err: unknown) => {
        if (!here) return;
        setBoards([]);
        toast(`Could not read the whiteboards: ${err instanceof Error ? err.message : String(err)}`, "failed");
      },
    );
    return () => void (here = false);
  }, []);
  const project = (folder: string | null) => {
    const found = folder ? notes.find((n) => n.kind === "project" && n.project === folder) : undefined;
    return found ? titleOf(found) : (folder ?? undefined);
  };
  return (
    <Picker
      label="Add to whiteboard"
      placeholder="Find a whiteboard…"
      options={boards?.map((b) => ({ key: b.path, label: b.title, detail: project(b.project), icon: lineIcon("board") })) ?? null}
      onPick={(path) => act(() => acts.board(path, boards?.find((b) => b.path === path)?.title ?? path), true)}
      create={{ label: (text) => (text ? `New whiteboard “${text}”` : "New whiteboard…"), prompt: "Name the new whiteboard, then Enter", run: (title) => act(() => acts.newBoard(title), true) }}
      empty="No whiteboards yet"
      within={within}
      onClose={onClose}
    />
  );
}
