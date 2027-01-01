// Back and Forward in a pane's bar. A press is one step. Holding the button,
// a right-click, or ↓ while it has the focus lists the pages it leads
// through, the nearest first, to go straight to one of them.

import { useEffect, useRef, useState } from "react";

import { useBoards } from "../features/boards/store";
import { useLooking } from "../features/history/look-state";
import { dayOfPath } from "../features/journal/day-path";
import { usePeek } from "../features/peek/store";
import { keyTitle } from "../features/shortcuts/store";
import { useDecks } from "../features/slides/store";
import { useSources } from "../features/sources/store";
import { goSteps, spotOf, stepBack, stepForward, type Way } from "../features/workspace/step";
import { useWorkspace } from "../features/workspace/store";
import { activeTab, canGoBack, canGoForward, goBack, goForward, samePlace, trail, type Pane, type Place } from "../features/workspace/tabs";
import { longDay } from "../lib/dates";
import { IconButton } from "../ui/Button";
import { IconOrEmoji } from "../ui/IconOrEmoji";
import type { MenuItem } from "./menu-types";
import { PointMenu } from "./PointMenu";
import { tabFace } from "./tab-face";

/** A press this long is a hold: it lists the pages instead of stepping. */
const HOLD_MS = 450;
/** The most pages listed. */
const MOST = 12;

export function StepButton({ pane, way }: { pane: Pane; way: Way }) {
  const label = way === "back" ? "Back" : "Forward";
  const tab = activeTab(pane);
  const goes = useWorkspace((s) => (way === "back" ? canGoBack : canGoForward)(s.layout, tab));
  // Back goes through an open peek and closes it, wherever the tab has been; Forward opens it again.
  const spot = useWorkspace((s) => (way === "forward" ? spotOf(s.layout) : ""));
  const closes = usePeek((s) => (way === "back" ? s.peek !== null : s.peek ? s.forward.length > 0 : s.closed?.at === spot));
  // And it leaves an earlier version of the page for the page as it is now.
  const looks = useLooking((s) => way === "back" && s.at[tab.id] !== undefined);
  const next = useWorkspace((s) => trail({ ...s.layout, focus: pane.id }, way === "back" ? goBack : goForward, 1)[0]?.path);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** What the press did before its click, which is then not a step: it opened the list, by being held, or it closes the open one. */
  const press = useRef<"opened" | "closes" | null>(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const list = () => {
    const box = button.current?.getBoundingClientRect();
    if (box && goes) setAt({ x: box.left, y: box.bottom + 4 });
  };
  // The buttons act on this pane: focus it first.
  const step = (steps?: number) => {
    useWorkspace.getState().focusPane(pane.id);
    if (steps) goSteps(way, steps);
    else if (way === "back") stepBack();
    else stepForward();
  };

  return (
    <>
      <IconButton
        ref={button}
        icon={way}
        iconClass=""
        label={label}
        title={keyTitle(label, way)}
        aria-description="Hold, or press the down arrow, for a list of pages"
        disabled={!goes && !closes && !looks}
        data-steps=""
        data-ahead={next}
        onPointerDown={(event) => {
          press.current = at ? "closes" : null;
          clearTimeout(timer.current);
          if (event.button !== 0 || at) return;
          timer.current = setTimeout(() => {
            press.current = "opened";
            list();
          }, HOLD_MS);
        }}
        onPointerUp={() => clearTimeout(timer.current)}
        onPointerLeave={() => clearTimeout(timer.current)}
        onClick={(event) => {
          // A click from the keyboard has no press before it.
          const did = event.detail > 0 ? press.current : null;
          press.current = null;
          // Let go after a hold: the list stays, to choose from.
          if (did === "opened") return;
          setAt(null);
          if (!did) step();
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          clearTimeout(timer.current);
          list();
        }}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown") return;
          event.preventDefault();
          list();
        }}
      />
      {at && <StepList pane={pane} way={way} at={at} anchor={button} onPick={step} onClose={() => setAt(null)} />}
    </>
  );
}

interface StepListProps {
  pane: Pane;
  way: Way;
  at: { x: number; y: number };
  anchor: React.RefObject<HTMLButtonElement | null>;
  onPick: (steps: number) => void;
  onClose: () => void;
}

/** The pages a button leads through, each once. */
function StepList({ pane, way, at, anchor, onPick, onClose }: StepListProps) {
  const notes = useWorkspace((s) => s.notes);
  const boards = useBoards((s) => s.list);
  const decks = useDecks((s) => s.list);
  const sources = useSources((s) => s.list) ?? [];
  const layout = useWorkspace((s) => s.layout);
  const places = trail({ ...layout, focus: pane.id }, way === "back" ? goBack : goForward, MOST);
  const face = (place: Place) => {
    const { icon, title } = tabFace(place, notes, boards, sources, decks);
    // The journal's days share a tab's name: here each is its day.
    return { icon, title: place.view === "journal" && place.path ? longDay(dayOfPath(place.path, "")) || title : title };
  };
  const items = places.flatMap((place, i): MenuItem[] => {
    if (places.findIndex((p) => samePlace(p, place)) < i) return [];
    const { icon, title } = face(place);
    return [{ id: `${i}`, label: title, title, icon: <IconOrEmoji icon={icon} />, onSelect: () => onPick(i + 1) }];
  });
  return <PointMenu x={at.x} y={at.y} label={way === "back" ? "Pages to go back to" : "Pages to go forward to"} items={items} anchor={anchor} onClose={onClose} />;
}
