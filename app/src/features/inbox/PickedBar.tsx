// What to do with the captures picked in the Inbox: tag them, move them to
// a project, put them on a whiteboard, or mark them done (the trash). Each
// goes card by card through the core, as the Card Library's bulk actions
// do (library/bulk.ts), with one summary at the end.

import { useEffect, useRef, useState } from "react";

import { useBoards } from "../boards/store";
import { addTag, addToBoard, cleanTag, moveTo, trashAll, announce, type BulkDeps, type Done } from "../library/bulk";
import { Picker, type PickerOption } from "../library/Picker";
import { iconOf, titleOf } from "../workspace/names";
import { isArchived } from "../workspace/project-order";
import { useWorkspace } from "../workspace/store";
import { projects, tagCounts } from "../workspace/tree";
import { ConfirmDialog } from "../../ui/ConfirmDialog";
import { PickAction, PickBar } from "../../ui/PickBar";

type Menu = "tag" | "project" | "board";

/** Past this many, Done asks first, as the Card Library does. */
const ASK_OVER = 5;

/** Room for each notice under the bar, so that neither hides the other. */
const TOAST_ROOM = 44;

const cards = (n: number) => `${n} ${n === 1 ? "note" : "notes"}`;

export function PickedBar({ picked, onClear }: { picked: readonly string[]; onClear(): void }) {
  const notes = useWorkspace((s) => s.notes);
  const boards = useBoards((s) => s.list);
  const toasts = useWorkspace((s) => s.toasts.length);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const chosen = [...picked];

  // Escape ends picking, once any picker or question has closed.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !menu && !asking) onClear();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menu, asking, onClear]);

  // The whiteboards to offer, fresh when the list is asked for.
  useEffect(() => {
    if (menu === "board") void useBoards.getState().load();
  }, [menu]);

  async function run(verb: string, action: (deps: BulkDeps) => Promise<Done>) {
    const ws = useWorkspace.getState();
    if (!ws.client) return;
    setMenu(null);
    setAsking(false);
    setBusy(`${verb}…`);
    const deps: BulkDeps = {
      client: ws.client,
      noun: "note",
      notes: () => useWorkspace.getState().notes,
      noteChanged: ws.noteChanged,
      refresh: ws.refresh,
      move: (path, project) => ws.move(path, project, true),
      trash: (path) => ws.trash(path, true),
      progress: (done, total) => total > 1 && setBusy(`${verb} ${done} of ${total}…`),
    };
    try {
      announce(await action(deps), useWorkspace.getState().toast);
      onClear();
    } catch (err) {
      useWorkspace.getState().toast(err instanceof Error ? err.message : String(err), "failed");
    } finally {
      setBusy(null);
    }
  }

  const tagOptions: PickerOption[] = tagCounts(notes).map((t) => ({ key: t.tag, label: `#${t.tag}`, detail: String(t.count) }));
  const projectOptions: PickerOption[] = [
    { key: "", label: "Pages", detail: "No project" },
    ...projects(notes)
      .filter((p) => !isArchived(p))
      .map((p) => ({ key: p.project ?? "", label: titleOf(p), icon: iconOf(p) })),
  ];
  const boardOptions: PickerOption[] = boards.map((b) => ({ key: b.path, label: b.title }));
  const done = () => run("Marking done", (deps) => trashAll(deps, chosen));

  const toggle = (which: Menu) => setMenu(menu === which ? null : which);

  return (
    <>
      <PickBar label="Picked notes" count={chosen.length} says={busy ?? `${cards(chosen.length)} picked`} busy={Boolean(busy)} onClear={onClear} clearLabel="Done picking" lift={toasts * TOAST_ROOM} bar={bar}>
        <PickAction icon="tag" label="Add a tag" disabled={Boolean(busy)} open={menu === "tag"} onPress={() => toggle("tag")}>
          {menu === "tag" && (
            <Picker
              label="Add tag"
              placeholder="Find or type a tag…"
              options={tagOptions}
              within={bar}
              onClose={() => setMenu(null)}
              onPick={(tag) => void run("Tagging", (deps) => addTag(deps, chosen, tag))}
              create={{
                label: (text) => (cleanTag(text) ? `New tag #${cleanTag(text)}` : null),
                prompt: "Type the new tag's name",
                run: (text) => {
                  const tag = cleanTag(text);
                  if (tag) void run("Tagging", (deps) => addTag(deps, chosen, tag));
                },
              }}
            />
          )}
        </PickAction>
        <PickAction icon="move-to" label="Move to a project" disabled={Boolean(busy)} open={menu === "project"} onPress={() => toggle("project")}>
          {menu === "project" && (
            <Picker
              label="Move to"
              placeholder="Find a project…"
              options={projectOptions}
              within={bar}
              onClose={() => setMenu(null)}
              onPick={(key) => void run("Moving", (deps) => moveTo(deps, chosen, key || null, projectOptions.find((o) => o.key === key)?.label ?? "Pages"))}
            />
          )}
        </PickAction>
        <PickAction icon="board" label="Add to a whiteboard" disabled={Boolean(busy)} open={menu === "board"} onPress={() => toggle("board")}>
          {menu === "board" && (
            <Picker
              label="Add to whiteboard"
              placeholder="Find a whiteboard…"
              options={boardOptions}
              empty="No whiteboards yet"
              within={bar}
              onClose={() => setMenu(null)}
              onPick={(path) => void run("Adding", (deps) => addToBoard(deps, chosen, { path, title: boards.find((b) => b.path === path)?.title ?? path }))}
            />
          )}
        </PickAction>
        <PickAction icon="check" label="Done: move to the trash" disabled={Boolean(busy)} onPress={() => (chosen.length > ASK_OVER ? setAsking(true) : void done())} />
      </PickBar>
      {asking && (
        <ConfirmDialog title={`Mark ${cards(chosen.length)} done?`} confirm="Move to trash" danger alert onConfirm={() => void done()} onClose={() => setAsking(false)}>
          They go to the vault's .trash folder, and each one can come back from Trash.
        </ConfirmDialog>
      )}
    </>
  );
}
