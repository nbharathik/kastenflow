// The chats as the list shows them: which there are, when each was last used,
// what it is doing, and in which group it stands.

import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";

import { addDays, isoDay } from "../../../lib/dates";
import { lineWith, saidIn } from "../said-line";
import { useChat } from "../store";
import { isEmptyThread, matchesThread, threadStatus, threadTitle, type Thread, type ThreadStatus } from "../thread";

export interface ChatRow {
  id: string;
  title: string;
  streaming: boolean;
  /** Nothing in it yet: nothing to put away. */
  empty: boolean;
  /** Something was asked, so there is a conversation to save as a note. */
  asked: boolean;
  status: ThreadStatus;
  /** Moved out of the list by its size, or deleted from it: shown under Archived. */
  archived: boolean;
  /** When it was last used, in milliseconds since 1970; one of this window that says nothing of it is new. */
  updated: number;
}

const SEP = "\u0001";
const NOW = Number.MAX_SAFE_INTEGER;

/** A summary's status as a thread's. */
const KEPT_STATUS: Record<string, ThreadStatus> = { running: "working", waiting: "waiting", paused: "paused", interrupted: "interrupted", error: "failed", idle: "idle" };

function usedAt(thread: Thread, saved: number | undefined): number {
  if (isEmptyThread(thread) || thread.streaming) return NOW;
  const last = thread.messages[thread.messages.length - 1];
  const began = last?.role === "assistant" ? last.startedAt : undefined;
  return Math.max(saved ?? 0, began ?? 0) || NOW;
}

/** Chats worth listing: those with something in them, and the open one; then those kept from an earlier run. As
 * strings, so a streaming answer does not redraw the list. */
export function useChatRows(active: string | null): ChatRow[] {
  const keys = useChat(
    useShallow((s) => [
      ...s.order.flatMap((id) => {
        const t = s.threads[id];
        if (!t || (isEmptyThread(t) && id !== active)) return [];
        return [[id, t.streaming ? "1" : "", isEmptyThread(t) ? "1" : "", threadStatus(t), threadTitle(t), t.archived ? "1" : "", t.messages.length ? "1" : "", usedAt(t, s.saved[id]?.updated)].join(SEP)];
      }),
      ...Object.values(s.saved)
        .filter((k) => !s.threads[k.id])
        .map((k) => [k.id, k.status === "running" || k.status === "waiting" ? "1" : "", "", KEPT_STATUS[k.status] ?? "idle", k.title || "Chat", k.archived ? "1" : "", "", k.updated].join(SEP)),
    ]),
  );
  return useMemo(
    () =>
      keys
        .map((key) => {
          const [id = "", streaming, empty, status = "idle", title = "", archived, asked, updated] = key.split(SEP);
          return { id, title, streaming: Boolean(streaming), empty: Boolean(empty), status: status as ThreadStatus, archived: Boolean(archived), asked: Boolean(asked), updated: Number(updated) };
        })
        .sort((a, b) => b.updated - a.updated),
    [keys],
  );
}

export interface ChatGroup {
  id: string;
  name: string;
  rows: ChatRow[];
}

/** The rows under their headers, those without a row left out. `today` is a day as 2026-12-31. */
export function groupChats(rows: readonly ChatRow[], pins: readonly string[], today: string): ChatGroup[] {
  const week = addDays(today, -7);
  const groups: ChatGroup[] = ["Pinned", "Today", "Last 7 days", "Older", "Archived"].map((name) => ({ id: `group:${name}`, name, rows: [] }));
  const [pinned, now, recent, older, archived] = groups as [ChatGroup, ChatGroup, ChatGroup, ChatGroup, ChatGroup];
  for (const row of rows) {
    if (pins.includes(row.id)) pinned.rows.push(row);
    else if (row.archived) archived.rows.push(row);
    else if (row.updated === NOW) now.rows.push(row);
    else {
      const day = isoDay(new Date(row.updated));
      (day >= today ? now : day > week ? recent : older).rows.push(row);
    }
  }
  pinned.rows.sort((a, b) => pins.indexOf(a.id) - pins.indexOf(b.id));
  return groups.filter((group) => group.rows.length > 0);
}

/** Where `query` is in a chat: "" for its name, else the line it was said in; null when it is not there. `said` is what the kept chats hold. */
export function foundIn(row: Pick<ChatRow, "id" | "title">, query: string, said: ReadonlyMap<string, string>): string | null {
  const thread = useChat.getState().threads[row.id];
  if (thread) return matchesThread(thread, query) ? (lineWith(saidIn(thread.messages), query) ?? "") : null;
  return said.get(row.id) ?? (row.title.toLowerCase().includes(query.trim().toLowerCase()) ? "" : null);
}
