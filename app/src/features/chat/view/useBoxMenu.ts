// Keeps the message box's "/" and "@" list: when it is open, what it lists and
// which row is current. The cursor stays in the box, so the box hands its keys
// here first. What the list needs is read as it opens.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

import type { NoteMeta } from "../../../lib/vault/types";
import { useBoards } from "../../boards/store";
import { useDecks } from "../../slides/store";
import { useWorkspace } from "../../workspace/store";
import { useOpenNotes } from "../open-pages";
import { skillsForChat, type ChatSkill } from "../skills";
import { useChat } from "../store";
import type { AiAction } from "../types";
import { thingsToAdd, thingsToDo, triggerAt, type BoxGroup, type BoxItem, type Choice, type Trigger } from "./box-menu";

interface Doing {
  actions: AiAction[];
  /** A file of the vault that could not be used as an action, and why. */
  problem?: string;
  skills: ChatSkill[];
}

export interface BoxMenuState {
  open: boolean;
  label: string;
  groups: BoxGroup[];
  /** Still being read. */
  loading: boolean;
  /** Said under the rows. */
  note: string | null;
  active: BoxItem | null;
  /** Looks at the text again; `typed` when it changed, since a list only opens by typing. */
  look(text: string, caret: number, typed: boolean): void;
  /** Takes a key of the box; true when it was the list's. */
  key(event: KeyboardEvent): boolean;
  setActive(key: string): void;
  pick(item: BoxItem): void;
  close(): void;
}

export function useBoxMenu({ page, canClear, onPick }: { page: NoteMeta | null; canClear: boolean; onPick: (choice: Choice, trigger: Trigger) => void }): BoxMenuState {
  const [trigger, setTrigger] = useState<Trigger | null>(null);
  // The same, as it is this very moment. One press can be a key and, when the cursor has just moved, a look at the text as well:
  // the look has to know what the key did, or a list that was put away comes back.
  const now = useRef<Trigger | null>(null);
  const turnTo = (next: Trigger | null) => {
    now.current = next;
    setTrigger(next);
  };
  // Where Escape put a list away: it stays away until another one is typed.
  const refused = useRef<number | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [doing, setDoing] = useState<Doing | null>(null);
  const notes = useWorkspace((s) => s.notes);
  const boards = useBoards((s) => s.list);
  const decks = useDecks((s) => s.list);
  const open = useOpenNotes();
  const kind = trigger?.kind ?? null;

  useEffect(() => {
    if (kind === "add") {
      void useBoards.getState().load();
      void useDecks.getState().load();
    }
    if (kind !== "do") return;
    let live = true;
    const actions = useChat
      .getState()
      .ensure()
      .aiActions()
      // Those for a page too: a chat about one can do them.
      .then(({ actions, problems: [bad] }) => ({ actions: actions.filter((a) => a.where.includes("chat") || a.where.includes("editor")), problem: bad && `${bad.path} could not be used: ${bad.message}` }));
    // One that cannot be read leaves its group out; the rest is still there.
    void Promise.all([actions.catch(() => ({ actions: [] })), skillsForChat().catch(() => [])]).then(([a, s]) => live && setDoing({ ...a, skills: s }));
    return () => {
      live = false;
    };
  }, [kind]);

  const loading = kind === "do" && doing === null;
  const groups = useMemo(() => {
    if (!trigger || loading) return [];
    return trigger.kind === "do" ? thingsToDo(trigger.query, doing!.actions, doing!.skills, canClear) : thingsToAdd(trigger.query, { notes, page, open, boards, decks });
  }, [trigger, loading, doing, canClear, notes, page, open, boards, decks]);
  const items = groups.flatMap((g) => g.items);
  const active = items.find((i) => i.key === current) ?? items[0] ?? null;
  const shown = trigger !== null && (loading || items.length > 0);

  const close = () => {
    turnTo(null);
    setCurrent(null);
  };
  const pick = (item: BoxItem) => {
    if (!trigger) return;
    close();
    onPick(item.choice, trigger);
  };
  return {
    open: shown,
    label: kind === "do" ? "What the chat can do" : "Add to the message",
    groups,
    loading,
    note: (kind === "do" && !trigger?.query && doing?.problem) || null,
    active,
    look(text, caret, typed) {
      const next = triggerAt(text, caret);
      if (!next) {
        refused.current = null;
        return now.current ? close() : undefined;
      }
      if (next.at === refused.current || (!typed && !now.current)) return;
      if (next.query !== now.current?.query) setCurrent(null);
      turnTo(next);
    },
    key(event) {
      if (!shown || event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey) return false;
      if (event.key === "Escape") {
        refused.current = trigger.at;
        close();
        // The chat's own Escape (stop the answer, go back to the page) waits for the next press.
        event.nativeEvent.stopImmediatePropagation();
      } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        const at = active ? items.indexOf(active) : -1;
        setCurrent(items[(at + (event.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.key ?? null);
      } else if ((event.key === "Enter" || event.key === "Tab") && !event.shiftKey) {
        // While it is being read, Enter waits rather than sending a lone "/".
        if (active) pick(active);
      } else return false;
      event.preventDefault();
      event.stopPropagation();
      return true;
    },
    setActive: setCurrent,
    pick,
    close,
  };
}
