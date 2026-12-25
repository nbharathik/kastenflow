// "More" at the foot of the tool strip: the tools that are not used on every
// board (the pen, the eraser, the hand), what else goes on one (a link, a
// note that already exists, a board inside this one), and what a double-click
// on empty space makes (a card or a sticky, remembered).

import { useCallback, useRef, useState } from "react";

import { Segmented } from "../../../../ui/Segmented";
import { NoteFinder } from "../../../stack/NoteFinder";
import { useBoardPrefs, type DoubleClickMakes } from "../../board-prefs";
import { useBoard } from "../context";
import type { Point } from "../model/placement";
import { addLink, addNotes } from "../state/making";
import type { Tool } from "../state/tools";
import { BoardPicker } from "./BoardPicker";
import { backToButton, closeOnEscape, focusBoard, focusFirst, moveAlong, useDismiss } from "./dismiss";
import { ERASER, Glyph, HAND, PEN, ToolIcon, type ToolIconName } from "./icons";

type View = "list" | "link" | "note" | "board";

const CHOICES: { value: DoubleClickMakes; label: string }[] = [
  { value: "card", label: "Card" },
  { value: "sticky", label: "Sticky" },
];

function Row({ icon, label, hint, onClick }: { icon: ToolIconName | { d: string }; label: string; hint?: string; onClick: () => void }) {
  return (
    <button type="button" role="menuitem" className="kasten-board-menu-item" onClick={onClick}>
      {typeof icon === "string" ? <ToolIcon name={icon} className="size-4" /> : <Glyph d={icon.d} className="size-4" />}
      <span className="flex-1">{label}</span>
      {hint && <span className="kasten-board-menu-hint">{hint}</span>}
    </button>
  );
}

/** The tools kept here, with their keys. */
const TOOLS = [
  { tool: "draw", label: "Pen", hint: "D", d: PEN },
  { tool: "erase", label: "Eraser", hint: "X", d: ERASER },
  { tool: "hand", label: "Hand", hint: "H", d: HAND },
] as const;

export function AddMenu({ centre, tool, onTool }: { centre: () => Point; tool: Tool; onTool: (tool: Tool) => void }) {
  const board = useBoard();
  const doubleClick = useBoardPrefs((s) => s.doubleClick);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("list");
  const root = useRef<HTMLSpanElement>(null);
  const close = useCallback(() => {
    setOpen(false);
    setView("list");
  }, []);
  useDismiss(open, root, close);
  const done = () => {
    close();
    focusBoard(root.current);
  };
  return (
    <span ref={root} className="relative inline-flex" onKeyDown={closeOnEscape(open, () => backToButton(root.current, close))}>
      <button type="button" className="kasten-tool has-word" aria-label="More tools" aria-haspopup="menu" aria-expanded={open} aria-pressed={TOOLS.some((t) => t.tool === tool)} title="Pen, hand, link, note, board and more" onClick={() => (open ? close() : setOpen(true))}>
        <ToolIcon name="more" />
        <span className="kasten-tool-word" aria-hidden="true">
          More
        </span>
      </button>
      {open && view === "list" && (
        <div ref={focusFirst} className="kasten-pop kasten-beside kasten-add" role="menu" aria-label="More tools" onKeyDown={moveAlong}>
          {TOOLS.map(({ tool: next, label, hint, d }) => (
            <Row
              key={next}
              icon={{ d }}
              label={label}
              hint={hint}
              onClick={() => {
                done();
                onTool(next);
              }}
            />
          ))}
          <hr className="kasten-board-menu-divider" />
          <Row icon="link" label="Link…" onClick={() => setView("link")} />
          <Row icon="note" label="Note…" hint="or drag notes in" onClick={() => setView("note")} />
          <Row icon="board" label="Board inside this board…" onClick={() => setView("board")} />
          <hr className="kasten-board-menu-divider" />
          <div className="kasten-add-choice">
            <span>Double-click makes</span>
            <Segmented label="Double-click makes" value={doubleClick} choices={CHOICES} onChange={(value) => useBoardPrefs.getState().set({ doubleClick: value })} />
          </div>
        </div>
      )}
      {open && view === "link" && (
        <div role="dialog" aria-label="Add a link" className="kasten-pop kasten-beside kasten-add">
          <LinkForm
            onDone={(url) => {
              done();
              if (url) void addLink(board, url, centre());
            }}
          />
        </div>
      )}
      {open && view === "note" && (
        <div role="dialog" aria-label="Add a note" className="kasten-pop kasten-beside kasten-add">
          <NoteFinder
            autoFocus
            placeholder="Find a note to add…"
            onPick={(path) => {
              done();
              void addNotes(board, [path], centre());
            }}
          />
        </div>
      )}
      {open && view === "board" && (
        <div className="kasten-beside">
          <BoardPicker within={root} centre={centre} onClose={done} />
        </div>
      )}
    </span>
  );
}

function LinkForm({ onDone }: { onDone: (url: string | null) => void }) {
  const [url, setUrl] = useState("");
  return (
    <form
      className="flex items-center gap-2 p-2"
      onSubmit={(e) => {
        e.preventDefault();
        onDone(url.trim() || null);
      }}
    >
      <input
        autoFocus
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onDone(null)}
        placeholder="https://"
        aria-label="Web address"
        className="h-8 w-64 rounded-md border border-line bg-canvas px-2 text-13 outline-none focus:border-accent"
      />
      <button type="submit" className="h-8 rounded-md bg-accent px-3 text-13 font-medium text-on-accent disabled:opacity-40" disabled={!url.trim()}>
        Add
      </button>
    </form>
  );
}
