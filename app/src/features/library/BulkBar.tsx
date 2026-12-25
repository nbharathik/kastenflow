import "../pages/editor/styles/tokens.css";

import { useEffect, useMemo, useRef, useState } from "react";

import type { BoardInfo } from "../../lib/vault/types";
import { ConfirmDialog } from "../../ui/ConfirmDialog";
import { Icon } from "../../ui/Icon";
import { PickAction, PickBar, PickDivider } from "../../ui/PickBar";
import { iconOf, titleOf } from "../workspace/names";
import { useWorkspace } from "../workspace/store";
import { MAX_STACK } from "../workspace/store-layout";
import { projects } from "../workspace/tree";
import { ProjectsTake } from "../projects/trash/ProjectsTake";
import { addTag, addToBoard, announce, asksBeforeTrash, cleanTag, counted, moveTo, removeTag, sharedProject, trashAll, type BulkDeps, type Done } from "./bulk";
import { PAGES, type Row, type TagCount } from "./filters";
import { tagSwatch } from "./parts";
import { Picker } from "./Picker";
import { lineIcon } from "../../ui/glyph";

type Menu = "tag" | "untag" | "move" | "board";

export interface BulkBarProps {
  /** The picked rows, in the order shown. */
  rows: readonly Row[];
  /** How many cards match in all, for "Pick all". */
  shown: number;
  tags: readonly TagCount[];
  /** Tag schema colours, by lower-case tag. */
  tagColors: Record<string, string>;
  onSelectAll(): void;
  onClear(): void;
  /** After an action: the selection goes and the counts reload. */
  onDone(): void;
}

/** Room for each notice under the bar, so neither hides the other. */
const TOAST_ROOM = 44;

/** What can be done with the picked cards, at the foot of the Library: tag,
 * move, add to a board, open or trash them all. Esc lets go. */
export function BulkBar({ rows, shown, tags, tagColors, onSelectAll, onClear, onDone }: BulkBarProps) {
  const notes = useWorkspace((s) => s.notes);
  const toasts = useWorkspace((s) => s.toasts.length);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [boards, setBoards] = useState<BoardInfo[] | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const paths = rows.map((r) => r.path);

  // Esc lets go from anywhere in the Library; an open menu or dialog takes Esc first.
  useEffect(() => {
    if (menu || asking || busy) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) onClear();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menu, asking, busy, onClear]);

  function open(next: Menu) {
    if (menu === next) return setMenu(null);
    setMenu(next);
    if (next !== "board") return;
    setBoards(null);
    useWorkspace
      .getState()
      .client?.boards()
      .then(setBoards, () => setBoards([]));
  }

  /** Runs one action on every selected note, showing progress, then its summary. */
  async function run(verb: string, action: (deps: BulkDeps) => Promise<Done>) {
    const workspace = useWorkspace.getState();
    if (!workspace.client) return;
    setMenu(null);
    setAsking(false);
    setBusy(`${verb}…`);
    const deps: BulkDeps = {
      client: workspace.client,
      notes: () => useWorkspace.getState().notes,
      noteChanged: workspace.noteChanged,
      refresh: workspace.refresh,
      move: (path, project) => workspace.move(path, project, true),
      trash: (path) => workspace.trash(path, true),
      progress: (done, total) => total > 1 && setBusy(`${verb} ${done} of ${total}…`),
    };
    try {
      announce(await action(deps), useWorkspace.getState().toast);
      onDone();
    } catch (err) {
      // The selection stays, so the action can be tried again.
      useWorkspace.getState().toast(err instanceof Error ? err.message : String(err), "failed");
    } finally {
      setBusy(null);
    }
  }

  // The tags the selected cards carry, most used first, for Remove tag.
  const picked = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of rows) for (const tag of row.note.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [rows]);
  const projectNotes = useMemo(() => projects(notes), [notes]);
  const projectTitle = (folder: string | null) => {
    const project = folder ? projectNotes.find((p) => p.project === folder) : undefined;
    return project ? titleOf(project) : (folder ?? "Pages");
  };
  const places = [
    { key: PAGES, label: "Pages", detail: "No project", icon: lineIcon("page") },
    ...projectNotes.map((p) => ({ key: p.project!, label: titleOf(p), icon: iconOf(p) })),
  ];

  return (
    <>
      <PickBar
        bar={bar}
        label="Picked cards"
        count={rows.length}
        says={busy ?? undefined}
        busy={busy !== null}
        total={shown}
        onPickAll={onSelectAll}
        onClear={onClear}
        lift={toasts * TOAST_ROOM}
      >
        <PickDivider />
        <PickAction icon="tag" label="Add tag…" open={menu === "tag"} disabled={Boolean(busy)} onPress={() => open("tag")}>
          {menu === "tag" && (
            <Picker
              label="Add tag"
              placeholder="Find or type a tag…"
              options={tags.map((t) => ({
                key: t.label,
                label: `#${t.label}`,
                detail: String(t.count),
                icon: <span className="block size-2 rounded-full" style={{ background: tagSwatch(tagColors[t.tag])?.fg ?? "var(--notion-gray)" }} />,
              }))}
              onPick={(tag) => void run("Tagging", (d) => addTag(d, paths, tag))}
              create={{
                label: (text) => {
                  const tag = cleanTag(text);
                  return tag && !tags.some((t) => t.tag === tag.toLowerCase()) ? `Add #${tag}` : null;
                },
                run: (text) => void run("Tagging", (d) => addTag(d, paths, cleanTag(text)!)),
              }}
              empty="A tag has letters, digits, - _ or /"
              within={bar}
              onClose={() => setMenu(null)}
            />
          )}
        </PickAction>
        {picked.length > 0 && (
          <PickAction icon="remove" label="Remove tag…" open={menu === "untag"} disabled={Boolean(busy)} onPress={() => open("untag")}>
            {menu === "untag" && (
              <Picker
                label="Remove tag"
                placeholder="Find a tag…"
                options={picked.map(([tag, count]) => ({ key: tag, label: `#${tag}`, detail: `${count} of ${rows.length}` }))}
                onPick={(tag) => void run("Untagging", (d) => removeTag(d, paths, tag))}
                empty="No tag matches"
                within={bar}
                onClose={() => setMenu(null)}
              />
            )}
          </PickAction>
        )}
        <PickAction icon="move-to" label="Move to…" open={menu === "move"} disabled={Boolean(busy)} onPress={() => open("move")}>
          {menu === "move" && (
            <Picker
              label="Move to"
              placeholder="Move to a project…"
              options={places}
              onPick={(key) => void run("Moving", (d) => moveTo(d, paths, key === PAGES ? null : key, key === PAGES ? "Pages" : projectTitle(key)))}
              empty="No project matches"
              within={bar}
              onClose={() => setMenu(null)}
            />
          )}
        </PickAction>
        <PickAction icon="board" label="Add to board…" open={menu === "board"} disabled={Boolean(busy)} onPress={() => open("board")}>
          {menu === "board" && (
            <Picker
              label="Add to board"
              placeholder="Find a board…"
              options={boards?.map((b) => ({ key: b.path, label: b.title, detail: projectTitle(b.project), icon: <Icon name="board" className="size-4 text-muted" /> })) ?? null}
              onPick={(path) => void run("Adding", (d) => addToBoard(d, paths, { path, title: boards?.find((b) => b.path === path)?.title ?? path }))}
              create={{
                label: (text) => (text ? `New board “${text}”` : "New board…"),
                prompt: "Name the new board, then Enter",
                run: (title) =>
                  void run("Adding", async (d) => {
                    const path = await d.client.createBoard(title, sharedProject(rows.map((r) => r.note)));
                    return addToBoard(d, paths, { path, title });
                  }),
              }}
              empty="No boards yet"
              within={bar}
              onClose={() => setMenu(null)}
            />
          )}
        </PickAction>
        <PickAction
          icon="peek-side"
          label="Open side by side"
          disabled={Boolean(busy)}
          onPress={() => {
            // Heptabase's way to read several at once: side by side, first on top.
            useWorkspace.getState().stackAll(paths);
            const shown = Math.min(paths.length, MAX_STACK);
            useWorkspace.getState().toast(paths.length > MAX_STACK ? `Opened the first ${shown} in the side stack` : `Opened ${shown} in the side stack`);
          }}
        />
        <PickAction
          icon="layers"
          label="Open in tabs"
          disabled={Boolean(busy)}
          onPress={() => {
            useWorkspace.getState().openTabs(paths.map((path) => ({ view: "page" as const, path })));
            useWorkspace.getState().toast(`Opened ${paths.length} in tabs`);
          }}
        />
        <PickDivider />
        <PickAction
          icon="trash"
          label="Trash"
          danger
          disabled={Boolean(busy)}
          onPress={() => (asksBeforeTrash(paths) ? setAsking(true) : void run("Trashing", (d) => trashAll(d, paths)))}
        />
      </PickBar>
      {asking && <ConfirmTrash paths={paths} onCancel={() => setAsking(false)} onConfirm={() => void run("Trashing", (d) => trashAll(d, paths))} />}
    </>
  );
}

/** "Move 1 project and 7 cards to the trash?" before trashing more than five, or a project. */
function ConfirmTrash({ paths, onCancel, onConfirm }: { paths: readonly string[]; onCancel(): void; onConfirm(): void }) {
  return (
    <ConfirmDialog title={`Move ${counted(paths, "card")} to the trash?`} confirm="Move to trash" danger alert onConfirm={onConfirm} onClose={onCancel}>
      <ProjectsTake paths={paths} />
      <p>They go to the vault's .trash folder with their paths kept, and each one can come back from Trash.</p>
    </ConfirmDialog>
  );
}
