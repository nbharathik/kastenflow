// Mentions, page blocks and embeds are drawn from lists the workspace keeps (the
// notes, whiteboards, decks, diagrams and tag schemas). When one of those changes
// the open pages draw them again: one watch for the whole window however many
// panes are open, and a change to notes names the pages that changed, so a
// mention of another page keeps what it shows and its page is not read again.

import { useEffect } from "react";

import type { NoteMeta } from "../../../lib/vault/types";
import { useBoards } from "../../boards/store";
import { useDiagrams } from "../../diagrams/store";
import { refreshMentions } from "../../pages/editor/blocks/wikilink-view";
import { useDecks } from "../../slides/store";
import { useTags } from "../../tags/store";
import { useWorkspace } from "../store";

/** The paths and titles of the notes that were added, changed or taken out between `before` and `after`. */
export function changedNotes(before: readonly NoteMeta[], after: readonly NoteMeta[]): Set<string> {
  const was = new Map(before.map((n) => [n.path, n]));
  const out = new Set<string>();
  const add = (n: NoteMeta) => {
    out.add(n.path);
    if (n.title) out.add(n.title);
  };
  for (const n of after) {
    const old = was.get(n.path);
    if (old !== n) {
      add(n);
      if (old) add(old);
    }
    was.delete(n.path);
  }
  for (const gone of was.values()) add(gone);
  return out;
}

let users = 0;
let stop: (() => void) | null = null;

function watch(): () => void {
  let notes = useWorkspace.getState().notes;
  const stops = [
    useWorkspace.subscribe((s) => {
      if (s.notes === notes) return;
      const changed = changedNotes(notes, s.notes);
      notes = s.notes;
      if (changed.size > 0) refreshMentions({ paths: changed });
    }),
    // A change to any of these lists can change what a whiteboard, deck, diagram or database embed shows.
    useBoards.subscribe((s, was) => s.list !== was.list && refreshMentions()),
    useDecks.subscribe((s, was) => s.list !== was.list && refreshMentions()),
    useDiagrams.subscribe((s, was) => s.list !== was.list && refreshMentions()),
    useTags.subscribe((s, was) => s.schemas !== was.schemas && refreshMentions()),
  ];
  return () => stops.forEach((off) => off());
}

/** Keeps the mentions of every open page up to date with the workspace's lists, from the first page to the last. */
export function useMentionSync(): void {
  useEffect(() => {
    if (users++ === 0) stop = watch();
    return () => {
      if (--users === 0) {
        stop?.();
        stop = null;
      }
    };
  }, []);
}
