// Cards let go in another column, at a place of their own, or several at
// once. All of it is one commit with one Undo: the property that takes a card
// to its column and the view's order by hand. It shows at once; what the vault
// refuses goes back with the reason. A vault that makes no commits (its
// history is off) keeps the order with the view instead.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { afterPaint } from "../../../../lib/after-paint";
import { BATCH_LIMITS, type BatchChange } from "../../../../lib/vault/batch-types";
import { viewOrder } from "../../../../lib/vault/batch-changes";
import type { NoteMeta, TagView } from "../../../../lib/vault/types";
import { runAll, tellAll } from "../../../pick/run-all";
import { titleOf } from "../../../workspace/names";
import { flushPath, reloadOpenPage } from "../../../workspace/page/open-page";
import { useWorkspace } from "../../../workspace/store";
import { useTags } from "../../store";
import { plainRefusal, undoOf } from "../table/bulk-run";
import type { ViewProps } from "../types";
import type { Pending } from "./model";
import { KEY_PAUSE } from "./use-moves";

/** The new order of the pages, by path, and as the view keeps it. */
export interface NewOrder {
  paths: string[];
  /** Ids for a tag's view; null where the source keeps the order itself. */
  ids: string[] | null;
}

export interface Landing {
  /** The cards that change column. */
  moves: readonly NoteMeta[];
  /** All that were carried. */
  cards: readonly NoteMeta[];
  key: string;
  value: string | null;
  label: string;
  order: NewOrder | null;
}

export interface Placing {
  /** Cards on their way, and the order on its way. */
  held: Pending;
  order: readonly string[] | null;
  /** `later` waits for the keys to pause, so that a run of them is one commit. */
  land(landing: Landing, later?: boolean): void;
}

type Host = Pick<ViewProps, "tag" | "view" | "onChange" | "reorder"> & {
  /** Moves one card by its property alone. */
  moveOne(note: NoteMeta, value: string | null, label: string): void;
};

const many = (notes: readonly NoteMeta[]) => `${notes.length} ${notes.length === 1 ? "card" : "cards"}`;
const NONE: Pending = new Map();
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const noCommits = (err: unknown) => /needs the vault's history|needs the desktop app/.test(message(err));

export function usePlacing(host: Host): Placing {
  const [held, setHeld] = useState<Pending>(NONE);
  const [order, setOrder] = useState<readonly string[] | null>(null);
  const latest = useRef(host);
  useLayoutEffect(() => {
    latest.current = host;
  });
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const waiting = useRef<{ landing: Landing; timer: ReturnType<typeof setTimeout> } | null>(null);

  const write = useCallback(async (landing: Landing): Promise<void> => {
    const { moves, cards, key, value, label, order } = landing;
    const { tag, view, reorder, moveOne } = latest.current;
    const { client, toast } = useWorkspace.getState();
    if (!client) return;
    const props = moves.map((note): BatchChange => ({ kind: "update_props", path: note.path, props: { [key]: value } }));
    const what = cards.length === 1 ? `“${titleOf(cards[0]!)}”` : many(cards);
    const back = cards.length === 1 ? "Put the card back" : "Put the cards back";
    const byProperty = async () => {
      if (moves.length === 1) return moveOne(moves[0]!, value, label);
      if (moves.length > 1) tellAll(await runAll(props, { reason: `Move ${many(moves)} to ${label}` }), { noun: "card", did: (some) => `Moved ${some} to ${label}`, undone: back });
    };
    if (!order?.ids || props.length >= BATCH_LIMITS.changes) {
      await byProperty();
      if (order && reorder) reorder(order.paths);
      return;
    }
    const paths = moves.map((note) => note.path);
    const said = moves.length > 0 ? `Moved ${what} to ${label}` : `Moved ${what}`;
    try {
      // Typing waiting in an open page is written first, so that the change builds on it.
      await flushPath(...paths);
      const run = await client.runBatch([...props, viewOrder(tag, view.name, order.ids)], said);
      await useWorkspace.getState().refresh();
      await useTags.getState().load();
      for (const path of paths) reloadOpenPage(path);
      toast(said, undoOf(run, paths, back));
    } catch (err) {
      if (!noCommits(err)) {
        toast(plainRefusal(message(err)), "failed");
        return useTags.getState().load();
      }
      const before = view.order;
      const keep = (ids: string[] | undefined) => {
        const { view: now, onChange } = latest.current;
        const next: TagView = { ...now };
        delete next.order;
        onChange(ids === undefined ? next : { ...next, order: ids });
      };
      keep(order.ids);
      await byProperty();
      if (moves.length === 0) toast(said, { label: "Undo", run: () => (keep(before), true) });
    }
  }, []);

  const send = useCallback(
    // `leaving`: nothing is painted any more, so the write goes at once.
    (landing: Landing, leaving = false) => {
      queue.current = queue.current
        .then(() => (leaving ? undefined : afterPaint()))
        .then(() => write(landing))
        .catch((err: unknown) => useWorkspace.getState().toast(message(err), "failed"))
        .then(() => {
          // Unless something else is on its way meanwhile, the vault says where they are.
          setHeld((now) => {
            const next = new Map(now);
            for (const { path } of landing.moves) if (next.get(path)?.value === landing.value) next.delete(path);
            return next.size === 0 ? NONE : next;
          });
          setOrder((now) => (now === landing.order?.paths ? null : now));
        });
    },
    [write],
  );

  const flush = useCallback((leaving = false) => {
    const entry = waiting.current;
    waiting.current = null;
    if (!entry) return;
    clearTimeout(entry.timer);
    send(entry.landing, leaving);
  }, [send]);

  const land = useCallback(
    (landing: Landing, later = false) => {
      if (landing.moves.length === 0 && !landing.order) return;
      // An order holds all that went before it; another card's waits no longer.
      if (waiting.current && later && waiting.current.landing.cards[0]?.path === landing.cards[0]?.path) {
        clearTimeout(waiting.current.timer);
        waiting.current = null;
      } else flush();
      if (landing.moves.length > 0) setHeld((now) => new Map([...now, ...landing.moves.map((note) => [note.path, { key: landing.key, value: landing.value }] as const)]));
      if (landing.order) setOrder(landing.order.paths);
      if (later) waiting.current = { landing, timer: setTimeout(flush, KEY_PAUSE) };
      else send(landing);
    },
    [flush, send],
  );

  // Leaving the view, or the window going away, writes what waits for the keys to pause.
  useEffect(() => {
    const leave = () => flush(true);
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, [flush]);

  return { held, order, land };
}
