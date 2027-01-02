// The one row above a page in a peek: close it, open it in full, how it is
// shown, the next and the previous one of the list, and the page's own menu.

import { useRef } from "react";

import { orderOf, peekStep } from "../../features/peek/order";
import { usePeek, type Peek } from "../../features/peek/store";
import { useBoards } from "../../features/boards/store";
import { journalDayOf } from "../../features/journal/day-path";
import { formatBinding, isMac } from "../../features/shortcuts/keymap";
import { keyTitle } from "../../features/shortcuts/store";
import { useDecks } from "../../features/slides/store";
import { useSources } from "../../features/sources/store";
import { openKind } from "../../features/workspace/open-kind";
import { PEEK_TAB } from "../../features/workspace/pane-context";
import { useNote, useWorkspace } from "../../features/workspace/store";
import { longDay } from "../../lib/dates";
import { IconButton } from "../../ui/Button";
import { lineIcon } from "../../ui/glyph";
import { Icon } from "../../ui/Icon";
import { IconOrEmoji } from "../../ui/IconOrEmoji";
import { useBoardParts, usePageParts } from "../bar-parts";
import { Menu, type MenuEntry } from "../Menu";
import { usePaneBars } from "../pane-bar";
import { tabFace } from "../tab-face";
import { growPeek, movePeek } from "./grow";

/** Rows of the page's menu that are about the tab in front, which is another page here. */
const OF_THE_TAB = new Set(["Split view", "Side peek", "Center peek", "Show Markdown file", "Hide Markdown file", "Focus mode", "Print or save as PDF"]);

/** The page's menu as it holds in a peek. */
function inPeek(entries: readonly MenuEntry[]): MenuEntry[] {
  return entries.flatMap((entry): MenuEntry[] => {
    if (entry === "divider" || !("label" in entry)) return [entry];
    if (OF_THE_TAB.has(entry.label)) return [];
    return "submenu" in entry ? [{ ...entry, submenu: inPeek(entry.submenu) }] : [entry];
  });
}

export function PeekBar({ peek }: { peek: Peek }) {
  const bar = useRef<HTMLElement>(null);
  const kind = openKind(peek.path);
  const note = useNote(kind === "page" ? peek.path : undefined);
  const page = usePageParts(note, "peek", bar);
  const board = useBoardParts(kind === "boards" ? peek.path : null, null);
  // What an open board says for the row above it (PeekBody gives it the name).
  const own = usePaneBars((s) => (kind === "boards" ? s.of[PEEK_TAB] : undefined));
  const parts = kind === "boards" ? board : page;
  const more = inPeek(own?.more ?? parts.more ?? []);
  const { close } = usePeek.getState();
  const side = peek.mode === "side";
  return (
    <header ref={bar} className="kasten-peek-head">
      <IconButton icon={side ? "peek-close" : "close"} label="Close" title="Close (Esc)" onClick={() => close()} />
      <IconButton icon="expand" label="Open as full page" title={`Open as full page (${formatBinding("Mod+Enter", isMac())})`} onClick={() => void growPeek()} />
      {side ? (
        <IconButton icon="peek-center" label="Open in center peek" onClick={() => void movePeek("center")} />
      ) : (
        <IconButton icon="peek-side" label="Open in side peek" onClick={() => void movePeek("side")} />
      )}
      <Along />
      <span className="kasten-peek-title">
        <Face path={peek.path} />
      </span>
      {parts.aside}
      {own?.actions?.map(({ id, icon, label, keys, onSelect }) => (
        <IconButton key={id} icon={icon} label={label} title={keys ? `${label} (${keys})` : label} onClick={onSelect} />
      ))}
      {more.length > 0 && (
        <Menu label={parts.moreLabel ?? "Page options"} items={more} buttonClass="ui-icon-btn">
          <Icon name="more" className="size-[17px]" />
        </Menu>
      )}
      {parts.opened}
    </header>
  );
}

/** Next and previous in the list beside, with where in it this is. */
function Along() {
  const now = usePeek((s) => s.row);
  // As it slides out it stays as it was.
  const last = useRef(now);
  if (now !== null) last.current = now;
  const row = last.current;
  // The list may be filtered or sorted while the peek is open: its notes are what changes it, and each step reads it anew.
  useWorkspace((s) => s.notes);
  const order = orderOf(row);
  if (!order || order.paths.length < 2) return null;
  const { at, paths, whole } = order;
  return (
    <span className="kasten-peek-along" role="group" aria-label="In the list">
      <IconButton icon="chevron-up" label="Previous page" title={keyTitle("Previous page", "peek-prev")} disabled={at === 0} onClick={() => peekStep(-1)} />
      <IconButton icon="chevron-down" label="Next page" title={keyTitle("Next page", "peek-next")} disabled={at === paths.length - 1} onClick={() => peekStep(1)} />
      {whole && (
        <span className="kasten-peek-count" aria-live="off">
          {at + 1} of {paths.length}
        </span>
      )}
    </span>
  );
}

/** The page's icon and name. */
function Face({ path }: { path: string }) {
  const notes = useWorkspace((s) => s.notes);
  const boards = useBoards((s) => s.list);
  const decks = useDecks((s) => s.list);
  const sources = useSources((s) => s.list) ?? [];
  // A journal page is named by its day, written or not.
  const day = journalDayOf(path);
  const face = day ? { icon: lineIcon("journal"), title: longDay(day) } : tabFace({ view: openKind(path), path }, notes, boards, sources, decks);
  return (
    <>
      <IconOrEmoji icon={face.icon} /> {face.title}
    </>
  );
}
