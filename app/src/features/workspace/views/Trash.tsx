import { useEffect, useMemo, useRef, useState } from "react";

import { FoldBox } from "../../../lib/FoldBox";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { useFlip } from "../../../lib/flip";
import type { Trashed } from "../../../lib/vault/types";
import { ConfirmDialog } from "../../../ui/ConfirmDialog";
import { useBoards } from "../../boards/store";
import { assetFilesChanged } from "../../slides/events";
import { contentsWords } from "../../projects/trash/contents";
import { kindIcon } from "../names";
import { reloadLists } from "../reload";
import { usePlaceState } from "../place-state";
import { restoreFrom } from "../restore-from";
import { useWorkspace } from "../store";
import { trashChanged, useTrashVersion } from "./trash-changed";
import { IconOrEmoji } from "../../../ui/IconOrEmoji";
import { lineIcon } from "../../../ui/glyph";
import { PickAction, PickBar } from "../../../ui/PickBar";
import { EmptyState } from "../../../ui/States";
import { ViewFrame } from "../../../ui/ViewFrame";
import { focusIsLost, giveFocus } from "../../../ui/place";
import { useReveal } from "../../../ui/useReveal";
import { undoCommitted } from "../undo";

/** "20260924T080000Z" as a readable local time. */
function when(stamp: string): string {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z/.exec(stamp);
  if (!m) return stamp;
  const date = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!));
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** "with 5 pages and 1 whiteboard · ": what went with it, and comes back with it. It stands first in its line, which a narrow window cuts at the end. */
function wentWith(item: Trashed): string {
  const along = item.project ? contentsWords(item.project) : item.inside > 0 ? plural(item.inside, "sub-page") : "";
  return along && `with ${along} · `;
}

/** Empties the trash into history, which only the person can do; Undo
 * brings every file back. */
function EmptyTrash({ count }: { count: number }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const empty = async () => {
    const { client, toast } = useWorkspace.getState();
    if (!client?.emptyTrash) return;
    setBusy(true);
    try {
      const emptied = await client.emptyTrash();
      await reloadLists();
      trashChanged();
      const kept = emptied.kept.length ? `. ${plural(emptied.kept.length, "file")} stayed, since history doesn't hold them as they are or another program has them open` : "";
      toast(`Emptied the trash${kept}`, undoCommitted(emptied.commit, {
        said: "The trash is as it was",
        then: async () => {
          await reloadLists();
          trashChanged();
        },
      }));
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "failed");
    }
    setBusy(false);
    setAsking(false);
  };
  return (
    <>
      <button type="button" className="rounded-md border border-line px-2.5 py-1 text-13 hover:bg-panel" onClick={() => setAsking(true)}>
        Empty trash
      </button>
      {asking && (
        <ConfirmDialog title="Empty the trash?" confirm="Empty trash" danger busy={busy} onConfirm={() => void empty()} onClose={() => setAsking(false)}>
          <p>{plural(count, "item")} leave the trash and the folder. They stay in the vault's history, so you can still bring them back with Undo or from History.</p>
        </ConfirmDialog>
      )}
    </>
  );
}

/** What was trashed, newest first, each one click from coming back. Nothing
 * here deletes: the files stay in `.trash/` until the trash is emptied into
 * history. A find box narrows the list; several can come back at once;
 * a page can be read before it does. */
export function Trash() {
  const client = useWorkspace((s) => s.client);
  // What goes to the trash or comes back changes how many notes and boards
  // there are; an edit to a note does not, so it reads nothing again.
  const notes = useWorkspace((s) => s.notes.length);
  const boards = useBoards((s) => s.list.length);
  const emptied = useTrashVersion();
  const restore = useWorkspace((s) => s.restore);
  // Back here, the list is there at once, as it was; it is read again under that.
  const [items, setItems] = usePlaceState<Trashed[] | null>("items", null);
  const [query, setQuery] = usePlaceState("query", "");
  const [picked, setPicked] = usePlaceState<ReadonlySet<string>>("picked", new Set());
  const [restoring, setRestoring] = useState(false);
  const q = query.trim().toLowerCase();
  const found = useMemo(() => (items ?? []).filter((item) => !q || item.title.toLowerCase().includes(q) || item.original.toLowerCase().includes(q)), [items, q]);
  const { shown, more } = useReveal(found.length);
  const list = useRef<HTMLUListElement>(null);
  useFlip(list, found);
  const find = useRef<HTMLInputElement>(null);
  const none = useRef<HTMLDivElement>(null);
  // Which row was restored, counted from the top, until the list is without it.
  const restored = useRef<number | null>(null);
  const started = useRef(false);

  // The keyboard goes on from the row that took the place of a restored one, and has a place as the view opens.
  useEffect(() => {
    if (!items) return;
    const at = restored.current;
    const opening = !started.current;
    started.current = true;
    if (at === null && !opening) return;
    restored.current = null;
    if (!focusIsLost() && (opening || !list.current?.contains(document.activeElement))) return;
    const rows = at === null ? [] : [...(list.current?.querySelectorAll<HTMLElement>("[data-restore]") ?? [])];
    if (!giveFocus(rows[Math.min(at ?? 0, rows.length - 1)]) && !giveFocus(find.current)) giveFocus(none.current);
  }, [items]);

  useEffect(() => {
    let cancelled = false;
    client?.listTrash().then(
      (found) => {
        if (cancelled) return;
        setItems(found);
        // What came back or left some other way is no longer picked.
        setPicked((was) => new Set([...was].filter((trashed) => found.some((item) => item.trashed === trashed))));
      },
      () => !cancelled && setItems([]),
    );
    return () => {
      cancelled = true;
    };
  }, [client, notes, boards, emptied]);

  const toggle = (trashed: string) =>
    setPicked((was) => {
      const next = new Set(was);
      if (!next.delete(trashed)) next.add(trashed);
      return next;
    });
  const bringBack = (trashed: string, at: number) => {
    restored.current = at;
    void restore(trashed).then((back) => {
      // Of what is neither a page nor a whiteboard, no list says that it came back.
      if (back) trashChanged();
      else restored.current = null;
    });
  };
  const restorePicked = async () => {
    const { client: vault, toast } = useWorkspace.getState();
    if (!vault || restoring) return;
    setRestoring(true);
    restored.current = 0;
    const chosen = [...picked];
    // What could not come back stays picked, to be tried again.
    const left = new Set<string>();
    let why = "";
    for (const trashed of chosen) {
      try {
        const path = await restoreFrom(vault, trashed);
        if (trashed.endsWith(".animation.svg")) assetFilesChanged([path as string]);
      } catch (err) {
        left.add(trashed);
        why ||= err instanceof Error ? err.message : String(err);
      }
    }
    setPicked(left);
    await reloadLists();
    trashChanged();
    setRestoring(false);
    const back = chosen.length - left.size;
    if (left.size > 0) toast(`Restored ${back} of ${plural(chosen.length, "item")}: ${why}`, "failed");
    else toast(`Restored ${plural(back, "item")}`);
  };

  return (
    <ViewFrame title="Trash" className="pb-24" aside={client?.emptyTrash && items && items.length > 0 ? <EmptyTrash count={items.length} /> : undefined}>
      {items && items.length > 0 && (
        <div className="flex items-center">
          <input
            ref={find}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find in the trash…"
            aria-label="Find in the trash"
            className="h-8 w-64 rounded-md border border-line bg-canvas px-2 text-13 outline-none focus:border-accent"
          />
        </div>
      )}
      {items?.length === 0 && (
        <div ref={none} tabIndex={-1} className="outline-none">
          <EmptyState icon="trash" title="The trash is empty." text="Pages, whiteboards, decks, diagrams, animations, collections and whole projects you trash wait here, in the vault's .trash folder, until you restore them. A page's sub-pages, and every file in a project, go and come back with it." />
        </div>
      )}
      {items && items.length > 0 && found.length === 0 && <EmptyState icon="search" title="Nothing in the trash matches." action={{ label: "Clear the search", run: () => setQuery("") }} />}
      {found.length > 0 && (
        <ul ref={list} className="mt-4 divide-y divide-line border-y border-line">
          {found.slice(0, shown).map((item, at) => (
            <TrashRow key={item.trashed} item={item} picked={picked.has(item.trashed)} onPick={() => toggle(item.trashed)} onRestore={() => bringBack(item.trashed, at)} />
          ))}
        </ul>
      )}
      {shown < found.length && <div ref={more} aria-hidden className="h-px" />}
      <PickBar label="Picked in the trash" count={picked.size} total={found.length} onPickAll={() => setPicked(new Set(found.map((item) => item.trashed)))} onClear={() => setPicked(new Set())} busy={restoring}>
        <PickAction label={restoring ? "Restoring…" : `Restore ${plural(picked.size, "item")}`} icon="restore" disabled={restoring} onPress={() => void restorePicked()} />
      </PickBar>
    </ViewFrame>
  );
}

/** One trashed item: pick it, read it, or restore it. */
function TrashRow({ item, picked, onPick, onRestore }: { item: Trashed; picked: boolean; onPick(): void; onRestore(): void }) {
  const [text, setText] = useState<string | null>(null);
  const board = item.original.endsWith(".canvas");
  const deck = item.original.endsWith(".deck");
  const diagram = /\.drawio(\.svg)?$/.test(item.original);
  const animation = item.original.endsWith(".animation.svg");
  const collection = item.original.endsWith(".yaml");
  const asset = item.original.startsWith("assets/") && !diagram;
  // An animation, and a diagram's picture on its own, are drawings: their text is nothing to read.
  const drawing = item.original.endsWith(".svg");
  const pdf = /\.pdf$/i.test(item.original);
  const read = async () => {
    if (text !== null) return setText(null);
    const client = useWorkspace.getState().client;
    try {
      const kept = (await client!.readTrashed(item.trashed)) ?? "";
      // A collection is a YAML file: its text is shown as it is.
      setText(collection ? kept.trim() || "This collection is empty." : splitFrontmatter(kept).body.trim() || "This page is empty.");
    } catch (err) {
      setText(err instanceof Error ? err.message : String(err));
    }
  };
  return (
    <FoldBox as="li" open={text !== null} data-flip={item.trashed} className="py-2.5">
      <div className="flex items-center gap-3">
        <input type="checkbox" checked={picked} onChange={onPick} aria-label={`Pick ${item.title}`} className="size-4 shrink-0 accent-[var(--color-accent)]" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-14 font-medium">
            {board && (
              <span aria-label="Whiteboard" className="mr-1.5">
                <IconOrEmoji icon={lineIcon("board")} />
              </span>
            )}
            {deck && (
              <span aria-label="Deck" className="mr-1.5">
                <IconOrEmoji icon={lineIcon("present")} />
              </span>
            )}
            {diagram && (
              <span aria-label="Diagram" className="mr-1.5">
                <IconOrEmoji icon={lineIcon("diagram")} />
              </span>
            )}
            {animation && (
              <span aria-label="Animation" className="mr-1.5">
                <IconOrEmoji icon={lineIcon("image")} />
              </span>
            )}
            {asset && !animation && (
              <span aria-label="File" className="mr-1.5">
                <IconOrEmoji icon={lineIcon("image")} />
              </span>
            )}
            {pdf && (
              <span aria-label="PDF" className="mr-1.5">
                <IconOrEmoji icon={lineIcon("highlight")} />
              </span>
            )}
            {collection && (
              <span aria-label="Collection" className="mr-1.5">
                <IconOrEmoji icon={lineIcon("filter")} />
              </span>
            )}
            {item.project && (
              <span aria-label="Project" className="mr-1.5">
                <IconOrEmoji icon={kindIcon("project")} />
              </span>
            )}
            {item.title}
          </span>
          <span className="block truncate text-12 text-muted">
            {wentWith(item)}
            {item.original} · {when(item.when)}
          </span>
        </span>
        {!board && !deck && !diagram && !asset && !drawing && (
          <button type="button" aria-expanded={text !== null} className="rounded-md px-2.5 py-1 text-13 text-muted hover:bg-panel hover:text-ink" onClick={() => void read()}>
            {text === null ? "Read" : "Hide"}
          </button>
        )}
        <button type="button" data-restore className="rounded-md border border-line px-2.5 py-1 text-13 hover:bg-panel" onClick={onRestore}>
          Restore
        </button>
      </div>
      {text !== null && (
        <div data-fold-body="" role="region" aria-label={`${item.title}, in the trash`} className="mt-2 ml-7 max-h-72 overflow-y-auto whitespace-pre-wrap rounded-md bg-panel px-3 py-2 text-13 text-muted">
          {text}
        </div>
      )}
    </FoldBox>
  );
}
