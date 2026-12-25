// What to do with the pages picked in the sidebar: put them inside a page,
// move them to a project, put them on a whiteboard, give them a tag, or move
// them to the trash. Each goes page by page through the core, as in the Card
// Library (library/bulk.ts), with one notice and one Undo for all.

import { useEffect, useMemo, useRef, useState } from "react";

import { useBoards } from "../../features/boards/store";
import { addTag, addToBoard, announce, asksBeforeTrash, cleanTag, counted, moveTo, putAllBack, trashAll, type BulkDeps, type Done } from "../../features/library/bulk";
import { Picker, type PickerOption } from "../../features/library/Picker";
import { ProjectsTake } from "../../features/projects/trash/ProjectsTake";
import { iconOf, titleOf } from "../../features/workspace/names";
import { nestable, nestNote, spotOf, type Spot } from "../../features/workspace/placing";
import { isArchived } from "../../features/workspace/project-order";
import { useWorkspace } from "../../features/workspace/store";
import { noteAt, projects } from "../../features/workspace/tree";
import type { NoteMeta } from "../../lib/vault/types";
import { ConfirmDialog } from "../../ui/ConfirmDialog";
import { PickAction, PickBar } from "../../ui/PickBar";
import { useListState, type ListKeys } from "../../ui/useListKeys";
import { pathOfRow } from "./open-row";

/** What the bar is asked for, by its buttons or by a key in the tree. */
export type PickedMenu = "page" | "project" | "board" | "tag" | "trash";

const pages = (n: number) => `${n.toLocaleString()} ${n === 1 ? "page" : "pages"}`;

/** Puts every picked page that can go there inside `target`, one by one. */
async function putInside(chosen: readonly string[], target: string): Promise<Done> {
  const { notes } = useWorkspace.getState();
  const into = noteAt(notes, target);
  if (!into) return { text: "That page is gone" };
  const going = nestable(notes, chosen, into);
  const back: [string, Spot][] = [];
  for (const note of going) {
    const spot = spotOf(notes, note.path);
    const put = await nestNote(note.path, into.path, false);
    if (put && spot) back.push([put.meta.path, spot]);
  }
  const left = chosen.length - going.length;
  return {
    text: `Put ${pages(going.length)} in “${titleOf(into)}”${left ? ` (${left} can't go there)` : ""}`,
    undo: back.length ? putAllBack(back, () => useWorkspace.getState().notes, (path) => spotOf(useWorkspace.getState().notes, path)?.parent === into.path) : undefined,
  };
}

const pageOptions = (notes: readonly NoteMeta[], chosen: readonly string[]): PickerOption[] => {
  const names = new Map(projects(notes).map((p) => [p.project, titleOf(p)]));
  return notes
    .filter((n) => n.kind === "page" && !chosen.includes(n.path))
    .map((n) => ({ key: n.path, label: titleOf(n), icon: iconOf(n), detail: n.project ? (names.get(n.project) ?? n.project) : undefined }))
    .sort((a, b) => a.label.localeCompare(b.label));
};

const projectOptions = (notes: readonly NoteMeta[]): PickerOption[] => [
  { key: "", label: "Pages", detail: "No project" },
  ...projects(notes)
    .filter((p) => !isArchived(p))
    .map((p) => ({ key: p.project ?? "", label: titleOf(p), icon: iconOf(p) })),
];

/** The vault's tags with how many notes have each, most used first. */
function tagOptions(notes: readonly NoteMeta[]): PickerOption[] {
  const counts = new Map<string, { label: string; count: number }>();
  for (const note of notes) {
    for (const tag of note.tags) {
      const known = counts.get(tag.toLowerCase());
      if (known) known.count++;
      else counts.set(tag.toLowerCase(), { label: tag, count: 1 });
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).map(({ label, count }) => ({ key: label, label: `#${label}`, detail: count.toLocaleString() }));
}

interface Props {
  keys: ListKeys;
  asking: PickedMenu | null;
  ask(menu: PickedMenu | null): void;
}

export function PickedBar(props: Props) {
  const picked = useListState(props.keys, (s) => s.picked);
  const notes = useWorkspace((s) => s.notes);
  // A page listed twice (in its project and among the Favourites) counts once; one that went meanwhile not at all.
  const chosen = useMemo(() => [...new Set([...picked].map(pathOfRow))].filter((path) => noteAt(notes, path)), [picked, notes]);
  return chosen.length > 0 ? <Bar {...props} notes={notes} chosen={chosen} /> : null;
}

function Bar({ keys, asking, ask, notes, chosen }: Props & { notes: NoteMeta[]; chosen: string[] }) {
  const boards = useBoards((s) => s.list);
  const [busy, setBusy] = useState<string | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const close = () => ask(null);
  const toggle = (menu: PickedMenu) => ask(asking === menu ? null : menu);

  const run = async (verb: string, action: (deps: BulkDeps) => Promise<Done>) => {
    const ws = useWorkspace.getState();
    if (!ws.client || busy) return;
    ask(null);
    setBusy(`${verb}…`);
    const deps: BulkDeps = {
      client: ws.client,
      notes: () => useWorkspace.getState().notes,
      noteChanged: ws.noteChanged,
      refresh: ws.refresh,
      move: (path, project) => ws.move(path, project, true),
      trash: (path) => ws.trash(path, true),
      progress: (done, total) => total > 1 && setBusy(`${verb} ${done} of ${total}…`),
      noun: "page",
    };
    try {
      announce(await action(deps), useWorkspace.getState().toast);
      keys.clear();
    } catch (err) {
      // They stay picked, so it can be tried again.
      useWorkspace.getState().toast(err instanceof Error ? err.message : String(err), "failed");
    } finally {
      setBusy(null);
    }
  };
  const trash = () => void run("Moving to the trash", (deps) => trashAll(deps, chosen));
  const latest = useRef({ trash, ask, chosen });
  latest.current = { trash, ask, chosen };

  useEffect(() => {
    const { chosen, trash } = latest.current;
    // The whiteboards to offer, fresh when the list is asked for.
    if (asking === "board") void useBoards.getState().load();
    // Many pages, and a project, ask first; the rest go at once, with Undo.
    if (asking === "trash" && !asksBeforeTrash(chosen)) trash();
  }, [asking]);
  // Letting go of everything also closes what was asked.
  useEffect(() => () => latest.current.ask(null), []);

  const places = asking === "project" ? projectOptions(notes) : [];
  const known = asking === "tag" ? tagOptions(notes) : [];
  const newTag = (text: string) => {
    const tag = cleanTag(text);
    return tag && !known.some((o) => o.key.toLowerCase() === tag.toLowerCase()) ? tag : null;
  };
  const menu = { within: bar, onClose: close };

  return (
    <div className="side-picked">
      <PickBar label="Picked pages" place="inline" bar={bar} count={chosen.length} says={busy ?? counted(chosen, "page")} busy={busy !== null} onClear={keys.clear} clearLabel="Done picking">
        <PickAction iconOnly icon="page-plus" label="Put inside a page" open={asking === "page"} disabled={busy !== null} onPress={() => toggle("page")} />
        <PickAction iconOnly icon="move-to" label="Move to a project (M)" open={asking === "project"} disabled={busy !== null} onPress={() => toggle("project")} />
        <PickAction iconOnly icon="layers" label="Merge into a page" disabled={busy !== null} onPress={() => void import("../../features/workspace/page/merge-pages").then((m) => m.mergePages(chosen)).then((done) => done && keys.clear())} />
        <PickAction iconOnly icon="tag" label="Add a tag (T)" open={asking === "tag"} disabled={busy !== null} onPress={() => toggle("tag")} />
        <PickAction iconOnly icon="board" label="Add to a whiteboard" open={asking === "board"} disabled={busy !== null} onPress={() => toggle("board")} />
        <PickAction iconOnly icon="trash" label="Move to Trash (Del)" disabled={busy !== null} onPress={() => ask("trash")} />
        {asking === "page" && <Picker {...menu} label="Put inside" placeholder="Find a page…" options={pageOptions(notes, chosen)} onPick={(path) => void run("Moving", () => putInside(chosen, path))} />}
        {asking === "project" && (
          <Picker {...menu} label="Move to" placeholder="Find a project…" options={places} onPick={(key) => void run("Moving", (deps) => moveTo(deps, chosen, key || null, places.find((o) => o.key === key)?.label ?? "Pages"))} />
        )}
        {asking === "tag" && (
          <Picker
            {...menu}
            label="Add tag"
            placeholder="Find or type a tag…"
            options={known}
            empty="A tag has letters, digits, - _ or /"
            onPick={(tag) => void run("Tagging", (deps) => addTag(deps, chosen, tag))}
            create={{ label: (text) => (newTag(text) ? `Add #${newTag(text)}` : null), run: (text) => newTag(text) && void run("Tagging", (deps) => addTag(deps, chosen, newTag(text)!)) }}
          />
        )}
        {asking === "board" && (
          <Picker
            {...menu}
            label="Add to whiteboard"
            placeholder="Find a whiteboard…"
            empty="No whiteboards yet"
            options={boards.map((b) => ({ key: b.path, label: b.title }))}
            onPick={(path) => void run("Adding", (deps) => addToBoard(deps, chosen, { path, title: boards.find((b) => b.path === path)?.title ?? path }))}
          />
        )}
      </PickBar>
      {asking === "trash" && asksBeforeTrash(chosen) && (
        <ConfirmDialog title={`Move ${counted(chosen, "page")} to the trash?`} confirm="Move to trash" danger alert onConfirm={trash} onClose={close}>
          <ProjectsTake paths={chosen} />
          <p>They go to the vault's .trash folder with their sub-pages, and each one can come back from Trash.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
